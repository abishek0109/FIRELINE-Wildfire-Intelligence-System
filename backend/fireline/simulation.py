"""Deterministic, physics-informed wildfire spread demonstrator.

The rate modifier is a simplified Rothermel-inspired qualitative model. It
combines fuel availability, moisture damping, wind alignment, and terrain
up-slope influence. It is not a calibrated Rothermel implementation and must
not be used for operational forecasting without calibration and validation.
Cell area is one hectare at the mandatory 100 m resolution. Fire state is
advanced in 10-minute increments. The deterministic pseudo-random field makes
identical seed/input runs repeatable without depending on network services.
"""
from __future__ import annotations
import math
import numpy as np
from .schemas import GridConfig, SimulationRequest, SimulationResult, CellOut, Weather
from .data_registry import load_simulation_grid

STATES = ("UNBURNED", "BURNING", "BURNED", "CONTAINED")

def _initial(config: GridConfig):
    rng = np.random.default_rng(config.seed)
    y, x = np.mgrid[:64, :64]
    ridge = np.sin(x / 8) + np.cos(y / 11)
    fuel = np.clip(.65 + .12 * ridge + rng.uniform(-.12, .12, (64, 64)), .08, 1.)
    moisture = rng.uniform(.16, .42, (64, 64))
    slope = np.clip(.08 + .1 * np.abs(np.gradient(ridge)[0]), 0, .5)
    aspect = np.arctan2(np.gradient(ridge)[1], np.gradient(ridge)[0])
    state = np.zeros((64, 64), dtype=np.uint8)
    intensity = np.zeros((64, 64), dtype=np.float32)
    probability = np.zeros((64, 64), dtype=np.float32)
    spread_threshold = rng.uniform(0, 1, (64, 64))
    return fuel, moisture, slope, aspect, state, intensity, probability, spread_threshold

def run(request: SimulationRequest) -> SimulationResult:
    layer=None
    if request.dataset_id:
        if request.source_status in ("LIVE", "UNAVAILABLE"):
            raise ValueError("Uploaded dataset records cannot be marked LIVE or UNAVAILABLE")
        layer=load_simulation_grid(request.dataset_id,request.dataset_version)
        source_status=layer["source_status"]
        weather=Weather.model_validate(layer["weather"])
    else:
        if request.source_status != "SIMULATED":
            raise ValueError("LIVE/CACHED simulation inputs require a registered, validated 64 by 64 dataset")
        source_status="SIMULATED"
        weather=request.weather or Weather()
    c = request.config
    fuel, moisture, slope, aspect, state, intensity, probability, spread_threshold = _initial(c)
    if layer:
        fuel,moisture,slope,aspect=layer["fuel"],layer["moisture"],layer["slope"],layer["aspect"]
    ix, iy = request.ignition
    if not (0 <= ix < 64 and 0 <= iy < 64):
        raise ValueError("Ignition coordinates must be within the 64 by 64 grid")
    state[iy, ix] = 1
    intensity[iy, ix] = .6
    contained=set()
    for bx,by in request.containment_cells:
        if not (0<=bx<64 and 0<=by<64): raise ValueError("Containment cell coordinates must be within the 64 by 64 grid")
        if (bx,by)!=(ix,iy): contained.add((bx,by))
    for bx,by in contained: state[by,bx]=3
    # Meteorological direction is where wind comes from; downwind is opposite.
    downwind = math.radians((weather.wind_direction_deg + 180) % 360)
    wx, wy = math.cos(downwind), math.sin(downwind)
    wind_factor = min(2., weather.wind_speed_mps / 10.)
    humidity_dryness = 1. - weather.relative_humidity / 100.
    temp_factor = np.clip((weather.temperature_c + 10.) / 35., .1, 2.)
    containment_step=None
    for step_index in range(1,request.steps+1):
        current = state.copy()
        new = current.copy()
        active_y, active_x = np.where(current == 1)
        for y, x in zip(active_y.tolist(), active_x.tolist()):
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    if not dx and not dy: continue
                    xx, yy = x + dx, y + dy
                    if xx < 0 or xx >= 64 or yy < 0 or yy >= 64 or current[yy, xx] != 0: continue
                    norm = math.hypot(dx, dy)
                    wind_alignment = (dx * wx + dy * wy) / norm
                    slope_alignment = (dx * math.cos(aspect[yy, xx]) + dy * math.sin(aspect[yy, xx])) / norm
                    wind_term = math.exp(np.clip(.85 * wind_factor * wind_alignment, -1.2, 1.2))
                    slope_term = math.exp(np.clip(2.2 * slope[yy, xx] * slope_alignment, -.4, .6))
                    moisture_damping = max(.04, 1. - 2.4 * moisture[yy, xx])
                    # The coefficient is a tunable ignition-pressure scale for this
                    # cell/interval discretisation; it is not a calibrated ROS value.
                    base_rate = 3.0 * fuel[yy, xx] * moisture_damping * (0.5 + humidity_dryness) * temp_factor
                    p = float(np.clip(1. - math.exp(-base_rate * wind_term * slope_term), 0, .92))
                    probability[yy, xx] = max(probability[yy, xx], p)
                    # A seeded spatial threshold makes repeat runs deterministic.
                    threshold = float(spread_threshold[yy, xx])
                    if p > threshold:
                        new[yy, xx] = 1
                        intensity[yy, xx] = min(1., base_rate * wind_term * slope_term)
            new[y, x] = 2
        state = new
        if containment_step is None and not np.any(state==1): containment_step=step_index
    rows = [[CellOut(state=STATES[int(state[y, x])], fuel_load=float(fuel[y, x]),
                     fuel_moisture=float(moisture[y, x]), intensity=float(intensity[y, x]),
                     spread_probability=float(probability[y, x])) for x in range(64)] for y in range(64)]
    provenance=layer["provenance"] if layer else {"terrain_fuel_source_status":"SIMULATED","weather_source_status":"SIMULATED","grid_alignment":"SYNTHETIC_GRID"}
    assumptions=[
            "100 m cells represent 1 ha; time step is 10 minutes.",
            "Wind and slope modify an illustrative rate; fuel moisture dampens spread.",
            "Containment interventions mark selected cells as non-burnable; this is a counterfactual barrier, not suppression physics.",
            "This simplified model is not calibrated Rothermel and is not operational guidance.",
        ]
    if layer: assumptions.insert(2,"Fuel load is scaled by a 2.5 kg/m² reference; slope degrees are scaled to the model's dimensionless slope factor.")
    else: assumptions.insert(3,"Elevation, fuel maps, and weather are generated synthetic inputs.")
    return SimulationResult(config=c, tick=request.steps, source_status=source_status,
        cells=rows, burned_area_ha=float(np.count_nonzero((state == 1) | (state == 2))),
        active_cells=int(np.count_nonzero(state == 1)),containment_time_minutes=containment_step*c.interval_minutes if containment_step is not None else None,weather_used=weather,input_provenance=provenance,assumptions=assumptions)

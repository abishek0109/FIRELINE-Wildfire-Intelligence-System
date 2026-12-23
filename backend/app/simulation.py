"""Physics-informed 64x64 wildfire simulation engine (100 m cell, 10-min step).

Uses the processed official terrain grid (elevation, slope, aspect, fuel density,
fuel moisture, land cover, rock barriers), wind vectors, temperature, humidity,
optional rainfall, firebreaks, water barriers, and optional ML-coupled transition
probabilities from the locally trained spread classifier.

Documented assumption / limitation:
This is a deterministic Rothermel-inspired cellular-automata model coupled with a
locally trained transition classifier for hackathon decision support — NOT a
certified operational solver (e.g., FARSITE / Prometheus).
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np

from .data_pipeline import load_processed_terrain
from .ml.predict import predict_transition_probabilities

GRID_SIZE = 64
CELL_SIZE_M = 100.0
SIM_INTERVAL_MIN = 10
TOTAL_CELLS = GRID_SIZE * GRID_SIZE

NEIGHBORS: list[tuple[int, int, float]] = [
    (-1, 0, 100.0),
    (1, 0, 100.0),
    (0, -1, 100.0),
    (0, 1, 100.0),
    (-1, -1, 141.42),
    (-1, 1, 141.42),
    (1, -1, 141.42),
    (1, 1, 141.42),
]


def _det_rand(seed: int, step: int, r: int, c: int, nr: int, nc: int) -> float:
    val = math.sin(seed * 12.9898 + step * 91.7 + r * 37.3 + c * 17.9 + nr * 53.1 + nc * 11.7) * 43758.5453
    return val - math.floor(val)


def _wind_vector_to(wind_to_deg: float) -> tuple[float, float]:
    """Convert meteorological blowing-TOWARD bearing (0=N, 90=E) to (dr, dc)."""
    rad = math.radians(wind_to_deg)
    # In terrain grid, row increases northward (y_m = row*100) and col increases eastward (x_m = col*100)
    dr = math.cos(rad)
    dc = math.sin(rad)
    return dr, dc


def compute_snapshot(states: np.ndarray, step: int) -> dict[str, Any]:
    active = int((states == 1).sum())
    burned = int((states == 2).sum())
    contained = int((states == 3).sum())

    affected = (states == 1) | (states == 2)
    perim = 0
    if affected.any():
        # Fast vectorized perimeter edge count
        padded = np.pad(affected, 1, mode="constant", constant_values=False)
        perim = int(
            (affected & ~padded[:-2, 1:-1]).sum()
            + (affected & ~padded[2:, 1:-1]).sum()
            + (affected & ~padded[1:-1, :-2]).sum()
            + (affected & ~padded[1:-1, 2:]).sum()
        )
    return {
        "step": int(step),
        "elapsedMin": int(step * SIM_INTERVAL_MIN),
        "activeCells": active,
        "burnedCells": burned,
        "containedCells": contained,
        "totalAffectedCells": active + burned + contained,
        "burnedAreaHa": round(float(active + burned + contained * 0.5), 1),
        "perimeterKm": round(float(perim * 0.1), 2),
    }


def _load_terrain_arrays(use_real_terrain: bool = True) -> dict[str, np.ndarray]:
    if use_real_terrain:
        t = load_processed_terrain()
        return {
            "elev": np.asarray(t["elevationM"], dtype=float).reshape(GRID_SIZE, GRID_SIZE),
            "slope": np.asarray(t["slopeDeg"], dtype=float).reshape(GRID_SIZE, GRID_SIZE),
            "aspect": np.asarray(t["aspectDeg"], dtype=float).reshape(GRID_SIZE, GRID_SIZE),
            "fuel": np.asarray(t["fuelDensity"], dtype=float).reshape(GRID_SIZE, GRID_SIZE),
            "moisture": np.asarray(t["fuelMoisture"], dtype=float).reshape(GRID_SIZE, GRID_SIZE),
            "burnable": np.asarray(t["burnable"], dtype=int).reshape(GRID_SIZE, GRID_SIZE),
        }
    return {
        "elev": np.full((GRID_SIZE, GRID_SIZE), 1800.0),
        "slope": np.zeros((GRID_SIZE, GRID_SIZE)),
        "aspect": np.zeros((GRID_SIZE, GRID_SIZE)),
        "fuel": np.full((GRID_SIZE, GRID_SIZE), 0.65),
        "moisture": np.full((GRID_SIZE, GRID_SIZE), 0.22),
        "burnable": np.ones((GRID_SIZE, GRID_SIZE), dtype=int),
    }


def run_demo_simulation(
    ignition_row: int = 31,
    ignition_col: int = 31,
    steps: int = 12,
    wind_speed_kmh: float = 22.0,
    wind_dir_deg: float = 68.0,
    moisture_pct: float = 22.0,
    rainfall_mm_h: float = 0.0,
    temp_c: float = 27.0,
    humidity_pct: float = 35.0,
    suppression_strength: float = 0.0,
    use_real_terrain: bool = True,
    use_ml_model: bool = True,
    firebreak_cells: set[tuple[int, int]] | None = None,
    suppressed_by_step: dict[int, set[tuple[int, int]]] | None = None,
    wind_schedule: dict[int, tuple[float, float]] | None = None,
    seed: int = 42,
    return_final_grid: bool = False,
) -> dict[str, Any]:
    """Run a reproducible 64x64 wildfire spread simulation (100 m, 10-min step).

    Cell state codes: 0=unburned, 1=active fire, 2=burned out, 3=contained/suppressed.
    `wind_dir_deg` is the bearing wind is BLOWING TOWARD (0=N, 90=E, 180=S, 270=W).
    """
    terrain = _load_terrain_arrays(use_real_terrain=use_real_terrain)
    elev = terrain["elev"]
    fuel = terrain["fuel"]
    local_moist = terrain["moisture"]
    burnable = terrain["burnable"]

    states = np.zeros((GRID_SIZE, GRID_SIZE), dtype=np.uint8)
    burn_age = np.zeros((GRID_SIZE, GRID_SIZE), dtype=np.uint8)
    arrival_step = np.full((GRID_SIZE, GRID_SIZE), -1, dtype=np.int16)

    r0 = max(0, min(GRID_SIZE - 1, ignition_row))
    c0 = max(0, min(GRID_SIZE - 1, ignition_col))
    if burnable[r0, c0] == 0:
        # Move to nearest burnable neighbor if rock clicked
        for dr, dc, _ in NEIGHBORS:
            rr, cc = r0 + dr, c0 + dc
            if 0 <= rr < GRID_SIZE and 0 <= cc < GRID_SIZE and burnable[rr, cc] == 1:
                r0, c0 = rr, cc
                break
    states[r0, c0] = 1
    arrival_step[r0, c0] = 0

    firebreaks = firebreak_cells or set()
    rain_damp = max(0.35, 1.0 - min(0.65, rainfall_mm_h * 0.08))
    weather_moist_shift = (moisture_pct / 100.0) - float(local_moist.mean())
    temp_factor = max(0.75, 0.8 + (temp_c - 18.0) * 0.018)
    rh_factor = max(0.62, 1.2 - (humidity_pct / 100.0) * 0.65)

    timeline = [compute_snapshot(states, 0)]
    containment_step: int | None = None
    max_steps = max(1, min(72, steps))

    for s in range(1, max_steps + 1):
        # Apply explicit unit suppression actions for this step (from optimiser)
        if suppressed_by_step and s in suppressed_by_step:
            for sr, sc in suppressed_by_step[s]:
                if 0 <= sr < GRID_SIZE and 0 <= sc < GRID_SIZE and states[sr, sc] == 1:
                    states[sr, sc] = 3

        # Dynamic wind shift if provided
        cur_ws_kmh, cur_wdir = wind_schedule.get(s, (wind_speed_kmh, wind_dir_deg)) if wind_schedule else (wind_speed_kmh, wind_dir_deg)
        cur_ws_ms = cur_ws_kmh / 3.6
        w_r, w_c = _wind_vector_to(cur_wdir)

        active_coords = np.argwhere(states == 1)
        if active_coords.size == 0:
            if containment_step is None:
                containment_step = s - 1
            timeline.append(compute_snapshot(states, s))
            continue

        # Collect candidate neighbor transitions for vectorized ML scoring
        candidates: list[tuple[int, int, int, int, float]] = []
        feat_rows: list[dict[str, float]] = []

        for r_np, c_np in active_coords:
            r, c = int(r_np), int(c_np)
            # Optional diffuse suppression strength (only if no explicit unit actions passed)
            if suppression_strength > 0 and suppressed_by_step is None and s >= 2:
                dist = math.hypot(r - r0, c - c0)
                chance = suppression_strength * (0.42 if dist <= 8 else 0.16)
                if _det_rand(seed, s + 7, r, c, r, c) < chance:
                    states[r, c] = 3
                    continue

            burn_age[r, c] += 1
            # Fuel-dependent burn duration (3..6 steps = 30..60 min)
            dur = 3 + int(round(float(fuel[r, c]) * 3))
            if burn_age[r, c] >= dur:
                states[r, c] = 2

            for dr, dc, dist_m in NEIGHBORS:
                nr, nc = r + dr, c + dc
                if not (0 <= nr < GRID_SIZE and 0 <= nc < GRID_SIZE):
                    continue
                if states[nr, nc] != 0 or burnable[nr, nc] == 0:
                    continue
                if (nr, nc) in firebreaks:
                    continue
                length = math.hypot(dr, dc)
                wind_toward = ((dr / length) * w_r + (dc / length) * w_c) * cur_ws_ms
                slope_deg = math.degrees(math.atan((elev[nr, nc] - elev[r, c]) / dist_m))
                dst_moist = float(np.clip(local_moist[nr, nc] + weather_moist_shift + rainfall_mm_h * 0.025, 0.04, 0.95))
                dst_fuel = float(fuel[nr, nc])
                candidates.append((r, c, nr, nc, dist_m))
                feat_rows.append(
                    {
                        "fuel_density": dst_fuel,
                        "moisture": dst_moist,
                        "slope_deg": slope_deg,
                        "wind_toward_target_ms": wind_toward,
                        "distance_m": dist_m,
                    }
                )

        if feat_rows:
            if use_ml_model:
                probs = predict_transition_probabilities(feat_rows)
            else:
                probs = []
                for fr in feat_rows:
                    dist_w = 1.0 if fr["distance_m"] < 120.0 else 0.72
                    w_bonus = max(0.28, 1.0 + (fr["wind_toward_target_ms"] / 6.5) * 0.95)
                    sl_bonus = max(0.6, min(1.85, 1.0 + fr["slope_deg"] / 35.0))
                    m_damp = max(0.28, 1.25 - fr["moisture"] * 1.45)
                    p = 0.24 * dist_w * fr["fuel_density"] * m_damp * w_bonus * sl_bonus * temp_factor * rh_factor
                    probs.append(float(max(0.0, min(0.95, p))))

            new_ignitions: list[tuple[int, int]] = []
            for (r, c, nr, nc, _), p in zip(candidates, probs):
                eff_p = p * rain_damp
                if suppression_strength > 0 and suppressed_by_step is None:
                    eff_p *= max(0.18, 1.0 - suppression_strength * 0.72)
                if _det_rand(seed, s, r, c, nr, nc) < min(0.98, max(0.0, eff_p)):
                    new_ignitions.append((nr, nc))

            for nr, nc in new_ignitions:
                if states[nr, nc] == 0:
                    states[nr, nc] = 1
                    burn_age[nr, nc] = 0
                    if arrival_step[nr, nc] == -1:
                        arrival_step[nr, nc] = s

        snap = compute_snapshot(states, s)
        timeline.append(snap)
        if snap["activeCells"] == 0 and containment_step is None:
            containment_step = s

    result: dict[str, Any] = {
        "modelType": "ML-Coupled Physics-Informed Cellular Automata (64×64)" if use_ml_model else "Rothermel-Inspired Cellular Automata (64×64)",
        "gridSize": GRID_SIZE,
        "cellSizeM": int(CELL_SIZE_M),
        "intervalMin": SIM_INTERVAL_MIN,
        "terrainSource": "data/processed/terrain_64x64.json" if use_real_terrain else "uniform_synthetic",
        "dataStatus": "PROCESSED_BENCHMARK" if use_real_terrain else "SIMULATED",
        "seed": seed,
        "ignitionCell": {"row": r0, "col": c0, "cellId": f"C{r0 * GRID_SIZE + c0:04d}"},
        "containmentStep": containment_step,
        "containmentTimeMin": containment_step * SIM_INTERVAL_MIN if containment_step is not None else None,
        "timeline": timeline,
        "finalMetrics": timeline[-1],
        "assumptions": [
            "Grid resolution: 64 × 64 cells at 100 m × 100 m (1 ha/cell), 10-minute discrete time step.",
            "Rock outcrops and zero-fuel cells act as impassable barriers.",
            "Pairwise neighbor spread probabilities derived from local ML classifier (when enabled) trained on scenario-grouped historical_transitions.csv.",
            "Not a certified operational physics engine (no spotting, crown-fire transition, or 3D plume coupling).",
        ],
    }
    if return_final_grid:
        result["finalStates"] = states.tolist()
        result["arrivalStep"] = arrival_step.tolist()
    return result

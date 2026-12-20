"""Reproducible local environmental grid generator. Every row is SIMULATED."""
from __future__ import annotations
import csv
import math
from pathlib import Path
import numpy as np

def generate_grid(seed: int = 2026) -> list[dict]:
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[:64, :64]
    elevation = 1700 + 280 * np.sin(x / 10) + 170 * np.cos(y / 12) + rng.normal(0, 8, (64, 64))
    gy, gx = np.gradient(elevation, 100)
    slope = np.degrees(np.arctan(np.hypot(gx, gy)))
    aspect = np.degrees(np.arctan2(-gx, -gy)) % 360
    vegetation = np.clip(.58 + .2 * np.sin(x / 8) * np.cos(y / 9) + rng.normal(0, .08, (64, 64)), .05, 1)
    fuel_load = np.clip(vegetation * rng.uniform(0.35, 1.6, (64, 64)), .02, 2.5)
    fuel_moisture = np.clip(.30 - .12 * vegetation + rng.normal(0, .035, (64, 64)), .04, .6)
    temp = np.clip(24 + 2.8 * np.sin(y / 11) + rng.normal(0, 1.5, (64,64)), 8, 39)
    humidity = np.clip(52 - (temp - 20) * 1.2 + rng.normal(0, 5, (64,64)), 12, 95)
    wind = np.clip(4.5 + rng.normal(0, 1.2, (64,64)), .1, 14)
    direction = np.mod(245 + rng.normal(0, 24, (64,64)), 360)
    rows=[]
    for j in range(64):
        for i in range(64):
            rows.append({"cell_x":i,"cell_y":j,"elevation_m":round(float(elevation[j,i]),2),"slope_deg":round(float(slope[j,i]),2),"aspect_deg":round(float(aspect[j,i]),2),"vegetation_density":round(float(vegetation[j,i]),4),"fuel_class":"shrub" if fuel_load[j,i]<.7 else "forest","fuel_load_kg_m2":round(float(fuel_load[j,i]),4),"fuel_moisture":round(float(fuel_moisture[j,i]),4),"temperature_c":round(float(temp[j,i]),2),"relative_humidity_pct":round(float(humidity[j,i]),2),"wind_speed_mps":round(float(wind[j,i]),2),"wind_direction_deg":round(float(direction[j,i]),2),"rainfall_mm":0.0,"source_status":"SIMULATED","seed":seed})
    return rows

def write_grid_csv(path: Path, seed: int = 2026) -> dict:
    rows=generate_grid(seed)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as f:
        writer=csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader(); writer.writerows(rows)
    return {"path":str(path),"rows":len(rows),"columns":list(rows[0]),"source_status":"SIMULATED","seed":seed}

def generate_resources(seed:int=2026)->list[dict]:
    """Small fictional inventory for local scenario evaluation; never a live roster."""
    rng=np.random.default_rng(seed)
    kinds=[("crew","containment"),("crew","containment"),("engine","containment"),("tanker","water"),("tanker","water"),("aircraft","aerial")]
    records=[]
    for i,(kind,capability) in enumerate(kinds):
        records.append({"id":f"SIM-{kind.upper()}-{i+1:02d}","type":kind,"capabilities":[capability],"status":"AVAILABLE" if i<4 else "STANDBY","location":{"cell_x":int(rng.integers(0,64)),"cell_y":int(rng.integers(0,64))},"capacity_units":16 if kind=="crew" else 8 if kind=="engine" else 1,"movement_speed_mps":1.1 if kind=="crew" else 5.0 if kind=="engine" else 0.0,"cooldown_remaining_steps":0,"water_capacity_l":0 if kind!="tanker" else 3000,"current_assignment":None,"source_status":"SIMULATED"})
    return records

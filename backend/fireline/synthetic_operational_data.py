"""Write explicitly synthetic FIRELINE response assets and scenarios."""
from __future__ import annotations
import csv, json, random
from pathlib import Path
from datetime import datetime, timezone

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/"datasets"/"simulation"

def materialize(seed:int=2026)->dict:
    OUT.mkdir(parents=True,exist_ok=True); rng=random.Random(seed)
    specs=[("fire_truck",12),("water_tanker",6),("drone",8),("firefighter_team",10)]
    all_rows=[]
    for kind,count in specs:
        for i in range(1,count+1):
            all_rows.append({"resource_id":f"SYN-{kind.upper()}-{i:03d}","resource_type":kind,"latitude":round(rng.uniform(8,35),5),"longitude":round(rng.uniform(69,96),5),"status":rng.choice(["AVAILABLE","AVAILABLE","ON_TASK","OFFLINE"]),"capacity_units":rng.randint(1,12),"water_capacity_l":rng.choice([0,1000,5000,10000]) if kind in ("fire_truck","water_tanker") else 0,"battery_pct":rng.randint(20,100) if kind=="drone" else None,"data_origin":"synthetic","source_status":"SIMULATED"})
    resources=OUT/"firefighting_resources.csv"
    with resources.open("w",newline="",encoding="utf-8") as f:
        w=csv.DictWriter(f,fieldnames=list(all_rows[0]));w.writeheader();w.writerows(all_rows)
    drones=[r for r in all_rows if r["resource_type"]=="drone"]
    with (OUT/"drone_agents.csv").open("w",newline="",encoding="utf-8") as f:
        w=csv.DictWriter(f,fieldnames=list(drones[0]));w.writeheader();w.writerows(drones)
    teams=[r for r in all_rows if r["resource_type"]=="firefighter_team"]
    with (OUT/"firefighter_teams.csv").open("w",newline="",encoding="utf-8") as f:
        w=csv.DictWriter(f,fieldnames=list(teams[0]));w.writeheader();w.writerows(teams)
    names=["single_fire","multiple_simultaneous_fires","high_wind","wind_direction_change","limited_water","drone_battery_failure","road_blockage","new_fire_detection","communication_failure","resource_shortage"]
    scenarios={"data_origin":"synthetic","source_status":"SIMULATED","seed":seed,"generated_at_utc":datetime.now(timezone.utc).isoformat(),"limitations":["Fictional scenario configurations for software exercises only.","Coordinates and resource state do not represent government or actual deployments.","Not suitable for operational dispatch."],"scenarios":[{"scenario_id":name,"parameters":{"fire_count":2 if "multiple" in name else 1,"wind_speed_mps":18 if name=="high_wind" else 4,"wind_direction_change_deg":120 if name=="wind_direction_change" else 0,"water_available_l":800 if name=="limited_water" else 20000,"drone_failure":name=="drone_battery_failure","road_blockage":name=="road_blockage","new_detection_after_minutes":30 if name=="new_fire_detection" else None,"communication_failure":name=="communication_failure","resource_multiplier":0.35 if name=="resource_shortage" else 1.0},"data_origin":"synthetic"} for name in names]}
    (OUT/"fire_scenarios.json").write_text(json.dumps(scenarios,indent=2),encoding="utf-8")
    return {"directory":str(OUT.relative_to(ROOT)),"resource_records":len(all_rows),"drone_records":len(drones),"team_records":len(teams),"scenarios":len(names),"data_origin":"synthetic"}

if __name__=="__main__": print(json.dumps(materialize(),indent=2))

"""Small reusable, deterministic assessment services; outputs remain source-labelled."""
from __future__ import annotations
from collections import Counter
from math import hypot
from typing import Iterable

def a1_data_quality(rows: Iterable[dict], required: dict[str, tuple[float|None,float|None]]) -> dict:
    rows=list(rows); missing=Counter(); out_of_range=Counter(); duplicate_keys=set(); seen=set()
    for row in rows:
        key=(row.get("cell_x"),row.get("cell_y"))
        if key in seen: duplicate_keys.add(key)
        seen.add(key)
        for name,(lo,hi) in required.items():
            value=row.get(name)
            if value is None: missing[name]+=1; continue
            try: numeric=float(value)
            except (TypeError,ValueError): out_of_range[name]+=1; continue
            if (lo is not None and numeric<lo) or (hi is not None and numeric>hi): out_of_range[name]+=1
    return {"assessment":"A1_DATA_QUALITY","source_status":"SIMULATED","row_count":len(rows),"missing_by_field":dict(missing),"out_of_range_by_field":dict(out_of_range),"duplicate_cell_count":len(duplicate_keys),"passed":not missing and not out_of_range and not duplicate_keys}

def a2_ignition_and_vulnerability(rows: Iterable[dict], assets: list[dict]|None=None) -> dict:
    cells=[]; assets=assets or []
    for r in rows:
        temp=max(0,min(1,(float(r["temperature_c"])-5)/35)); dry=1-float(r["relative_humidity_pct"])/100
        wind=min(1,float(r["wind_speed_mps"])/15); fuel=float(r["vegetation_density"]); moisture=max(0,min(1,float(r["fuel_moisture"])))
        p=max(0,min(1,.36*temp+.25*dry+.17*wind+.22*fuel-.2*moisture))
        cells.append({"cell_x":r["cell_x"],"cell_y":r["cell_y"],"ignition_risk":round(p,4),"source_status":"SIMULATED"})
    exposed=[]
    for asset in assets:
        d=min((hypot(float(asset["cell_x"])-c["cell_x"],float(asset["cell_y"])-c["cell_y"]) for c in cells),default=999)
        exposed.append({"asset_id":asset.get("id","unknown"),"exposure_cells":round(d,2),"consequence":asset.get("consequence","UNAVAILABLE")})
    return {"assessment":"A2_IGNITION_AND_VULNERABILITY","source_status":"SIMULATED","cells":cells,"asset_exposure":exposed,"exposure_is_not_ignition_probability":True}

def a3_propagation(simulation_result: dict) -> dict:
    cells=simulation_result.get("cells",[])
    burning=[]; burned=[]; intensities=[]
    for y,row in enumerate(cells):
        for x,c in enumerate(row):
            if c.get("state")=="BURNING": burning.append((x,y))
            if c.get("state")=="BURNED": burned.append((x,y))
            if c.get("state") in ("BURNING","BURNED"): intensities.append(float(c.get("intensity",0)))
    perimeter=[(x,y) for x,y in burning+burned if any(0<=x+dx<64 and 0<=y+dy<64 and cells[y+dy][x+dx].get("state")=="UNBURNED" for dx,dy in ((1,0),(-1,0),(0,1),(0,-1)))]
    return {"assessment":"A3_PROPAGATION","perimeter_cells":perimeter,"burned_cells":len(burning)+len(burned),"mean_intensity_indicator":sum(intensities)/len(intensities) if intensities else 0,"arrival_time":"UNAVAILABLE_WITHOUT_RECORDED_STEP_HISTORY","source_status":simulation_result.get("source_status","SIMULATED")}

def a4_uncertainty(source_status: str, missing_fraction: float, stale_minutes: float|None, model_validated: bool) -> dict:
    reasons=[]; confidence=1.0
    if source_status in ("SIMULATED","UNAVAILABLE"): reasons.append(f"input status is {source_status}"); confidence-=.35
    if missing_fraction>0: reasons.append("inputs are incomplete"); confidence-=min(.35,missing_fraction*.5)
    if stale_minutes is None: reasons.append("freshness is unknown"); confidence-=.15
    elif stale_minutes>60: reasons.append("observations are stale"); confidence-=min(.25,stale_minutes/600)
    if not model_validated: reasons.append("model is not independently validated"); confidence-=.25
    return {"assessment":"A4_UNCERTAINTY","confidence_indicator":round(max(0,confidence),3),"reasons":reasons,"source_status":source_status,"is_operational_confidence":False}

def a5_strategy_candidates(fire_cells: list[tuple[int,int]], barriers: list[list[tuple[int,int]]]|None=None) -> dict:
    barriers=barriers or []
    proposed=[]
    if fire_cells:
        # Illustrative straight-ahead candidate across the prevailing eastward axis.
        front=max(y for _,y in fire_cells)
        proposed=[(x,min(63,front+3)) for x in range(max(0,min(x for x,_ in fire_cells)-3),min(64,max(x for x,_ in fire_cells)+4))]
    existing={c for b in barriers for c in b}
    overlap=len(existing.intersection(proposed))
    return {"assessment":"A5_STRATEGY","candidate_cells":proposed,"existing_barrier_overlap":overlap,"source_status":"SIMULATED","requires_human_review":True,"feasibility":"UNAVAILABLE_WITHOUT_FIELD_AND_ACCESS_DATA"}

def a6_resource_capacity(resources: list[dict], tasks: list[dict]) -> dict:
    available=[r for r in resources if r.get("status")=="AVAILABLE"]
    used=set(); assignments=[]; unmet=[]
    for task in sorted(tasks,key=lambda t:t.get("priority",0),reverse=True):
        candidate=next((r for r in available if r.get("id") not in used and int(r.get("cooldown_remaining_steps",0))==0 and int(r.get("capacity_units",10**9))>=int(task.get("required_capacity",1)) and set(task.get("capabilities",[])).issubset(set(r.get("capabilities",[])))),None)
        if candidate is None: unmet.append(task.get("id")); continue
        used.add(candidate.get("id")); assignments.append({"task_id":task.get("id"),"resource_id":candidate.get("id"),"status":"PROPOSED","approval_required":True})
    statuses={r.get("source_status") for r in resources}
    source_status=next(iter(statuses)) if len(statuses)==1 and next(iter(statuses)) in ("SIMULATED","CACHED","LIVE") else "UNAVAILABLE"
    return {"assessment":"A6_RESOURCE_OPTIMISATION","assignments":assignments,"unmet_task_ids":unmet,"source_status":source_status,"travel_feasibility":"UNAVAILABLE_WITHOUT_ROAD_GRAPH","approval_required":True,"dispatch_issued":False}

def a7_outcome(state: list[list[str]], tick: int, cell_area_ha: float=1.0) -> dict:
    flat=[v for row in state for v in row]
    return {"assessment":"A7_OUTCOME","burned_area_ha":sum(v in ("BURNING","BURNED") for v in flat)*cell_area_ha,"active_cells":sum(v=="BURNING" for v in flat),"elapsed_minutes":tick*10,"containment_time_minutes":tick*10 if not any(v=="BURNING" for v in flat) else None,"source_status":"SIMULATED"}

def afterburn_assessment(simulation_result:dict)->dict:
    """Summarize the modeled burn footprint without claiming observed damage."""
    cells=simulation_result.get("cells",[])
    burned=[]; active=0; intensities=[]
    for y,row in enumerate(cells):
        for x,cell in enumerate(row):
            if cell.get("state")=="BURNING": active+=1
            if cell.get("state") in ("BURNING","BURNED"):
                burned.append((x,y)); intensities.append(float(cell.get("intensity",0)))
    perimeter=a3_propagation(simulation_result)["perimeter_cells"]
    return {"assessment":"AFTERBURN_SIMULATION_FOOTPRINT","source_status":simulation_result.get("source_status","UNAVAILABLE"),"burned_area_ha":len(burned)*1.0,"burned_cells":len(burned),"active_cells_at_end":active,"perimeter_cell_count":len(perimeter),"mean_modeled_intensity":sum(intensities)/len(intensities) if intensities else None,"dataset_provenance":simulation_result.get("input_provenance",{}),"unavailable_impacts":{"soil_erosion":"UNAVAILABLE_WITHOUT_POST_FIRE_SOIL_DATA","vegetation_recovery":"UNAVAILABLE_WITHOUT_FOLLOW_UP_OBSERVATIONS","infrastructure_damage":"UNAVAILABLE_WITHOUT_VERIFIED_ASSET_INSPECTIONS","air_quality":"UNAVAILABLE_WITHOUT_AIR_QUALITY_OBSERVATIONS"},"limitations":["This describes the model output footprint, not a verified fire perimeter or measured ecological impact.","Intensity is an uncalibrated model indicator; no damage classes are inferred."]}

"""Matched baseline versus counterfactual containment candidate evaluation."""
from __future__ import annotations
from copy import deepcopy
from uuid import uuid4
from .schemas import SimulationRequest
from .simulation import run
from .synthetic import generate_resources
from .assessments import a6_resource_capacity

def _candidate_barriers(x:int,y:int)->list[dict]:
    length=12; half=length//2; candidates=[]
    for offset in (-5,-3,3,5):
        yy=y+offset
        if 0<=yy<64:
            cells=[(xx,yy) for xx in range(max(0,x-half),min(64,x+half))]
            candidates.append({"candidate_id":f"H-{yy}","cells":cells,"orientation":"HORIZONTAL"})
        xx=x+offset
        if 0<=xx<64:
            cells=[(xx,yy) for yy in range(max(0,y-half),min(64,y+half))]
            candidates.append({"candidate_id":f"V-{xx}","cells":cells,"orientation":"VERTICAL"})
    return candidates

def compare_scenarios(request:SimulationRequest,resources:list[dict]|None=None)->dict:
    if request.dataset_id is None and request.source_status!="SIMULATED":
        raise ValueError("Matched scenario comparison requires explicitly SIMULATED inputs or a validated registered grid")
    baseline_request=request.model_copy(update={"containment_cells":[]})
    baseline=run(baseline_request).model_dump()
    assigned_resources=resources if resources is not None else generate_resources(request.config.seed)
    if resources is None or (assigned_resources and all(r.get("source_status")=="SIMULATED" for r in assigned_resources)):
        resource_data_status="SIMULATED"
    elif assigned_resources and all(r.get("source_status")=="CACHED" for r in assigned_resources):
        resource_data_status="CACHED"
    else:
        resource_data_status="UNAVAILABLE"
    ignition_x,ignition_y=request.ignition
    trials=[]
    for candidate in _candidate_barriers(ignition_x,ignition_y):
        allocation=a6_resource_capacity(assigned_resources,[{"id":candidate["candidate_id"],"priority":1,"capabilities":["containment"],"required_capacity":len(candidate["cells"])}])
        if not allocation["assignments"]: continue
        counterfactual=request.model_copy(update={"containment_cells":candidate["cells"]})
        result=run(counterfactual).model_dump()
        trials.append({"candidate":candidate,"allocation":allocation,"result":result})
    if not trials:
        return {"comparison_id":str(uuid4()),"status":"NO_FEASIBLE_RESOURCE_MATCH","source_status":baseline["source_status"],"baseline":baseline,"candidate":None,"matched_inputs":{"seed":request.config.seed,"dataset_id":request.dataset_id,"dataset_version":baseline["input_provenance"].get("version"),"grid":64,"resolution_m":100,"interval_minutes":10,"steps":request.steps,"ignition":request.ignition,"weather":baseline["weather_used"]},"resource_source_status":resource_data_status,"limitations":["No candidate resource met capability, availability, cooldown and capacity checks.","Road access, water logistics and travel time are unavailable."],"improvement":None}
    best=min(trials,key=lambda t:(t["result"]["burned_area_ha"],len(t["candidate"]["cells"]),t["candidate"]["candidate_id"]))
    base_area=float(baseline["burned_area_ha"]); candidate_area=float(best["result"]["burned_area_ha"])
    delta=candidate_area-base_area
    pct=(100*delta/base_area) if base_area else None
    source_status=baseline["source_status"]
    return {"comparison_id":str(uuid4()),"status":f"COMPLETED_{source_status}_COUNTERFACTUAL","source_status":source_status,"baseline":{"run_id":str(uuid4()),"strategy":"NO_INTERVENTION","source_status":source_status,"metrics":{"burned_area_ha":base_area,"containment_time_minutes":baseline["containment_time_minutes"],"active_cells":baseline["active_cells"],"resource_consumption":"UNAVAILABLE","unit_travel_distance_km":"UNAVAILABLE","prediction_quality":"UNAVAILABLE"}},"candidate":{"run_id":str(uuid4()),"strategy":"CONTAINMENT_BARRIER_CANDIDATE","source_status":source_status,"candidate_id":best["candidate"]["candidate_id"],"orientation":best["candidate"]["orientation"],"containment_cells":best["candidate"]["cells"],"metrics":{"burned_area_ha":candidate_area,"containment_time_minutes":best["result"]["containment_time_minutes"],"active_cells":best["result"]["active_cells"],"assigned_units":len(best["allocation"]["assignments"]),"resource_consumption":"UNAVAILABLE","unit_travel_distance_km":"UNAVAILABLE","prediction_quality":"UNAVAILABLE"},"allocation":best["allocation"],"execution_status":"COUNTERFACTUAL_ONLY_REQUIRES_HUMAN_REVIEW","route_feasibility":"UNAVAILABLE_WITHOUT_ROAD_GRAPH"},"matched_inputs":{"seed":request.config.seed,"dataset_id":request.dataset_id,"dataset_version":baseline["input_provenance"].get("version"),"grid":64,"resolution_m":100,"interval_minutes":10,"steps":request.steps,"ignition":request.ignition,"weather":baseline["weather_used"]},"resource_source_status":resource_data_status,"candidate_count_evaluated":len(trials),"selection_method":"Lowest simulated burned area among capacity/capability/availability-feasible candidate barriers; deterministic tie-break by barrier length and ID.","improvement":{"burned_area_delta_ha":delta,"burned_area_change_pct":pct,"positive_reduction":delta<0,"containment_time_delta_minutes":None if baseline["containment_time_minutes"] is None or best["result"]["containment_time_minutes"] is None else best["result"]["containment_time_minutes"]-baseline["containment_time_minutes"]},"limitations":["Barrier cells are counterfactual non-burnable cells; suppression physics and tactical construction time are not modeled.","This comparison uses a simplified uncalibrated spread model and synthetic resource records.","When the selected dataset is CACHED, its original source CRS and alignment with a real landscape still require confirmation.","Travel, cooldown changes, water usage, resource consumption and observation-based prediction quality are unavailable.","A simulated metric difference is not a guaranteed operational improvement or dispatch instruction."]}

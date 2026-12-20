"""Versioned, deterministic engine facades over shared assessment/simulation code."""
from __future__ import annotations
from datetime import datetime, timezone
from .schemas import SimulationRequest
from .simulation import run as run_twin
from .synthetic import generate_grid
from .assessments import a2_ignition_and_vulnerability, a3_propagation, a4_uncertainty, a5_strategy_candidates, a6_resource_capacity
from .model_pipeline import predict as model_predict

ENGINE_VERSION="0.2.0"
def _stamp(name:str, inputs:dict, result:dict)->dict:
    return {"engine":name,"engine_version":ENGINE_VERSION,"created_at":datetime.now(timezone.utc).isoformat(),"input_status":inputs.get("source_status","SIMULATED"),"result":result}

def firecast(request:SimulationRequest, seed:int=2026)->dict:
    if request.source_status!="SIMULATED":
        return _stamp("FIRECAST",{"source_status":request.source_status},{"status":"UNAVAILABLE","reason":"No LIVE/CACHED terrain and fuel adapter is connected; synthetic inputs were not substituted."})
    grid=generate_grid(seed)
    risk=a2_ignition_and_vulnerability(grid)
    inference_rows=[]
    for r in grid:
        x=r["cell_x"]
        inference_rows.append({"temperature_c":r["temperature_c"],"relative_humidity_pct":r["relative_humidity_pct"],"wind_speed_mps":request.weather.wind_speed_mps,"vegetation_density":r["vegetation_density"],"fuel_moisture":r["fuel_moisture"],"slope_deg":r["slope_deg"],"wind_alignment":(x-32)/32})
    try:
        learned=model_predict("ignition_risk",inference_rows,request.source_status)
        model_status={"status":"INFERENCE_AVAILABLE","model_version":learned["model_version"],"prediction_count":len(learned["predictions"]),"predictions":learned["predictions"],"real_world_accuracy_claim":False}
    except ValueError as exc:
        model_status={"status":"UNAVAILABLE","reason":str(exc),"predictions":[]}
    sim=run_twin(request).model_dump()
    propagation=a3_propagation(sim)
    uncertainty=a4_uncertainty(request.source_status,0,None,False)
    return _stamp("FIRECAST",{"source_status":request.source_status},{"ignition_risk_heuristic":risk,"trained_model_inference":model_status,"spread":propagation,"confidence":uncertainty,"limitation":"The risk heuristic is deterministic assessment logic; trained model metrics only reflect synthetic labels."})

def fireguard(assets:list[dict], fire_cells:list[tuple[int,int]])->dict:
    ranked=[]
    for asset in assets:
        if not all(k in asset for k in ("id","cell_x","cell_y")): continue
        d=min((((asset["cell_x"]-x)**2+(asset["cell_y"]-y)**2)**.5 for x,y in fire_cells),default=None)
        if d is not None: ranked.append({"asset_id":asset["id"],"distance_cells":round(d,2),"consequence":asset.get("consequence","UNAVAILABLE")})
    ranked.sort(key=lambda a:a["distance_cells"])
    return _stamp("FIREGUARD",{"source_status":"SIMULATED" if assets else "UNAVAILABLE"},{"protected_target_ranking":ranked,"status":"AVAILABLE" if assets else "UNAVAILABLE","missing_reason":None if assets else "No protected-asset layer supplied"})

def firesentinel(observations:list[dict], forecasts:list[dict])->dict:
    alerts=[]
    forecast_by_key={(x.get("cell_x"),x.get("cell_y")):x for x in forecasts}
    for obs in observations:
        key=(obs.get("cell_x"),obs.get("cell_y")); pred=forecast_by_key.get(key)
        if pred and obs.get("fire_state") and pred.get("fire_state") and obs["fire_state"]!=pred["fire_state"]:
            alerts.append({"type":"OBSERVATION_FORECAST_MISMATCH","cell":key,"source_status":obs.get("source_status","UNAVAILABLE")})
    status="SIMULATED" if observations or forecasts else "UNAVAILABLE"
    return _stamp("FIRESENTINEL",{"source_status":status},{"alerts":alerts,"observation_count":len(observations),"forecast_count":len(forecasts),"status":"MONITORING" if status!="UNAVAILABLE" else status})

def firetwin(request:SimulationRequest)->dict:
    result=run_twin(request).model_dump()
    return _stamp("FIRETWIN",{"source_status":request.source_status},{"simulation":result,"propagation":a3_propagation(result)})

def fireshield(resources:list[dict],tasks:list[dict])->dict:
    allocation=a6_resource_capacity(resources,tasks)
    return _stamp("FIRESHIELD",{"source_status":"SIMULATED" if resources else "UNAVAILABLE"},{"allocation":allocation,"route_status":"UNAVAILABLE_WITHOUT_ROAD_GRAPH","water_status":"UNAVAILABLE_WITHOUT_WATER_NETWORK"})

def run_engines(request:SimulationRequest,assets:list[dict]|None=None,resources:list[dict]|None=None,tasks:list[dict]|None=None,observations:list[dict]|None=None)->dict:
    if request.source_status!="SIMULATED": raise ValueError("The current local engine runner only accepts explicitly SIMULATED scenario inputs")
    twin=firetwin(request)
    active=[(x,y) for y,row in enumerate(twin["result"]["simulation"]["cells"]) for x,c in enumerate(row) if c["state"] in ("BURNING","BURNED")]
    fc=firecast(request)
    return {"incident_version":1,"engines":[fc,_stamp("FIREGUARD",{"source_status":"SIMULATED"},fireguard(assets or [],active)["result"]),firesentinel(observations or [],[]),twin,fireshield(resources or [],tasks or [])],"status":"SIMULATED","approval_required":True}

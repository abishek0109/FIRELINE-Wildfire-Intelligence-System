from fastapi import FastAPI, HTTPException, UploadFile, File, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from .schemas import SimulationRequest, ScenarioCompareRequest
from .simulation import run
from .synthetic import write_grid_csv, generate_grid, generate_resources
from .assessments import a1_data_quality, a2_ignition_and_vulnerability, a3_propagation, a4_uncertainty, a5_strategy_candidates, a6_resource_capacity, a7_outcome, afterburn_assessment
from .engines import run_engines
from .orchestrator import run_coordination
from .data_registry import ingest_dataset, list_datasets, get_dataset
from .model_pipeline import train_synthetic_models, list_models, activate_model, predict
from .scenarios import compare_scenarios
from .run_history import save_run, list_runs, get_run
from .alerts import current_alerts
from . import acquisition
from threading import Lock
import uuid
from pathlib import Path

app = FastAPI(title="FIRELINE local API", version="0.2.0", description="Local wildfire decision-support demonstrator. No real-world dispatch.")
app.add_middleware(CORSMiddleware, allow_origins=["http://127.0.0.1:5173", "http://localhost:5173"], allow_methods=["GET", "POST"], allow_headers=["*"])

_acquisition_jobs={}; _job_lock=Lock()

def _run_firms_job(job_id, start, end, sources):
    try:
        result=acquisition.download_firms(start,end,sources)
        with _job_lock: _acquisition_jobs[job_id]={"job_id":job_id,"status":"DOWNLOADED","result":result}
    except Exception as exc:
        with _job_lock: _acquisition_jobs[job_id]={"job_id":job_id,"status":"FAILED","error":str(exc)}

@app.get("/api/v1/datasets/catalog")
def external_dataset_catalog():
    return acquisition.status()

@app.get("/api/v1/datasets/status")
def external_dataset_status():
    return acquisition.status()

@app.post("/api/v1/datasets/acquire/firms")
def acquire_firms(payload:dict, background:BackgroundTasks):
    start=payload.get("start"); end=payload.get("end")
    if not start or not end: raise HTTPException(status_code=422,detail="start and end dates are required (YYYY-MM-DD)")
    try:
        from datetime import date
        date.fromisoformat(start); date.fromisoformat(end)
        if date.fromisoformat(end)<date.fromisoformat(start): raise ValueError("end must be on or after start")
    except (TypeError,ValueError) as exc: raise HTTPException(status_code=422,detail=str(exc)) from exc
    sources=payload.get("sources")
    if sources is not None and (not isinstance(sources,list) or not all(isinstance(s,str) for s in sources)): raise HTTPException(status_code=422,detail="sources must be an array of FIRMS source names")
    if not __import__("os").getenv("NASA_FIRMS_MAP_KEY"): raise HTTPException(status_code=400,detail="NASA_FIRMS_MAP_KEY is not configured")
    job_id=str(uuid.uuid4())
    with _job_lock: _acquisition_jobs[job_id]={"job_id":job_id,"status":"DOWNLOADING","error":None}
    background.add_task(_run_firms_job,job_id,start,end,sources)
    return {"job_id":job_id,"status":"DOWNLOADING"}

@app.get("/api/v1/datasets/jobs/{job_id}")
def acquisition_job(job_id:str):
    with _job_lock: result=_acquisition_jobs.get(job_id)
    if result is None: raise HTTPException(status_code=404,detail="Acquisition job not found (job state is local to this API process)")
    return result

@app.post("/api/v1/datasets/process/firms")
def process_firms():
    try: return acquisition.process_firms()
    except ValueError as exc: raise HTTPException(status_code=422,detail=str(exc)) from exc

@app.get("/health")
def health():
    return {"service": "fireline-api", "status": "LOCAL", "database": "UNAVAILABLE", "data_status": "SIMULATED"}

@app.get("/api/v1/datasets")
def datasets():
    return {"items": [
        {"name":"Synthetic terrain and vegetation","kind":"grid","status":"SIMULATED","version":"synthetic-1","validation":"VALIDATED_FOR_SCHEMA"},
        {"name":"Organiser weather observations","kind":"weather","status":"UNAVAILABLE","version":"none","validation":"NOT_SUPPLIED"},
    ],"uploaded":list_datasets()}

@app.post("/api/v1/datasets/upload")
async def upload_dataset(file: UploadFile=File(...), source_type: str="ORGANISER", source_id: str|None=None):
    try:
        content=await file.read(25*1024*1024+1)
        return ingest_dataset(file.filename or "upload",content,source_type,source_id)
    except ValueError as exc:
        raise HTTPException(status_code=422,detail=str(exc)) from exc

@app.get("/api/v1/datasets/registry")
def dataset_registry():
    return {"items":list_datasets()}

@app.get("/api/v1/datasets/{dataset_id}")
def dataset_detail(dataset_id:str):
    result=get_dataset(dataset_id)
    if result is None: raise HTTPException(status_code=404,detail="Dataset not found")
    return result

@app.post("/api/v1/datasets/synthetic/generate")
def generate_synthetic(seed: int = 2026):
    output = Path(__file__).resolve().parents[2] / "data" / "generated" / f"terrain-fuel-weather-{seed}.csv"
    return write_grid_csv(output, seed)

@app.get("/api/v1/assessments/a1")
def assess_quality(seed: int = 2026):
    rows = generate_grid(seed)
    ranges = {"elevation_m":(0,9000),"slope_deg":(0,90),"fuel_moisture":(0,1),"temperature_c":(-40,60),"relative_humidity_pct":(0,100),"wind_speed_mps":(0,60)}
    return a1_data_quality(rows, ranges)

@app.get("/api/v1/assessments/a2")
def assess_ignition(seed: int = 2026):
    return a2_ignition_and_vulnerability(generate_grid(seed))

@app.post("/api/v1/assessments/a3")
def assess_propagation(payload: dict):
    return a3_propagation(payload)

@app.get("/api/v1/assessments/a4")
def assess_uncertainty():
    return a4_uncertainty("SIMULATED", 0, None, False)

@app.post("/api/v1/assessments/a5")
def assess_strategy(payload: dict):
    return a5_strategy_candidates([tuple(x) for x in payload.get("fire_cells", [])], [[tuple(x) for x in row] for row in payload.get("barriers", [])])

@app.post("/api/v1/assessments/a6")
def assess_resources(payload: dict):
    return a6_resource_capacity(payload.get("resources", []), payload.get("tasks", []))

@app.get("/api/v1/resources")
def resource_roster(seed:int=2026):
    return {"source_status":"SIMULATED","items":generate_resources(seed),"limitations":["Roster is fictional and must not be used for dispatch.","Road access and real availability are not connected."]}

@app.post("/api/v1/resources/allocate")
def resource_allocate(payload:dict):
    resources=payload.get("resources")
    if resources is None: resources=generate_resources(int(payload.get("seed",2026)))
    tasks=payload.get("tasks",[])
    if not isinstance(resources,list) or not isinstance(tasks,list): raise HTTPException(status_code=422,detail="resources and tasks must be arrays")
    result=a6_resource_capacity(resources,tasks)
    return {**result,"seed":int(payload.get("seed",2026)) if payload.get("source_status","SIMULATED")=="SIMULATED" else None}

@app.get("/api/v1/alerts")
def alert_feed():
    return current_alerts()

@app.post("/api/v1/assessments/a7")
def assess_outcome(payload: dict):
    return a7_outcome(payload.get("state", []), int(payload.get("tick", 0)), float(payload.get("cell_area_ha", 1.0)))

@app.post("/api/v1/engines/run")
def engines_run(payload: dict):
    request = SimulationRequest.model_validate(payload.get("simulation", {}))
    try: return run_engines(request, payload.get("assets", []), payload.get("resources", []), payload.get("tasks", []), payload.get("observations", []))
    except ValueError as exc: raise HTTPException(status_code=422,detail=str(exc)) from exc

@app.post("/api/v1/incidents/{incident_id}/coordination-runs")
def coordination_run(incident_id: str, payload: dict):
    if payload.get("source_status","SIMULATED")!="SIMULATED": raise HTTPException(status_code=422,detail="Coordination is not enabled for LIVE/CACHED records until the shared data adapter is connected")
    return run_coordination(incident_id, [tuple(cell) for cell in payload.get("active_fire_cells", [])], payload.get("assets", []), payload.get("resources", []), payload.get("tasks", []), payload.get("source_status", "SIMULATED"), int(payload.get("version", 1)))

@app.post("/api/v1/simulation/run")
def simulation_run(request: SimulationRequest):
    try:
        result=run(request).model_dump(mode="json")
        return save_run(result)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

@app.get("/api/v1/simulation/runs")
def simulation_runs(limit:int=50):
    try: return list_runs(limit)
    except ValueError as exc: raise HTTPException(status_code=422,detail=str(exc)) from exc

@app.get("/api/v1/simulation/runs/{run_id}")
def simulation_run_detail(run_id:str):
    result=get_run(run_id)
    if result is None: raise HTTPException(status_code=404,detail="Simulation run not found")
    return result

@app.get("/api/v1/simulation/runs/{run_id}/afterburn")
def simulation_afterburn(run_id:str):
    saved=get_run(run_id)
    if saved is None: raise HTTPException(status_code=404,detail="Simulation run not found")
    return afterburn_assessment(saved["result"])

@app.post("/api/v1/models/train-synthetic")
def train_models(payload:dict|None=None):
    options=payload or {}
    try: return train_synthetic_models(int(options.get("seed",2026)),int(options.get("incident_count",20)),int(options.get("cells_per_incident",128)))
    except ValueError as exc: raise HTTPException(status_code=422,detail=str(exc)) from exc

@app.get("/api/v1/models")
def models():
    return list_models()

@app.post("/api/v1/models/{model_id}/activate")
def model_activate(model_id:str):
    try: return activate_model(model_id)
    except ValueError as exc: raise HTTPException(status_code=404,detail=str(exc)) from exc

@app.post("/api/v1/models/predict")
def model_predict(payload:dict):
    try: return predict(payload["target"],payload.get("rows",[]),payload.get("source_status","SIMULATED"))
    except KeyError as exc: raise HTTPException(status_code=422,detail="target is required") from exc
    except ValueError as exc: raise HTTPException(status_code=422,detail=str(exc)) from exc

@app.post("/api/v1/scenarios/compare")
def scenarios_compare(payload:ScenarioCompareRequest):
    try: return compare_scenarios(payload.simulation,payload.resources)
    except ValueError as exc: raise HTTPException(status_code=422,detail=str(exc)) from exc

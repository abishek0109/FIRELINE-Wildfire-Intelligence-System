from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from .schemas import SimulationRequest, ScenarioCompareRequest
from .simulation import run
from .synthetic import write_grid_csv, generate_grid
from .assessments import a1_data_quality, a2_ignition_and_vulnerability, a3_propagation, a4_uncertainty, a5_strategy_candidates, a6_resource_capacity, a7_outcome
from .engines import run_engines
from .orchestrator import run_coordination
from .data_registry import ingest_dataset, list_datasets, get_dataset
from .model_pipeline import train_synthetic_models, list_models, activate_model, predict
from .scenarios import compare_scenarios
from pathlib import Path

app = FastAPI(title="FIRELINE local API", version="0.1.0", description="Local wildfire decision-support demonstrator. No real-world dispatch.")
app.add_middleware(CORSMiddleware, allow_origins=["http://127.0.0.1:5173", "http://localhost:5173"], allow_methods=["GET", "POST"], allow_headers=["*"])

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
        return run(request).model_dump()
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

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

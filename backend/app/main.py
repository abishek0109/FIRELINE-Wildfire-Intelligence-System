"""FIRELINE FastAPI REST + WebSocket backend."""

from __future__ import annotations

import csv
import io
import json
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

load_dotenv()

from .agents import evaluate_agents
from .api.adaption import router as adaption_router
from .hybrid import init_hybrid_schema, router as hybrid_router, set_broadcast_callback
from .assessments import (
    run_a1_data_quality,
    run_a2_ignition_risk,
    run_a3_fire_propagation,
    run_a4_uncertainty,
    run_a5_intervention_strategy,
    run_a6_resource_optimisation,
    run_a7_outcome_effectiveness,
    run_all_assessments,
)
from .blackout import load_blackout_summary, run_blackout_pipeline
from .data_pipeline import (
    load_data_quality_report,
    load_processed_resources,
    load_processed_terrain,
    run_full_pipeline,
)
from .db import (
    ingest_idempotent_sync_item,
    init_db,
    list_datasets,
    list_events,
    list_incidents,
    list_plan_decisions,
    list_sync_jobs,
    log_event,
    record_plan_decision,
    save_dataset,
    upsert_alert_ack,
)
from .engines import get_engines_overview
from .ml.predict import get_model_metrics, get_terrain_ignition_risk, predict_single_transition
from .optimisation import optimize_unit_assignments, run_controlled_comparison
from .services.adaption_models import ensure_registry_schema
from .simulation import run_demo_simulation


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    init_hybrid_schema()
    ensure_registry_schema()
    set_broadcast_callback(ws_manager.broadcast)
    yield


app = FastAPI(
    title="FIRELINE Wildfire Intelligence & Command API",
    version="2.0.0",
    description=(
        "Offline-capable decision-support API for Ooty Hacks 2026 — Mission 01: The FIRELINE "
        "& Bonus Mission: The Blackout, with Adaption Labs integration."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(adaption_router)
app.include_router(hybrid_router)


class ConnectionManager:
    def __init__(self) -> None:
        self.active: list[WebSocket] = []

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self.active.append(ws)

    def disconnect(self, ws: WebSocket) -> None:
        if ws in self.active:
            self.active.remove(ws)

    async def broadcast(self, message: dict[str, Any]) -> None:
        stale: list[WebSocket] = []
        for ws in self.active:
            try:
                await ws.send_json(message)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.disconnect(ws)


ws_manager = ConnectionManager()


class SimulationRequest(BaseModel):
    ignitionRow: int = Field(31, ge=0, le=63)
    ignitionCol: int = Field(31, ge=0, le=63)
    steps: int = Field(12, ge=1, le=72)
    windSpeedKmh: float = Field(22.0, ge=0, le=120)
    windDirDeg: float = Field(68.0, ge=0, le=360)
    moisturePct: float = Field(22.0, ge=1, le=100)
    rainfallMmH: float = Field(0.0, ge=0, le=100)
    tempC: float = Field(27.0, ge=-10, le=60)
    humidityPct: float = Field(35.0, ge=0, le=100)
    suppressionStrength: float = Field(0.0, ge=0, le=1)
    useRealTerrain: bool = True
    useMlModel: bool = True
    seed: int = 42


class TransitionPredictRequest(BaseModel):
    fuelDensity: float = Field(..., ge=0.0, le=1.0)
    moisture: float = Field(..., ge=0.0, le=1.0)
    slopeDeg: float = Field(..., ge=-45.0, le=45.0)
    windTowardTargetMs: float = Field(..., ge=-40.0, le=40.0)
    distanceM: float = Field(100.0, ge=50.0, le=200.0)


class OptimisationRequest(BaseModel):
    targetCells: list[list[int]] = Field(default_factory=lambda: [[31, 33], [32, 32], [33, 31], [30, 33]])
    closedCells: list[list[int]] = Field(default_factory=list)
    waterAvailableKL: float = Field(627.0, ge=0)
    minWaterReservePct: float = Field(20.0, ge=0, le=80)


class ComparisonRequest(BaseModel):
    ignitionRow: int = Field(31, ge=0, le=63)
    ignitionCol: int = Field(31, ge=0, le=63)
    steps: int = Field(12, ge=1, le=36)
    windSpeedKmh: float = Field(22.0, ge=0, le=120)
    windDirDeg: float = Field(68.0, ge=0, le=360)
    moisturePct: float = Field(22.0, ge=1, le=100)
    tempC: float = Field(27.0, ge=-10, le=60)
    humidityPct: float = Field(35.0, ge=0, le=100)
    seed: int = 42
    useMlModel: bool = True


class PlanDecisionRequest(BaseModel):
    planId: str
    incidentId: str
    planVersion: int
    user: str
    role: str
    decision: str
    comments: str = ""


class AlertAckRequest(BaseModel):
    incidentId: str
    user: str


class SyncItemRequest(BaseModel):
    clientUuid: str
    entityType: str = "INCIDENT_OBSERVATION"
    payload: dict[str, Any]
    deviceRecordedAt: str


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "FIRELINE Command Backend",
        "version": "2.0.0",
        "mode": "OFFLINE_CAPABLE_LOCAL_ML",
        "dataStatus": "PROCESSED_BENCHMARK",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/incidents")
def get_incidents() -> dict[str, Any]:
    return {"items": list_incidents(), "dataStatus": "SIMULATED"}


@app.get("/api/events")
def get_events(limit: int = 50) -> dict[str, Any]:
    return {"items": list_events(limit)}


# --- Processed Datasets & Data Quality (A1) ---
@app.get("/api/data/quality-report")
def get_data_quality_report() -> dict[str, Any]:
    return load_data_quality_report()


@app.post("/api/data/pipeline/run")
def trigger_data_pipeline() -> dict[str, Any]:
    rep = run_full_pipeline()
    log_event(
        f"evt-etl-{uuid.uuid4().hex[:8]}",
        "INFO",
        "DATA_PIPELINE",
        f"Re-ran 64×64 pipeline: {rep['summary']['totalExactDuplicatesRemoved']} duplicates removed, alignment={rep['summary']['complete64x64Alignment']}.",
        "SERVER_ACK",
    )
    return rep


@app.get("/api/data/terrain")
def get_processed_terrain() -> dict[str, Any]:
    return load_processed_terrain()


@app.get("/api/data/resources")
def get_processed_resources() -> dict[str, Any]:
    units = load_processed_resources()
    return {"items": units, "count": len(units), "source": "core_reference/resources.csv"}


# --- Local Predictive ML ---
@app.get("/api/ml/metrics")
def ml_metrics() -> dict[str, Any]:
    return get_model_metrics()


@app.get("/api/ml/terrain-risk")
def ml_terrain_risk() -> dict[str, Any]:
    return get_terrain_ignition_risk()


@app.post("/api/ml/predict-transition")
def ml_predict_transition(req: TransitionPredictRequest) -> dict[str, Any]:
    return predict_single_transition(
        fuel_density=req.fuelDensity,
        moisture=req.moisture,
        slope_deg=req.slopeDeg,
        wind_toward_target_ms=req.windTowardTargetMs,
        distance_m=req.distanceM,
    )


# --- The Blackout (Partial Observability) ---
@app.get("/api/blackout/summary")
def blackout_summary() -> dict[str, Any]:
    return load_blackout_summary()


@app.post("/api/blackout/run")
def blackout_run() -> dict[str, Any]:
    res = run_blackout_pipeline(save_outputs=True)
    log_event(
        f"evt-bo-{uuid.uuid4().hex[:8]}",
        "INFO",
        "BLACKOUT",
        f"Executed Blackout causal reconstruction across {res['checkpointsProcessed']} checkpoints; causal_ok={res['allCausalChecksPassed']}.",
        "SERVER_ACK",
    )
    return res


# --- Assessments (A1–A7) & Five Engines ---
@app.get("/api/assessments")
def assessments_all(
    ignitionRow: int = 31,
    ignitionCol: int = 31,
    windSpeedKmh: float = 22.0,
    windDirDeg: float = 68.0,
    moisturePct: float = 22.0,
) -> dict[str, Any]:
    return run_all_assessments(ignitionRow, ignitionCol, windSpeedKmh, windDirDeg, moisturePct)


@app.get("/api/assessments/{assessment_id}")
def assessment_single(assessment_id: str) -> dict[str, Any]:
    aid = assessment_id.upper()
    dispatch = {
        "A1": run_a1_data_quality,
        "A2": run_a2_ignition_risk,
        "A3": run_a3_fire_propagation,
        "A4": run_a4_uncertainty,
        "A5": run_a5_intervention_strategy,
        "A6": run_a6_resource_optimisation,
        "A7": run_a7_outcome_effectiveness,
    }
    if aid not in dispatch:
        raise HTTPException(status_code=404, detail=f"Unknown assessment ID: {aid}. Valid: A1..A7")
    return dispatch[aid]()


@app.get("/api/engines")
def engines_overview() -> dict[str, Any]:
    return get_engines_overview()


# --- Simulation, Resource Optimisation & Controlled Comparison ---
@app.post("/api/simulation/run")
def run_simulation(req: SimulationRequest) -> dict[str, Any]:
    result = run_demo_simulation(
        ignition_row=req.ignitionRow,
        ignition_col=req.ignitionCol,
        steps=req.steps,
        wind_speed_kmh=req.windSpeedKmh,
        wind_dir_deg=req.windDirDeg,
        moisture_pct=req.moisturePct,
        rainfall_mm_h=req.rainfallMmH,
        temp_c=req.tempC,
        humidity_pct=req.humidityPct,
        suppression_strength=req.suppressionStrength,
        use_real_terrain=req.useRealTerrain,
        use_ml_model=req.useMlModel,
        seed=req.seed,
    )
    log_event(
        f"evt-sim-{uuid.uuid4().hex[:8]}",
        "INFO",
        "FIRE_SIM",
        f"Executed {req.steps}-step simulation at ({req.ignitionRow},{req.ignitionCol}) ml={req.useMlModel}; final area {result['finalMetrics']['burnedAreaHa']} ha.",
        "SERVER_ACK",
    )
    return result


@app.post("/api/optimisation/allocate")
def optimise_allocate(req: OptimisationRequest) -> dict[str, Any]:
    targets = [(int(p[0]), int(p[1])) for p in req.targetCells if len(p) == 2]
    closed = {(int(p[0]), int(p[1])) for p in req.closedCells if len(p) == 2}
    return optimize_unit_assignments(
        targets,
        closed_cells=closed,
        water_available_kl=req.waterAvailableKL,
        min_water_reserve_pct=req.minWaterReservePct,
    )


@app.post("/api/scenarios/compare")
def compare_scenarios(req: ComparisonRequest) -> dict[str, Any]:
    return run_controlled_comparison(
        ignition_row=req.ignitionRow,
        ignition_col=req.ignitionCol,
        steps=req.steps,
        wind_speed_kmh=req.windSpeedKmh,
        wind_dir_deg=req.windDirDeg,
        moisture_pct=req.moisturePct,
        temp_c=req.tempC,
        humidity_pct=req.humidityPct,
        seed=req.seed,
        use_ml_model=req.useMlModel,
    )


# --- Multi-Agent Coordination ---
@app.post("/api/agents/run")
def run_agents(payload: dict[str, Any]) -> dict[str, Any]:
    return evaluate_agents(payload)


# --- Plans & Alerts ---
@app.get("/api/plans/decisions")
def get_plan_decisions(incidentId: str | None = None) -> dict[str, Any]:
    return {"items": list_plan_decisions(incidentId)}


@app.post("/api/plans/decisions")
async def create_plan_decision(req: PlanDecisionRequest) -> dict[str, Any]:
    if req.decision not in ("APPROVE", "MODIFY", "REJECT"):
        raise HTTPException(status_code=400, detail="Decision must be APPROVE, MODIFY, or REJECT")
    if "read-only" in req.role.lower() or "analyst" in req.role.lower():
        raise HTTPException(status_code=403, detail="Read-only role cannot approve response plans")
    record = {
        "id": f"dec-{uuid.uuid4().hex[:8]}",
        "planId": req.planId,
        "incidentId": req.incidentId,
        "planVersion": req.planVersion,
        "user": req.user,
        "role": req.role,
        "decision": req.decision,
        "comments": req.comments,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    saved = record_plan_decision(record)
    await ws_manager.broadcast({"type": "PLAN_DECISION", "payload": saved})
    return saved


@app.post("/api/alerts/{alert_id}/ack")
async def acknowledge_alert(alert_id: str, req: AlertAckRequest) -> dict[str, Any]:
    ts = datetime.now(timezone.utc).isoformat()
    upsert_alert_ack(alert_id, req.incidentId, req.user, ts)
    evt = log_event(
        f"evt-ack-{uuid.uuid4().hex[:8]}",
        "AUDIT",
        "ALERTX",
        f"Alert {alert_id} acknowledged by {req.user} (simulated local alert).",
        "SERVER_ACK",
    )
    await ws_manager.broadcast({"type": "ALERT_ACK", "payload": {"alertId": alert_id, "user": req.user, "timestamp": ts}})
    return {"alertId": alert_id, "acknowledged": True, "acknowledgedAt": ts, "event": evt}


# --- Offline-to-Online Idempotent Sync ---
@app.post("/api/sync/items")
def sync_ingest(req: SyncItemRequest) -> dict[str, Any]:
    return ingest_idempotent_sync_item(req.clientUuid, req.entityType, req.payload, req.deviceRecordedAt)


@app.get("/api/sync/items")
def sync_list(limit: int = 50) -> dict[str, Any]:
    return {"items": list_sync_jobs(limit)}


# --- Uploaded User Datasets ---
@app.get("/api/datasets")
def get_datasets() -> dict[str, Any]:
    return {"items": list_datasets()}


@app.post("/api/datasets/upload")
async def upload_dataset(file: UploadFile = File(...)) -> dict[str, Any]:
    content = await file.read()
    filename = file.filename or "dataset.csv"
    ext = filename.split(".")[-1].lower()
    missing = 0
    duplicates = 0
    rows: list[dict[str, Any]] = []
    issues: list[str] = []

    try:
        text = content.decode("utf-8")
        if ext == "json":
            parsed = json.loads(text)
            rows = parsed if isinstance(parsed, list) else [parsed]
            fmt = "JSON"
        else:
            reader = csv.DictReader(io.StringIO(text))
            rows = list(reader)
            fmt = "CSV"
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Unable to parse dataset: {exc}") from exc

    seen: set[str] = set()
    for r in rows:
        sig = json.dumps(r, sort_keys=True)
        if sig in seen:
            duplicates += 1
        seen.add(sig)
        for v in r.values():
            if v is None or str(v).strip() == "":
                missing += 1

    if missing > 0:
        issues.append(f"{missing} missing cell value(s) detected.")
    if duplicates > 0:
        issues.append(f"{duplicates} duplicate record(s) found.")

    rec = {
        "id": f"ds-{uuid.uuid4().hex[:8]}",
        "name": filename.rsplit(".", 1)[0],
        "filename": filename,
        "format": fmt,
        "category": "INCIDENTS",
        "status": "CACHED",
        "recordCount": len(rows),
        "fileSizeKB": round(len(content) / 1024, 1),
        "uploadedAt": datetime.now(timezone.utc).isoformat(),
        "timestampRange": "User-supplied local upload",
        "spatialCoverage": "Unverified pending GIS CRS check",
        "freshnessLabel": "Uploaded locally just now",
        "validation": {
            "missingValues": missing,
            "duplicateRecords": duplicates,
            "unitWarnings": 0,
            "schemaValid": missing == 0 and duplicates == 0,
            "issues": issues,
        },
        "previewRows": rows[:5],
    }
    saved = save_dataset(rec)
    log_event(
        f"evt-ds-{uuid.uuid4().hex[:8]}",
        "INFO",
        "DATA_MGMT",
        f"Dataset {filename} uploaded ({len(rows)} records, {missing} missing, {duplicates} duplicates).",
        "SERVER_ACK",
    )
    return saved


@app.websocket("/ws/events")
async def websocket_events(ws: WebSocket) -> None:
    await ws_manager.connect(ws)
    try:
        await ws.send_json(
            {
                "type": "CONNECTED",
                "message": "FIRELINE local command WebSocket active",
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }
        )
        while True:
            _ = await ws.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(ws)

"""FIRELINE FastAPI REST + WebSocket backend."""

from __future__ import annotations

import csv
import io
import json
import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import FastAPI, File, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .agents import evaluate_agents
from .db import (
    init_db,
    list_datasets,
    list_events,
    list_incidents,
    list_plan_decisions,
    log_event,
    record_plan_decision,
    save_dataset,
    upsert_alert_ack,
)
from .simulation import run_demo_simulation

app = FastAPI(
    title="FIRELINE Wildfire Intelligence & Command API",
    version="1.0.0",
    description="Local-first decision-support API for Ooty Hacks 2026 — Mission 01: The FIRELINE.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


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


@app.on_event("startup")
def on_startup() -> None:
    init_db()


class SimulationRequest(BaseModel):
    ignitionRow: int = Field(28, ge=0, le=63)
    ignitionCol: int = Field(24, ge=0, le=63)
    steps: int = Field(12, ge=1, le=36)
    windSpeedKmh: float = Field(32.0, ge=0, le=120)
    windDirDeg: float = Field(68.0, ge=0, le=360)
    moisturePct: float = Field(19.0, ge=1, le=100)
    suppressionStrength: float = Field(0.0, ge=0, le=1)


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


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "FIRELINE Command Backend",
        "mode": "LOCAL_DEMO_OFFLINE_CAPABLE",
        "dataStatus": "SIMULATED",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/incidents")
def get_incidents() -> dict[str, Any]:
    return {"items": list_incidents(), "dataStatus": "SIMULATED"}


@app.get("/api/events")
def get_events(limit: int = 50) -> dict[str, Any]:
    return {"items": list_events(limit)}


@app.post("/api/simulation/run")
def run_simulation(req: SimulationRequest) -> dict[str, Any]:
    result = run_demo_simulation(
        ignition_row=req.ignitionRow,
        ignition_col=req.ignitionCol,
        steps=req.steps,
        wind_speed_kmh=req.windSpeedKmh,
        wind_dir_deg=req.windDirDeg,
        moisture_pct=req.moisturePct,
        suppression_strength=req.suppressionStrength,
    )
    log_event(
        f"evt-sim-{uuid.uuid4().hex[:8]}",
        "INFO",
        "FIRE_SIM",
        f"Executed {req.steps}-step demo simulation at ({req.ignitionRow},{req.ignitionCol}); final area {result['finalMetrics']['burnedAreaHa']} ha.",
        "SERVER_ACK",
    )
    return result


@app.post("/api/agents/run")
def run_agents(payload: dict[str, Any]) -> dict[str, Any]:
    return evaluate_agents(payload)


@app.get("/api/plans/decisions")
def get_plan_decisions(incidentId: str | None = None) -> dict[str, Any]:
    return {"items": list_plan_decisions(incidentId)}


@app.post("/api/plans/decisions")
async def create_plan_decision(req: PlanDecisionRequest) -> dict[str, Any]:
    if req.decision not in ("APPROVE", "MODIFY", "REJECT"):
        raise HTTPException(status_code=400, detail="Decision must be APPROVE, MODIFY, or REJECT")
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
                "message": "FIRELINE local command WebSocket active (SIMULATED demo stream)",
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }
        )
        while True:
            _ = await ws.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(ws)

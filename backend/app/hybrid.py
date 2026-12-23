"""FIRELINE Offline-Online Hybrid Sync, Multi-Device Auth, Conflict & Evidence Engine.

Provides:
- Device registration & CSPRNG bearer token auth (tokens stored hashed with SHA-256).
- Multi-device heartbeat & control-room device status registry.
- Persistent idempotent synchronization (`POST /api/sync/batch`, `GET /api/sync/status`).
- Optimistic version concurrency & conflict detection / resolution.
- Field incident CRUD with GPS provenance & SHA-256 integrity checksums.
- Evidence / photograph upload, disk persistence, integrity check & retrieval.
- Firefighter / field-team & resource status tracking.
- Cached emergency protocols (ICS / LCES / RULE-SAFE-01..04).
- Hybrid AI status & incident risk assessment endpoint.
- Central audit log trail & real-time WebSocket event broadcast hook.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Awaitable, Callable

from fastapi import APIRouter, Header, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from .db import get_conn, init_db, list_sync_jobs, log_event, utc_now
from .ml.predict import get_model_metrics, predict_single_transition

EVIDENCE_DIR = Path(__file__).resolve().parent.parent / "uploads" / "evidence"
MAX_EVIDENCE_BYTES = 10 * 1024 * 1024  # 10 MB per photo/evidence file
ALLOWED_EVIDENCE_MIMES = {
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "image/gif",
    "text/plain",
    "application/pdf",
}

DEMO_OPERATORS = [
    {
        "badgeId": "IC-NLG-01",
        "name": "R. Karthik",
        "role": "Incident Commander",
        "canApprove": True,
        "station": "Ooty Tactical Command Post (Demo)",
    },
    {
        "badgeId": "OP-NLG-07",
        "name": "A. Meenakshi",
        "role": "Operations Officer",
        "canApprove": True,
        "station": "Coonoor Forward Relay (Demo)",
    },
    {
        "badgeId": "AN-NLG-14",
        "name": "D. Pranav",
        "role": "Analyst (Read-Only)",
        "canApprove": False,
        "station": "GIS Intelligence Cell (Demo)",
    },
]

SEED_PROTOCOLS = [
    {
        "id": "PROTO-LCES-01",
        "code": "LCES-01",
        "title": "Lookouts, Communications, Escape Routes & Safety Zones",
        "category": "LIFE_SAFETY",
        "severity": "CRITICAL",
        "summary": "Mandatory field verification before engaging any active wildfire flank or ridge line.",
        "safetyRuleId": "RULE-SAFE-01",
        "version": 1,
        "steps": [
            "Assign a dedicated Lookout with clear sightlines to both fire behavior and working crew.",
            "Verify two-way Communications (primary VHF/radio channel + backup offline log protocol).",
            "Identify at least TWO unobstructed Escape Routes away from uphill/chimney terrain.",
            "Confirm a Safety Zone large enough to shelter the entire crew from radiant heat without deploying shelters.",
            "Re-evaluate immediately when wind speed shifts > 10 km/h or direction shifts > 30°.",
        ],
    },
    {
        "id": "PROTO-DEADZONE-02",
        "code": "COMMS-02",
        "title": "Forest Connectivity Blackout & Offline Operations SOP",
        "category": "COMMUNICATIONS",
        "severity": "HIGH",
        "summary": "Procedures when cellular/internet connectivity is lost inside dense shola or canyon sectors.",
        "safetyRuleId": "RULE-SAFE-04",
        "version": 1,
        "steps": [
            "Continue recording all incident detections, GPS fixes, photos, and status updates inside FIRELINE local storage.",
            "Do NOT clear browser/app storage while Pending Sync count > 0.",
            "Relay critical life-safety changes over VHF radio and mark alerts as RADIO_CONFIRMED only after voice acknowledgement.",
            "If GPS fix is unavailable under heavy canopy, log sector grid cell & landmark manually with explicit MANUAL provenance.",
            "Upon exiting dead-zone, allow automatic sync to complete and review any flagged conflicts before clearing device cache.",
        ],
    },
    {
        "id": "PROTO-WATER-03",
        "code": "WATER-03",
        "title": "Minimum Reservoir Reserve Floor Enforcement",
        "category": "RESOURCES",
        "severity": "HIGH",
        "summary": "Protects emergency reserve capacity across reservoirs, lakes, and static tanks.",
        "safetyRuleId": "RULE-SAFE-02",
        "version": 1,
        "steps": [
            "Maintain at least 20% minimum water reserve floor at every primary source unless Incident Commander logs an exception.",
            "Log tank remaining volume locally during every refill cycle so control room allocations stay accurate.",
            "Switch drafting units to alternate open check-dams or static tanks when any site reports LOW_LEVEL.",
        ],
    },
    {
        "id": "PROTO-EVAC-04",
        "code": "EVAC-04",
        "title": "Advisory-Only Evacuation Support & Human Sign-Off",
        "category": "EVACUATION",
        "severity": "CRITICAL",
        "summary": "Ensures no automated AI output ever triggers an unverified evacuation order or team dispatch.",
        "safetyRuleId": "RULE-SAFE-03",
        "version": 1,
        "steps": [
            "Treat all Flamecast / offline ML arrival estimates as ADVISORY decision support only.",
            "Cross-check road closures and smoke visibility before proposing evacuation corridors.",
            "Escalate any settlement within +60 min predicted perimeter directly to Incident Commander (IC-NLG-01) or Operations Officer.",
            "Record formal APPROVE / MODIFY / REJECT decision with operator badge ID in the Response Plan Centre.",
        ],
    },
    {
        "id": "PROTO-EVIDENCE-05",
        "code": "FIELD-05",
        "title": "Field Photo, Location & Hazard Evidence Integrity",
        "category": "DOCUMENTATION",
        "severity": "MODERATE",
        "summary": "Standardizes field evidence capture for post-fire Afterburn analysis and control-room verification.",
        "safetyRuleId": "RULE-SAFE-04",
        "version": 1,
        "steps": [
            "Capture wide-angle flame front, smoke column drift direction, and adjacent fuel type when safe.",
            "Verify device SHA-256 hash generation is recorded locally before leaving scene.",
            "Add concise caption noting wind direction observed, ember spotting, and access road obstructions.",
        ],
    },
]

# Optional WebSocket broadcast callback wired from main.py
_broadcast_cb: Callable[[dict[str, Any]], Awaitable[None]] | None = None


def set_broadcast_callback(cb: Callable[[dict[str, Any]], Awaitable[None]]) -> None:
    global _broadcast_cb
    _broadcast_cb = cb


async def _emit_ws(event_type: str, payload: dict[str, Any]) -> None:
    if _broadcast_cb is not None:
        try:
            await _broadcast_cb(
                {
                    "type": event_type,
                    "payload": payload,
                    "timestamp": utc_now(),
                }
            )
        except Exception:
            pass


def _sha256_text(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _canonical_checksum(payload: dict[str, Any]) -> str:
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return _sha256_text(canonical)


def _auth_required() -> bool:
    return os.getenv("FIRELINE_AUTH_REQUIRED", "false").lower() in ("1", "true", "yes")


def _safe_add_column(cur: sqlite3.Cursor, table: str, column: str, definition: str) -> None:
    cols = {row["name"] for row in cur.execute(f"PRAGMA table_info({table})").fetchall()}
    if column not in cols:
        cur.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")


def init_hybrid_schema() -> None:
    """Create and migrate all tables required by the Offline-Online Hybrid Architecture."""
    init_db()
    EVIDENCE_DIR.mkdir(parents=True, exist_ok=True)
    conn = get_conn()
    cur = conn.cursor()

    # Migrate existing sync_jobs table safely
    _safe_add_column(cur, "sync_jobs", "device_id", "TEXT DEFAULT 'unknown-device'")
    _safe_add_column(cur, "sync_jobs", "version", "INTEGER DEFAULT 1")
    _safe_add_column(cur, "sync_jobs", "checksum_sha256", "TEXT")
    _safe_add_column(cur, "sync_jobs", "conflict_id", "TEXT")
    _safe_add_column(cur, "sync_jobs", "error_message", "TEXT")

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS devices (
            device_id TEXT PRIMARY KEY,
            label TEXT NOT NULL,
            device_type TEXT NOT NULL DEFAULT 'FIELD_MOBILE',
            operator_name TEXT NOT NULL DEFAULT 'Unassigned',
            operator_badge_id TEXT,
            operator_role TEXT,
            app_version TEXT NOT NULL DEFAULT '5.0.0',
            auth_token_hash TEXT,
            registered_at TEXT NOT NULL,
            last_seen_at TEXT NOT NULL,
            last_sync_at TEXT,
            last_sync_status TEXT DEFAULT 'IDLE',
            pending_count INTEGER DEFAULT 0,
            sync_total INTEGER DEFAULT 0,
            sync_failed INTEGER DEFAULT 0,
            is_online INTEGER DEFAULT 1
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS auth_sessions (
            token_hash TEXT PRIMARY KEY,
            device_id TEXT NOT NULL,
            badge_id TEXT NOT NULL,
            user_name TEXT NOT NULL,
            role TEXT NOT NULL,
            can_approve INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            revoked INTEGER NOT NULL DEFAULT 0
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS field_incidents (
            id TEXT PRIMARY KEY,
            client_uuid TEXT UNIQUE,
            name TEXT NOT NULL,
            sector TEXT NOT NULL,
            status TEXT NOT NULL,
            risk_level TEXT NOT NULL,
            lat REAL,
            lon REAL,
            gps_accuracy_m REAL,
            gps_source TEXT NOT NULL DEFAULT 'UNAVAILABLE',
            grid_row INTEGER NOT NULL DEFAULT 31,
            grid_col INTEGER NOT NULL DEFAULT 31,
            detection_source TEXT NOT NULL,
            active_area_ha REAL NOT NULL DEFAULT 0.0,
            notes TEXT NOT NULL DEFAULT '',
            reporter_name TEXT NOT NULL DEFAULT 'Field Crew',
            device_id TEXT NOT NULL DEFAULT 'unknown-device',
            version INTEGER NOT NULL DEFAULT 1,
            checksum_sha256 TEXT,
            sync_status TEXT NOT NULL DEFAULT 'SYNCED',
            ai_risk_score REAL,
            ai_source TEXT,
            payload_json TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            server_received_at TEXT NOT NULL
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS incident_evidence (
            id TEXT PRIMARY KEY,
            client_uuid TEXT UNIQUE,
            incident_id TEXT NOT NULL,
            filename TEXT NOT NULL,
            mime_type TEXT NOT NULL,
            size_bytes INTEGER NOT NULL,
            sha256_hash TEXT NOT NULL,
            storage_path TEXT NOT NULL,
            caption TEXT NOT NULL DEFAULT '',
            captured_at TEXT NOT NULL,
            gps_lat REAL,
            gps_lon REAL,
            device_id TEXT NOT NULL DEFAULT 'unknown-device',
            uploaded_by TEXT NOT NULL DEFAULT 'Field Crew',
            server_received_at TEXT NOT NULL
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS field_unit_status (
            unit_id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            unit_type TEXT NOT NULL,
            status TEXT NOT NULL,
            personnel_count INTEGER NOT NULL DEFAULT 0,
            water_remaining_l REAL NOT NULL DEFAULT 0,
            water_capacity_l REAL NOT NULL DEFAULT 0,
            assigned_incident_id TEXT,
            lat REAL,
            lon REAL,
            equipment_notes TEXT NOT NULL DEFAULT '',
            version INTEGER NOT NULL DEFAULT 1,
            updated_by TEXT NOT NULL DEFAULT 'System',
            device_id TEXT NOT NULL DEFAULT 'control-room',
            client_uuid TEXT,
            updated_at TEXT NOT NULL,
            server_received_at TEXT NOT NULL
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS sync_conflicts (
            id TEXT PRIMARY KEY,
            entity_type TEXT NOT NULL,
            entity_id TEXT NOT NULL,
            client_uuid TEXT NOT NULL,
            device_id TEXT NOT NULL,
            base_version INTEGER,
            server_version INTEGER,
            client_timestamp TEXT NOT NULL,
            server_timestamp TEXT NOT NULL,
            client_payload_json TEXT NOT NULL,
            server_payload_json TEXT NOT NULL,
            reason TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'OPEN',
            resolution_strategy TEXT,
            resolved_by TEXT,
            resolved_at TEXT,
            created_at TEXT NOT NULL
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS sync_audit_logs (
            id TEXT PRIMARY KEY,
            level TEXT NOT NULL,
            actor TEXT NOT NULL,
            role TEXT NOT NULL,
            device_id TEXT NOT NULL,
            action TEXT NOT NULL,
            entity_type TEXT NOT NULL,
            entity_id TEXT NOT NULL,
            client_uuid TEXT,
            status TEXT NOT NULL,
            details TEXT NOT NULL,
            checksum_sha256 TEXT,
            timestamp TEXT NOT NULL
        )
        """
    )

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS emergency_protocols (
            id TEXT PRIMARY KEY,
            code TEXT NOT NULL,
            title TEXT NOT NULL,
            category TEXT NOT NULL,
            severity TEXT NOT NULL,
            summary TEXT NOT NULL,
            steps_json TEXT NOT NULL,
            safety_rule_id TEXT,
            version INTEGER NOT NULL DEFAULT 1,
            updated_at TEXT NOT NULL
        )
        """
    )

    # Seed protocols if empty
    now = utc_now()
    for p in SEED_PROTOCOLS:
        cur.execute(
            """
            INSERT OR IGNORE INTO emergency_protocols
            (id, code, title, category, severity, summary, steps_json, safety_rule_id, version, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                p["id"],
                p["code"],
                p["title"],
                p["category"],
                p["severity"],
                p["summary"],
                json.dumps(p["steps"]),
                p["safetyRuleId"],
                p["version"],
                now,
            ),
        )

    # Seed default benchmark unit statuses if empty
    if cur.execute("SELECT COUNT(*) as cnt FROM field_unit_status").fetchone()["cnt"] == 0:
        seed_units = [
            ("U1", "Nilgiri Engine 01", "ENGINE", "AVAILABLE", 6, 4000, 4000, "INC-2026-041", 11.425, 76.670, "Pump inspected, VHF Ch-2 active"),
            ("U2", "Shola Hand Crew A", "HAND_CREW", "DEPLOYED", 10, 400, 600, "INC-2026-041", 11.414, 76.696, "Hand tools + pulaskis deployed"),
            ("U3", "Coonoor Water Tender", "TANKER", "EN_ROUTE", 3, 9500, 12000, "INC-2026-041", 11.404, 76.701, "Refill plan: Check-dam C-1"),
            ("U4", "Rapid Response Unit 04", "RAPID_RESPONSE", "STANDBY", 4, 1500, 1500, None, 11.396, 76.680, "On standby for flank shift"),
            ("U5", "Highland Crew B", "HAND_CREW", "AVAILABLE", 8, 500, 500, None, 11.430, 76.688, "Ready at Ooty staging depot"),
            ("U6", "Recon Drone Team 06", "DRONE_RECON", "DEPLOYED", 2, 0, 0, "INC-2026-042", 11.401, 76.709, "Thermal payload battery 74%"),
        ]
        for u in seed_units:
            cur.execute(
                """
                INSERT INTO field_unit_status
                (unit_id, name, unit_type, status, personnel_count, water_remaining_l, water_capacity_l,
                 assigned_incident_id, lat, lon, equipment_notes, version, updated_by, device_id, updated_at, server_received_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'Seed Init', 'control-room', ?, ?)
                """,
                (*u, now, now),
            )

    conn.commit()
    conn.close()


def _write_audit(
    *,
    level: str,
    actor: str,
    role: str,
    device_id: str,
    action: str,
    entity_type: str,
    entity_id: str,
    status: str,
    details: str,
    client_uuid: str | None = None,
    checksum_sha256: str | None = None,
) -> dict[str, Any]:
    aid = f"aud-{uuid.uuid4().hex[:10]}"
    ts = utc_now()
    conn = get_conn()
    conn.execute(
        """
        INSERT INTO sync_audit_logs
        (id, level, actor, role, device_id, action, entity_type, entity_id, client_uuid, status, details, checksum_sha256, timestamp)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (aid, level, actor, role, device_id, action, entity_type, entity_id, client_uuid, status, details, checksum_sha256, ts),
    )
    conn.commit()
    conn.close()
    return {
        "id": aid,
        "level": level,
        "actor": actor,
        "role": role,
        "deviceId": device_id,
        "action": action,
        "entityType": entity_type,
        "entityId": entity_id,
        "clientUuid": client_uuid,
        "status": status,
        "details": details,
        "checksumSha256": checksum_sha256,
        "timestamp": ts,
    }


def _resolve_auth(
    authorization: str | None,
    x_device_token: str | None,
) -> dict[str, Any] | None:
    """Resolve optional bearer session token or device token (stored as SHA-256 hash)."""
    token = None
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
    elif x_device_token:
        token = x_device_token.strip()

    if not token:
        if _auth_required():
            raise HTTPException(status_code=401, detail="Authentication token required (Bearer or X-Device-Token).")
        return None

    th = _sha256_text(token)
    conn = get_conn()
    sess = conn.execute(
        "SELECT * FROM auth_sessions WHERE token_hash = ? AND revoked = 0",
        (th,),
    ).fetchone()
    if sess:
        if sess["expires_at"] < utc_now():
            conn.close()
            raise HTTPException(status_code=401, detail="Session token expired.")
        conn.close()
        return {
            "type": "session",
            "deviceId": sess["device_id"],
            "badgeId": sess["badge_id"],
            "userName": sess["user_name"],
            "role": sess["role"],
            "canApprove": bool(sess["can_approve"]),
        }

    dev = conn.execute(
        "SELECT * FROM devices WHERE auth_token_hash = ?",
        (th,),
    ).fetchone()
    conn.close()
    if dev:
        return {
            "type": "device",
            "deviceId": dev["device_id"],
            "badgeId": dev["operator_badge_id"] or "FIELD",
            "userName": dev["operator_name"],
            "role": dev["operator_role"] or "Field Operator",
            "canApprove": False,
        }

    raise HTTPException(status_code=401, detail="Invalid authentication token.")


def _upsert_device_seen(
    device_id: str,
    *,
    label: str | None = None,
    operator_name: str | None = None,
    operator_badge_id: str | None = None,
    operator_role: str | None = None,
    pending_count: int | None = None,
    sync_status: str | None = None,
    synced_delta: int = 0,
    failed_delta: int = 0,
    mark_synced: bool = False,
) -> None:
    now = utc_now()
    conn = get_conn()
    row = conn.execute("SELECT * FROM devices WHERE device_id = ?", (device_id,)).fetchone()
    if not row:
        conn.execute(
            """
            INSERT INTO devices
            (device_id, label, operator_name, operator_badge_id, operator_role, registered_at, last_seen_at,
             last_sync_at, last_sync_status, pending_count, sync_total, sync_failed, is_online)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
            """,
            (
                device_id,
                label or f"Field Device {device_id[-6:]}",
                operator_name or "Field Operator",
                operator_badge_id,
                operator_role or "Operations Officer",
                now,
                now,
                now if mark_synced else None,
                sync_status or "IDLE",
                pending_count or 0,
                synced_delta,
                failed_delta,
            ),
        )
    else:
        conn.execute(
            """
            UPDATE devices
            SET label = COALESCE(?, label),
                operator_name = COALESCE(?, operator_name),
                operator_badge_id = COALESCE(?, operator_badge_id),
                operator_role = COALESCE(?, operator_role),
                last_seen_at = ?,
                last_sync_at = CASE WHEN ? THEN ? ELSE last_sync_at END,
                last_sync_status = COALESCE(?, last_sync_status),
                pending_count = COALESCE(?, pending_count),
                sync_total = sync_total + ?,
                sync_failed = sync_failed + ?,
                is_online = 1
            WHERE device_id = ?
            """,
            (
                label,
                operator_name,
                operator_badge_id,
                operator_role,
                now,
                1 if mark_synced else 0,
                now,
                sync_status,
                pending_count,
                synced_delta,
                failed_delta,
                device_id,
            ),
        )
    conn.commit()
    conn.close()


def _row_to_incident(row: sqlite3.Row) -> dict[str, Any]:
    extra = json.loads(row["payload_json"]) if row["payload_json"] else {}
    return {
        **extra,
        "id": row["id"],
        "clientUuid": row["client_uuid"],
        "name": row["name"],
        "sector": row["sector"],
        "status": row["status"],
        "riskLevel": row["risk_level"],
        "lat": row["lat"],
        "lon": row["lon"],
        "gpsAccuracyM": row["gps_accuracy_m"],
        "gpsSource": row["gps_source"],
        "gridRow": row["grid_row"],
        "gridCol": row["grid_col"],
        "detectionSource": row["detection_source"],
        "activeAreaHa": row["active_area_ha"],
        "notes": row["notes"],
        "reporterName": row["reporter_name"],
        "deviceId": row["device_id"],
        "version": row["version"],
        "checksumSha256": row["checksum_sha256"],
        "syncStatus": row["sync_status"],
        "aiRiskScore": row["ai_risk_score"],
        "aiSource": row["ai_source"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
        "serverReceivedAt": row["server_received_at"],
    }


def _row_to_unit(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "unitId": row["unit_id"],
        "name": row["name"],
        "unitType": row["unit_type"],
        "status": row["status"],
        "personnelCount": row["personnel_count"],
        "waterRemainingL": row["water_remaining_l"],
        "waterCapacityL": row["water_capacity_l"],
        "assignedIncidentId": row["assigned_incident_id"],
        "lat": row["lat"],
        "lon": row["lon"],
        "equipmentNotes": row["equipment_notes"],
        "version": row["version"],
        "updatedBy": row["updated_by"],
        "deviceId": row["device_id"],
        "clientUuid": row["client_uuid"],
        "updatedAt": row["updated_at"],
        "serverReceivedAt": row["server_received_at"],
    }


def _ingest_incident_entity(
    client_uuid: str,
    payload: dict[str, Any],
    device_id: str,
    device_recorded_at: str,
    base_version: int | None,
    actor: str,
    role: str,
) -> dict[str, Any]:
    now = utc_now()
    inc_id = str(payload.get("id") or f"FLD-{uuid.uuid4().hex[:6].upper()}")
    checksum = _canonical_checksum(payload)
    conn = get_conn()
    existing = conn.execute(
        "SELECT * FROM field_incidents WHERE id = ? OR client_uuid = ?",
        (inc_id, client_uuid),
    ).fetchone()

    if existing and existing["client_uuid"] == client_uuid and existing["version"] >= (base_version or 1) and existing["checksum_sha256"] == checksum:
        conn.close()
        return {
            "outcome": "DUPLICATE",
            "status": "SYNCED",
            "duplicate": True,
            "entityId": existing["id"],
            "serverVersion": existing["version"],
            "serverRecord": _row_to_incident(existing),
        }

    # Conflict check: server has a newer version than client's base_version
    if existing and base_version is not None and existing["version"] > base_version and existing["updated_at"] != device_recorded_at:
        conflict_id = f"cnf-{uuid.uuid4().hex[:8]}"
        server_rec = _row_to_incident(existing)
        conn.execute(
            """
            INSERT INTO sync_conflicts
            (id, entity_type, entity_id, client_uuid, device_id, base_version, server_version,
             client_timestamp, server_timestamp, client_payload_json, server_payload_json, reason, status, created_at)
            VALUES (?, 'FIELD_INCIDENT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)
            """,
            (
                conflict_id,
                existing["id"],
                client_uuid,
                device_id,
                base_version,
                existing["version"],
                device_recorded_at,
                existing["updated_at"],
                json.dumps(payload),
                json.dumps(server_rec),
                f"Version mismatch: client based on v{base_version}, server is already at v{existing['version']}.",
                now,
            ),
        )
        conn.commit()
        conn.close()
        _write_audit(
            level="WARN",
            actor=actor,
            role=role,
            device_id=device_id,
            action="CONFLICT_DETECTED",
            entity_type="FIELD_INCIDENT",
            entity_id=existing["id"],
            client_uuid=client_uuid,
            status="CONFLICT",
            details=f"Conflict {conflict_id}: client v{base_version} vs server v{existing['version']}.",
            checksum_sha256=checksum,
        )
        return {
            "outcome": "CONFLICT",
            "status": "CONFLICT",
            "duplicate": False,
            "conflictId": conflict_id,
            "entityId": existing["id"],
            "serverVersion": existing["version"],
            "serverRecord": server_rec,
            "message": f"Conflict detected against server v{existing['version']}.",
        }

    new_version = (existing["version"] + 1) if existing else int(payload.get("version") or 1)
    created_at = existing["created_at"] if existing else str(payload.get("createdAt") or device_recorded_at)
    stored_payload = {
        **payload,
        "id": inc_id,
        "version": new_version,
        "syncStatus": "SYNCED",
        "serverReceivedAt": now,
    }
    conn.execute(
        """
        INSERT OR REPLACE INTO field_incidents
        (id, client_uuid, name, sector, status, risk_level, lat, lon, gps_accuracy_m, gps_source,
         grid_row, grid_col, detection_source, active_area_ha, notes, reporter_name, device_id,
         version, checksum_sha256, sync_status, ai_risk_score, ai_source, payload_json,
         created_at, updated_at, server_received_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SYNCED', ?, ?, ?, ?, ?, ?)
        """,
        (
            inc_id,
            client_uuid,
            str(payload.get("name") or "Untitled Field Incident"),
            str(payload.get("sector") or "Field Sector"),
            str(payload.get("status") or "ACTIVE"),
            str(payload.get("riskLevel") or "HIGH"),
            float(payload["lat"]) if payload.get("lat") is not None else None,
            float(payload["lon"]) if payload.get("lon") is not None else None,
            float(payload["gpsAccuracyM"]) if payload.get("gpsAccuracyM") is not None else None,
            str(payload.get("gpsSource") or "UNAVAILABLE"),
            int(payload.get("gridRow") if payload.get("gridRow") is not None else 31),
            int(payload.get("gridCol") if payload.get("gridCol") is not None else 31),
            str(payload.get("detectionSource") or "Field Report"),
            float(payload.get("activeAreaHa") or 0.0),
            str(payload.get("notes") or ""),
            str(payload.get("reporterName") or actor),
            device_id,
            new_version,
            checksum,
            float(payload["aiRiskScore"]) if payload.get("aiRiskScore") is not None else None,
            str(payload.get("aiSource")) if payload.get("aiSource") else None,
            json.dumps(stored_payload),
            created_at,
            device_recorded_at,
            now,
        ),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM field_incidents WHERE id = ?", (inc_id,)).fetchone()
    conn.close()
    saved = _row_to_incident(row)
    _write_audit(
        level="INFO",
        actor=actor,
        role=role,
        device_id=device_id,
        action="INCIDENT_UPSERT",
        entity_type="FIELD_INCIDENT",
        entity_id=inc_id,
        client_uuid=client_uuid,
        status="SYNCED",
        details=f"Synced field incident '{saved['name']}' (v{new_version}, gps={saved['gpsSource']}).",
        checksum_sha256=checksum,
    )
    return {
        "outcome": "UPDATED" if existing else "CREATED",
        "status": "SYNCED",
        "duplicate": False,
        "entityId": inc_id,
        "serverVersion": new_version,
        "serverRecord": saved,
    }


def _ingest_unit_status_entity(
    client_uuid: str,
    payload: dict[str, Any],
    device_id: str,
    device_recorded_at: str,
    base_version: int | None,
    actor: str,
    role: str,
) -> dict[str, Any]:
    now = utc_now()
    unit_id = str(payload.get("unitId") or "")
    if not unit_id:
        raise ValueError("UNIT_STATUS payload requires unitId")
    checksum = _canonical_checksum(payload)
    conn = get_conn()
    existing = conn.execute("SELECT * FROM field_unit_status WHERE unit_id = ?", (unit_id,)).fetchone()

    if existing and existing["client_uuid"] == client_uuid:
        conn.close()
        return {
            "outcome": "DUPLICATE",
            "status": "SYNCED",
            "duplicate": True,
            "entityId": unit_id,
            "serverVersion": existing["version"],
            "serverRecord": _row_to_unit(existing),
        }

    if existing and base_version is not None and existing["version"] > base_version and existing["updated_at"] != device_recorded_at:
        conflict_id = f"cnf-{uuid.uuid4().hex[:8]}"
        server_rec = _row_to_unit(existing)
        conn.execute(
            """
            INSERT INTO sync_conflicts
            (id, entity_type, entity_id, client_uuid, device_id, base_version, server_version,
             client_timestamp, server_timestamp, client_payload_json, server_payload_json, reason, status, created_at)
            VALUES (?, 'UNIT_STATUS', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)
            """,
            (
                conflict_id,
                unit_id,
                client_uuid,
                device_id,
                base_version,
                existing["version"],
                device_recorded_at,
                existing["updated_at"],
                json.dumps(payload),
                json.dumps(server_rec),
                f"Unit status conflict: client based on v{base_version}, server at v{existing['version']}.",
                now,
            ),
        )
        conn.commit()
        conn.close()
        _write_audit(
            level="WARN",
            actor=actor,
            role=role,
            device_id=device_id,
            action="CONFLICT_DETECTED",
            entity_type="UNIT_STATUS",
            entity_id=unit_id,
            client_uuid=client_uuid,
            status="CONFLICT",
            details=f"Unit {unit_id} conflict {conflict_id}: client v{base_version} vs server v{existing['version']}.",
            checksum_sha256=checksum,
        )
        return {
            "outcome": "CONFLICT",
            "status": "CONFLICT",
            "duplicate": False,
            "conflictId": conflict_id,
            "entityId": unit_id,
            "serverVersion": existing["version"],
            "serverRecord": server_rec,
            "message": f"Conflict detected against server v{existing['version']}.",
        }

    new_version = (existing["version"] + 1) if existing else 1
    conn.execute(
        """
        INSERT OR REPLACE INTO field_unit_status
        (unit_id, name, unit_type, status, personnel_count, water_remaining_l, water_capacity_l,
         assigned_incident_id, lat, lon, equipment_notes, version, updated_by, device_id,
         client_uuid, updated_at, server_received_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            unit_id,
            str(payload.get("name") or (existing["name"] if existing else unit_id)),
            str(payload.get("unitType") or (existing["unit_type"] if existing else "HAND_CREW")),
            str(payload.get("status") or (existing["status"] if existing else "AVAILABLE")),
            int(payload.get("personnelCount") if payload.get("personnelCount") is not None else (existing["personnel_count"] if existing else 0)),
            float(payload.get("waterRemainingL") if payload.get("waterRemainingL") is not None else (existing["water_remaining_l"] if existing else 0)),
            float(payload.get("waterCapacityL") if payload.get("waterCapacityL") is not None else (existing["water_capacity_l"] if existing else 0)),
            payload.get("assignedIncidentId", existing["assigned_incident_id"] if existing else None),
            float(payload["lat"]) if payload.get("lat") is not None else (existing["lat"] if existing else None),
            float(payload["lon"]) if payload.get("lon") is not None else (existing["lon"] if existing else None),
            str(payload.get("equipmentNotes") if payload.get("equipmentNotes") is not None else (existing["equipment_notes"] if existing else "")),
            new_version,
            str(payload.get("updatedBy") or actor),
            device_id,
            client_uuid,
            device_recorded_at,
            now,
        ),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM field_unit_status WHERE unit_id = ?", (unit_id,)).fetchone()
    conn.close()
    saved = _row_to_unit(row)
    _write_audit(
        level="INFO",
        actor=actor,
        role=role,
        device_id=device_id,
        action="UNIT_STATUS_UPDATE",
        entity_type="UNIT_STATUS",
        entity_id=unit_id,
        client_uuid=client_uuid,
        status="SYNCED",
        details=f"Unit {unit_id} updated to {saved['status']} (v{new_version}).",
        checksum_sha256=checksum,
    )
    return {
        "outcome": "UPDATED" if existing else "CREATED",
        "status": "SYNCED",
        "duplicate": False,
        "entityId": unit_id,
        "serverVersion": new_version,
        "serverRecord": saved,
    }


def _store_evidence_bytes(
    *,
    client_uuid: str,
    incident_id: str,
    filename: str,
    mime_type: str,
    data: bytes,
    caption: str,
    captured_at: str,
    gps_lat: float | None,
    gps_lon: float | None,
    device_id: str,
    uploaded_by: str,
    expected_sha256: str | None = None,
) -> dict[str, Any]:
    if mime_type not in ALLOWED_EVIDENCE_MIMES:
        raise ValueError(f"Unsupported evidence MIME type: {mime_type}")
    if len(data) == 0:
        raise ValueError("Evidence payload is empty.")
    if len(data) > MAX_EVIDENCE_BYTES:
        raise ValueError(f"Evidence exceeds {MAX_EVIDENCE_BYTES // (1024 * 1024)} MB limit.")

    actual_hash = _sha256_bytes(data)
    if expected_sha256 and expected_sha256.lower() != actual_hash.lower():
        raise ValueError("Evidence SHA-256 integrity check failed.")

    conn = get_conn()
    existing = conn.execute("SELECT * FROM incident_evidence WHERE client_uuid = ?", (client_uuid,)).fetchone()
    if existing:
        conn.close()
        return {
            "outcome": "DUPLICATE",
            "status": "SYNCED",
            "duplicate": True,
            "evidence": {
                "id": existing["id"],
                "clientUuid": existing["client_uuid"],
                "incidentId": existing["incident_id"],
                "filename": existing["filename"],
                "mimeType": existing["mime_type"],
                "sizeBytes": existing["size_bytes"],
                "sha256Hash": existing["sha256_hash"],
                "caption": existing["caption"],
                "capturedAt": existing["captured_at"],
                "gpsLat": existing["gps_lat"],
                "gpsLon": existing["gps_lon"],
                "deviceId": existing["device_id"],
                "uploadedBy": existing["uploaded_by"],
                "serverReceivedAt": existing["server_received_at"],
                "url": f"/api/field/evidence/{existing['id']}",
            },
        }

    EVIDENCE_DIR.mkdir(parents=True, exist_ok=True)
    eid = f"evd-{uuid.uuid4().hex[:10]}"
    safe_ext = Path(filename).suffix.lower() or ".bin"
    if len(safe_ext) > 8 or not safe_ext.startswith("."):
        safe_ext = ".bin"
    storage_path = EVIDENCE_DIR / f"{eid}{safe_ext}"
    storage_path.write_bytes(data)
    now = utc_now()

    conn.execute(
        """
        INSERT INTO incident_evidence
        (id, client_uuid, incident_id, filename, mime_type, size_bytes, sha256_hash, storage_path,
         caption, captured_at, gps_lat, gps_lon, device_id, uploaded_by, server_received_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            eid,
            client_uuid,
            incident_id,
            Path(filename).name[:120],
            mime_type,
            len(data),
            actual_hash,
            str(storage_path),
            caption[:500],
            captured_at,
            gps_lat,
            gps_lon,
            device_id,
            uploaded_by,
            now,
        ),
    )
    conn.commit()
    conn.close()
    _write_audit(
        level="INFO",
        actor=uploaded_by,
        role="Field Operator",
        device_id=device_id,
        action="EVIDENCE_STORED",
        entity_type="EVIDENCE",
        entity_id=eid,
        client_uuid=client_uuid,
        status="SYNCED",
        details=f"Stored evidence '{Path(filename).name}' ({len(data)} bytes) for {incident_id}.",
        checksum_sha256=actual_hash,
    )
    return {
        "outcome": "CREATED",
        "status": "SYNCED",
        "duplicate": False,
        "evidence": {
            "id": eid,
            "clientUuid": client_uuid,
            "incidentId": incident_id,
            "filename": Path(filename).name[:120],
            "mimeType": mime_type,
            "sizeBytes": len(data),
            "sha256Hash": actual_hash,
            "caption": caption[:500],
            "capturedAt": captured_at,
            "gpsLat": gps_lat,
            "gpsLon": gps_lon,
            "deviceId": device_id,
            "uploadedBy": uploaded_by,
            "serverReceivedAt": now,
            "url": f"/api/field/evidence/{eid}",
        },
    }


def _ingest_evidence_entity(
    client_uuid: str,
    payload: dict[str, Any],
    device_id: str,
    device_recorded_at: str,
    actor: str,
) -> dict[str, Any]:
    data_url = str(payload.get("dataUrl") or payload.get("dataBase64") or "")
    mime_type = str(payload.get("mimeType") or "image/jpeg").lower()
    if data_url.startswith("data:"):
        header, _, b64 = data_url.partition(",")
        if ";base64" in header:
            mime_type = header.split(";")[0].replace("data:", "").strip().lower() or mime_type
        raw = base64.b64decode(b64)
    elif data_url:
        raw = base64.b64decode(data_url)
    else:
        raise ValueError("Evidence sync payload missing base64 data.")

    res = _store_evidence_bytes(
        client_uuid=client_uuid,
        incident_id=str(payload.get("incidentId") or "UNLINKED"),
        filename=str(payload.get("filename") or "field-photo.jpg"),
        mime_type=mime_type,
        data=raw,
        caption=str(payload.get("caption") or ""),
        captured_at=str(payload.get("capturedAt") or device_recorded_at),
        gps_lat=float(payload["gpsLat"]) if payload.get("gpsLat") is not None else None,
        gps_lon=float(payload["gpsLon"]) if payload.get("gpsLon") is not None else None,
        device_id=device_id,
        uploaded_by=str(payload.get("uploadedBy") or actor),
        expected_sha256=payload.get("sha256Hash"),
    )
    return {
        "outcome": res["outcome"],
        "status": res["status"],
        "duplicate": res["duplicate"],
        "entityId": res["evidence"]["id"],
        "serverRecord": res["evidence"],
    }


# ---------------------------------------------------------------------------
# FastAPI Router & Request Models
# ---------------------------------------------------------------------------
router = APIRouter(tags=["Hybrid Offline-Online Sync & Field Ops"])


class DeviceRegisterRequest(BaseModel):
    deviceId: str = Field(..., min_length=4, max_length=80)
    label: str = Field("Field Device", min_length=2, max_length=120)
    deviceType: str = "FIELD_WEB"
    operatorName: str = "Field Operator"
    operatorBadgeId: str | None = None
    operatorRole: str = "Operations Officer"
    appVersion: str = "5.0.0"


class DeviceHeartbeatRequest(BaseModel):
    pendingCount: int = 0
    syncStatus: str = "IDLE"
    operatorName: str | None = None


class AuthSessionRequest(BaseModel):
    badgeId: str
    deviceId: str
    passcode: str = ""


class SyncBatchItem(BaseModel):
    clientUuid: str = Field(..., min_length=4, max_length=120)
    entityType: str
    entityId: str | None = None
    payload: dict[str, Any]
    deviceRecordedAt: str
    baseVersion: int | None = None
    checksumSha256: str | None = None


class SyncBatchRequest(BaseModel):
    deviceId: str = "unknown-device"
    operatorName: str = "Field Operator"
    operatorRole: str = "Operations Officer"
    items: list[SyncBatchItem]


class ConflictResolveRequest(BaseModel):
    strategy: str  # KEEP_SERVER | ACCEPT_CLIENT | MERGE
    mergedPayload: dict[str, Any] | None = None
    resolvedBy: str = "Incident Commander"
    role: str = "Incident Commander"


class HybridAssessRequest(BaseModel):
    fuelDensity: float = Field(0.65, ge=0.0, le=1.0)
    moisture: float = Field(0.22, ge=0.0, le=1.0)
    slopeDeg: float = Field(10.0, ge=-45.0, le=45.0)
    windTowardTargetMs: float = Field(5.0, ge=-40.0, le=40.0)
    distanceM: float = Field(100.0, ge=50.0, le=200.0)
    incidentName: str = "Field Incident"
    sector: str = "Nilgiris"


@router.get("/api/auth/operators")
def list_operators() -> dict[str, Any]:
    return {
        "operators": DEMO_OPERATORS,
        "authRequired": _auth_required(),
        "passcodeConfigured": bool(os.getenv("FIRELINE_OPERATOR_PASSCODE")),
    }


@router.post("/api/auth/session")
def create_auth_session(req: AuthSessionRequest) -> dict[str, Any]:
    op = next((o for o in DEMO_OPERATORS if o["badgeId"] == req.badgeId), None)
    if not op:
        raise HTTPException(status_code=404, detail=f"Unknown operator badge ID: {req.badgeId}")

    configured_pass = os.getenv("FIRELINE_OPERATOR_PASSCODE", "")
    if configured_pass and not hmac.compare_digest(req.passcode, configured_pass):
        raise HTTPException(status_code=401, detail="Invalid operator passcode.")

    raw_token = f"fls_{secrets.token_urlsafe(32)}"
    token_hash = _sha256_text(raw_token)
    now = datetime.now(timezone.utc)
    expires = now + timedelta(hours=24)

    conn = get_conn()
    conn.execute(
        """
        INSERT INTO auth_sessions
        (token_hash, device_id, badge_id, user_name, role, can_approve, created_at, expires_at, revoked)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
        """,
        (
            token_hash,
            req.deviceId,
            op["badgeId"],
            op["name"],
            op["role"],
            1 if op["canApprove"] else 0,
            now.isoformat(),
            expires.isoformat(),
        ),
    )
    conn.commit()
    conn.close()

    _upsert_device_seen(
        req.deviceId,
        operator_name=op["name"],
        operator_badge_id=op["badgeId"],
        operator_role=op["role"],
    )
    _write_audit(
        level="AUDIT",
        actor=op["name"],
        role=op["role"],
        device_id=req.deviceId,
        action="AUTH_SESSION_CREATED",
        entity_type="SESSION",
        entity_id=op["badgeId"],
        status="AUTHENTICATED",
        details=f"Issued 24h bearer session token for {op['badgeId']} on device {req.deviceId}.",
    )
    return {
        "sessionToken": raw_token,
        "expiresAt": expires.isoformat(),
        "operator": op,
        "deviceId": req.deviceId,
    }


@router.post("/api/auth/logout")
def revoke_session(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    if authorization and authorization.lower().startswith("bearer "):
        th = _sha256_text(authorization[7:].strip())
        conn = get_conn()
        conn.execute("UPDATE auth_sessions SET revoked = 1 WHERE token_hash = ?", (th,))
        conn.commit()
        conn.close()
    return {"ok": True}


@router.post("/api/devices/register")
async def register_device(req: DeviceRegisterRequest) -> dict[str, Any]:
    now = utc_now()
    device_token = f"fld_{secrets.token_urlsafe(32)}"
    token_hash = _sha256_text(device_token)
    conn = get_conn()
    existing = conn.execute("SELECT registered_at, sync_total, sync_failed FROM devices WHERE device_id = ?", (req.deviceId,)).fetchone()
    if existing:
        conn.execute(
            """
            UPDATE devices
            SET label = ?, device_type = ?, operator_name = ?, operator_badge_id = ?, operator_role = ?,
                app_version = ?, auth_token_hash = ?, last_seen_at = ?, is_online = 1
            WHERE device_id = ?
            """,
            (
                req.label,
                req.deviceType,
                req.operatorName,
                req.operatorBadgeId,
                req.operatorRole,
                req.appVersion,
                token_hash,
                now,
                req.deviceId,
            ),
        )
    else:
        conn.execute(
            """
            INSERT INTO devices
            (device_id, label, device_type, operator_name, operator_badge_id, operator_role,
             app_version, auth_token_hash, registered_at, last_seen_at, last_sync_status, is_online)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'REGISTERED', 1)
            """,
            (
                req.deviceId,
                req.label,
                req.deviceType,
                req.operatorName,
                req.operatorBadgeId,
                req.operatorRole,
                req.appVersion,
                token_hash,
                now,
                now,
            ),
        )
    conn.commit()
    conn.close()

    _write_audit(
        level="AUDIT",
        actor=req.operatorName,
        role=req.operatorRole,
        device_id=req.deviceId,
        action="DEVICE_REGISTERED",
        entity_type="DEVICE",
        entity_id=req.deviceId,
        status="ACTIVE",
        details=f"Registered field device '{req.label}' ({req.deviceType}).",
    )
    await _emit_ws("DEVICE_UPDATE", {"deviceId": req.deviceId, "label": req.label, "status": "ONLINE"})
    return {
        "deviceId": req.deviceId,
        "label": req.label,
        "deviceToken": device_token,
        "registeredAt": existing["registered_at"] if existing else now,
        "serverTime": now,
    }


@router.post("/api/devices/{device_id}/heartbeat")
async def device_heartbeat(device_id: str, req: DeviceHeartbeatRequest) -> dict[str, Any]:
    _upsert_device_seen(
        device_id,
        operator_name=req.operatorName,
        pending_count=req.pendingCount,
        sync_status=req.syncStatus,
    )
    await _emit_ws("DEVICE_HEARTBEAT", {"deviceId": device_id, "pendingCount": req.pendingCount, "syncStatus": req.syncStatus})
    return {"ok": True, "deviceId": device_id, "serverTime": utc_now()}


@router.get("/api/devices")
def list_devices() -> dict[str, Any]:
    conn = get_conn()
    rows = conn.execute("SELECT * FROM devices ORDER BY last_seen_at DESC").fetchall()
    conn.close()
    now_dt = datetime.now(timezone.utc)
    items = []
    for r in rows:
        try:
            seen_dt = datetime.fromisoformat(r["last_seen_at"].replace("Z", "+00:00"))
            online = (now_dt - seen_dt).total_seconds() < 120
        except Exception:
            online = bool(r["is_online"])
        items.append(
            {
                "deviceId": r["device_id"],
                "label": r["label"],
                "deviceType": r["device_type"],
                "operatorName": r["operator_name"],
                "operatorBadgeId": r["operator_badge_id"],
                "operatorRole": r["operator_role"],
                "appVersion": r["app_version"],
                "registeredAt": r["registered_at"],
                "lastSeenAt": r["last_seen_at"],
                "lastSyncAt": r["last_sync_at"],
                "lastSyncStatus": r["last_sync_status"],
                "pendingCount": r["pending_count"],
                "syncTotal": r["sync_total"],
                "syncFailed": r["sync_failed"],
                "online": online,
            }
        )
    return {"items": items, "count": len(items)}


@router.post("/api/sync/batch")
async def sync_batch(
    req: SyncBatchRequest,
    authorization: str | None = Header(default=None),
    x_device_token: str | None = Header(default=None),
) -> dict[str, Any]:
    auth = _resolve_auth(authorization, x_device_token)
    actor = auth["userName"] if auth else req.operatorName
    role = auth["role"] if auth else req.operatorRole
    device_id = auth["deviceId"] if auth and auth["type"] == "device" else req.deviceId

    results: list[dict[str, Any]] = []
    synced_count = 0
    duplicate_count = 0
    conflict_count = 0
    failed_count = 0

    for item in req.items:
        now = utc_now()
        try:
            # Verify optional payload checksum
            computed_sum = _canonical_checksum(item.payload)
            if item.checksumSha256 and item.entityType != "EVIDENCE" and item.checksumSha256.lower() != computed_sum.lower():
                raise ValueError("Payload SHA-256 integrity verification failed.")

            # First check idempotency log
            conn = get_conn()
            prior = conn.execute("SELECT * FROM sync_jobs WHERE client_uuid = ?", (item.clientUuid,)).fetchone()
            conn.close()
            if prior and prior["status"] in ("SERVER_ACK", "SYNCED", "DUPLICATE"):
                duplicate_count += 1
                results.append(
                    {
                        "clientUuid": item.clientUuid,
                        "entityType": item.entityType,
                        "entityId": item.entityId,
                        "status": "SYNCED",
                        "duplicate": True,
                        "outcome": "DUPLICATE",
                        "serverReceivedAt": prior["server_received_at"],
                    }
                )
                continue

            etype = item.entityType.upper()
            if etype in ("FIELD_INCIDENT", "INCIDENT"):
                res = _ingest_incident_entity(
                    item.clientUuid, item.payload, device_id, item.deviceRecordedAt, item.baseVersion, actor, role
                )
            elif etype in ("UNIT_STATUS", "RESOURCE_STATUS"):
                res = _ingest_unit_status_entity(
                    item.clientUuid, item.payload, device_id, item.deviceRecordedAt, item.baseVersion, actor, role
                )
            elif etype == "EVIDENCE":
                res = _ingest_evidence_entity(
                    item.clientUuid, item.payload, device_id, item.deviceRecordedAt, actor
                )
            else:
                # Generic observation / alert / protocol ack stored idempotently in sync_jobs
                res = {
                    "outcome": "CREATED",
                    "status": "SYNCED",
                    "duplicate": False,
                    "entityId": item.entityId or item.clientUuid,
                }

            conn = get_conn()
            conn.execute(
                """
                INSERT OR REPLACE INTO sync_jobs
                (client_uuid, entity_type, payload_json, device_recorded_at, server_received_at, status,
                 device_id, version, checksum_sha256, conflict_id, error_message)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
                """,
                (
                    item.clientUuid,
                    etype,
                    json.dumps(item.payload if etype != "EVIDENCE" else {"incidentId": item.payload.get("incidentId"), "filename": item.payload.get("filename")}),
                    item.deviceRecordedAt,
                    now,
                    res["status"],
                    device_id,
                    res.get("serverVersion") or item.baseVersion or 1,
                    item.checksumSha256 or computed_sum,
                    res.get("conflictId"),
                ),
            )
            conn.commit()
            conn.close()

            if res.get("duplicate"):
                duplicate_count += 1
            elif res["status"] == "CONFLICT":
                conflict_count += 1
            else:
                synced_count += 1

            results.append(
                {
                    "clientUuid": item.clientUuid,
                    "entityType": etype,
                    **res,
                    "serverReceivedAt": now,
                }
            )
        except Exception as exc:
            failed_count += 1
            err_msg = str(exc)
            conn = get_conn()
            conn.execute(
                """
                INSERT OR REPLACE INTO sync_jobs
                (client_uuid, entity_type, payload_json, device_recorded_at, server_received_at, status,
                 device_id, version, error_message)
                VALUES (?, ?, ?, ?, ?, 'FAILED', ?, ?, ?)
                """,
                (
                    item.clientUuid,
                    item.entityType,
                    json.dumps({"entityId": item.entityId}),
                    item.deviceRecordedAt,
                    now,
                    device_id,
                    item.baseVersion or 1,
                    err_msg,
                ),
            )
            conn.commit()
            conn.close()
            _write_audit(
                level="ERROR",
                actor=actor,
                role=role,
                device_id=device_id,
                action="SYNC_ITEM_FAILED",
                entity_type=item.entityType,
                entity_id=item.entityId or item.clientUuid,
                client_uuid=item.clientUuid,
                status="FAILED",
                details=err_msg,
            )
            results.append(
                {
                    "clientUuid": item.clientUuid,
                    "entityType": item.entityType,
                    "entityId": item.entityId,
                    "status": "FAILED",
                    "duplicate": False,
                    "outcome": "ERROR",
                    "error": err_msg,
                }
            )

    summary_status = "PARTIAL" if (failed_count > 0 or conflict_count > 0) and synced_count > 0 else "CONFLICT" if conflict_count > 0 else "FAILED" if failed_count > 0 else "SYNCED"
    _upsert_device_seen(
        device_id,
        operator_name=actor,
        operator_role=role,
        sync_status=summary_status,
        synced_delta=synced_count,
        failed_delta=failed_count,
        mark_synced=synced_count > 0 or duplicate_count > 0,
    )

    if synced_count > 0 or conflict_count > 0:
        await _emit_ws(
            "SYNC_BATCH",
            {
                "deviceId": device_id,
                "synced": synced_count,
                "duplicates": duplicate_count,
                "conflicts": conflict_count,
                "failed": failed_count,
            },
        )
        log_event(
            f"evt-sync-{uuid.uuid4().hex[:8]}",
            "INFO" if conflict_count == 0 else "WARN",
            "HYBRID_SYNC",
            f"Device {device_id} batch sync: {synced_count} synced, {duplicate_count} duplicate(s) skipped, {conflict_count} conflict(s), {failed_count} failed.",
            "SERVER_ACK",
        )

    return {
        "deviceId": device_id,
        "status": summary_status,
        "summary": {
            "total": len(req.items),
            "synced": synced_count,
            "duplicates": duplicate_count,
            "conflicts": conflict_count,
            "failed": failed_count,
        },
        "results": results,
        "serverTime": utc_now(),
    }


@router.get("/api/sync/status")
def get_sync_status() -> dict[str, Any]:
    conn = get_conn()
    jobs_total = conn.execute("SELECT COUNT(*) as c FROM sync_jobs").fetchone()["c"]
    jobs_ack = conn.execute("SELECT COUNT(*) as c FROM sync_jobs WHERE status IN ('SERVER_ACK', 'SYNCED')").fetchone()["c"]
    jobs_failed = conn.execute("SELECT COUNT(*) as c FROM sync_jobs WHERE status = 'FAILED'").fetchone()["c"]
    conflicts_open = conn.execute("SELECT COUNT(*) as c FROM sync_conflicts WHERE status = 'OPEN'").fetchone()["c"]
    incidents_count = conn.execute("SELECT COUNT(*) as c FROM field_incidents").fetchone()["c"]
    evidence_count = conn.execute("SELECT COUNT(*) as c FROM incident_evidence").fetchone()["c"]
    devices_count = conn.execute("SELECT COUNT(*) as c FROM devices").fetchone()["c"]
    last_job = conn.execute("SELECT server_received_at FROM sync_jobs ORDER BY server_received_at DESC LIMIT 1").fetchone()
    conn.close()
    return {
        "serverTime": utc_now(),
        "totalSyncJobs": jobs_total,
        "acknowledgedJobs": jobs_ack,
        "failedJobs": jobs_failed,
        "openConflicts": conflicts_open,
        "fieldIncidents": incidents_count,
        "evidenceFiles": evidence_count,
        "registeredDevices": devices_count,
        "lastSyncReceivedAt": last_job["server_received_at"] if last_job else None,
        "recentJobs": list_sync_jobs(15),
    }


@router.get("/api/sync/conflicts")
def list_conflicts(status: str | None = None) -> dict[str, Any]:
    conn = get_conn()
    if status:
        rows = conn.execute("SELECT * FROM sync_conflicts WHERE status = ? ORDER BY created_at DESC", (status.upper(),)).fetchall()
    else:
        rows = conn.execute("SELECT * FROM sync_conflicts ORDER BY created_at DESC").fetchall()
    conn.close()
    return {
        "items": [
            {
                "id": r["id"],
                "entityType": r["entity_type"],
                "entityId": r["entity_id"],
                "clientUuid": r["client_uuid"],
                "deviceId": r["device_id"],
                "baseVersion": r["base_version"],
                "serverVersion": r["server_version"],
                "clientTimestamp": r["client_timestamp"],
                "serverTimestamp": r["server_timestamp"],
                "clientPayload": json.loads(r["client_payload_json"]),
                "serverPayload": json.loads(r["server_payload_json"]),
                "reason": r["reason"],
                "status": r["status"],
                "resolutionStrategy": r["resolution_strategy"],
                "resolvedBy": r["resolved_by"],
                "resolvedAt": r["resolved_at"],
                "createdAt": r["created_at"],
            }
            for r in rows
        ]
    }


@router.post("/api/sync/conflicts/{conflict_id}/resolve")
async def resolve_conflict(
    conflict_id: str,
    req: ConflictResolveRequest,
    authorization: str | None = Header(default=None),
    x_device_token: str | None = Header(default=None),
) -> dict[str, Any]:
    _resolve_auth(authorization, x_device_token)
    strat = req.strategy.upper()
    if strat not in ("KEEP_SERVER", "ACCEPT_CLIENT", "MERGE"):
        raise HTTPException(status_code=400, detail="Strategy must be KEEP_SERVER, ACCEPT_CLIENT, or MERGE.")

    conn = get_conn()
    row = conn.execute("SELECT * FROM sync_conflicts WHERE id = ?", (conflict_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Conflict not found.")

    client_payload = json.loads(row["client_payload_json"])
    server_payload = json.loads(row["server_payload_json"])
    conn.close()

    resolved_record = server_payload
    if strat in ("ACCEPT_CLIENT", "MERGE"):
        chosen = req.mergedPayload if (strat == "MERGE" and req.mergedPayload) else client_payload
        chosen["id"] = row["entity_id"] if row["entity_type"] == "FIELD_INCIDENT" else chosen.get("id")
        if row["entity_type"] == "FIELD_INCIDENT":
            res = _ingest_incident_entity(
                f"{row['client_uuid']}-res-{uuid.uuid4().hex[:4]}",
                chosen,
                row["device_id"],
                utc_now(),
                row["server_version"],  # force advance cleanly over current server version
                req.resolvedBy,
                req.role,
            )
            resolved_record = res.get("serverRecord", chosen)
        elif row["entity_type"] == "UNIT_STATUS":
            chosen["unitId"] = row["entity_id"]
            res = _ingest_unit_status_entity(
                f"{row['client_uuid']}-res-{uuid.uuid4().hex[:4]}",
                chosen,
                row["device_id"],
                utc_now(),
                row["server_version"],
                req.resolvedBy,
                req.role,
            )
            resolved_record = res.get("serverRecord", chosen)

    now = utc_now()
    conn = get_conn()
    conn.execute(
        """
        UPDATE sync_conflicts
        SET status = 'RESOLVED', resolution_strategy = ?, resolved_by = ?, resolved_at = ?
        WHERE id = ?
        """,
        (strat, req.resolvedBy, now, conflict_id),
    )
    conn.execute(
        "UPDATE sync_jobs SET status = 'SYNCED' WHERE conflict_id = ?",
        (conflict_id,),
    )
    conn.commit()
    conn.close()

    _write_audit(
        level="AUDIT",
        actor=req.resolvedBy,
        role=req.role,
        device_id="control-room",
        action="CONFLICT_RESOLVED",
        entity_type=row["entity_type"],
        entity_id=row["entity_id"],
        client_uuid=row["client_uuid"],
        status="RESOLVED",
        details=f"Conflict {conflict_id} resolved using {strat}.",
    )
    await _emit_ws("CONFLICT_RESOLVED", {"conflictId": conflict_id, "entityId": row["entity_id"], "strategy": strat})
    return {
        "conflictId": conflict_id,
        "status": "RESOLVED",
        "strategy": strat,
        "resolvedAt": now,
        "record": resolved_record,
    }


@router.get("/api/field/incidents")
def list_field_incidents() -> dict[str, Any]:
    conn = get_conn()
    rows = conn.execute("SELECT * FROM field_incidents ORDER BY updated_at DESC").fetchall()
    ev_rows = conn.execute("SELECT incident_id, COUNT(*) as cnt FROM incident_evidence GROUP BY incident_id").fetchall()
    conn.close()
    ev_map = {r["incident_id"]: r["cnt"] for r in ev_rows}
    items = [{**_row_to_incident(r), "evidenceCount": ev_map.get(r["id"], 0)} for r in rows]
    return {"items": items, "count": len(items)}


@router.post("/api/field/incidents")
async def create_or_update_field_incident(
    payload: dict[str, Any],
    authorization: str | None = Header(default=None),
    x_device_token: str | None = Header(default=None),
) -> dict[str, Any]:
    auth = _resolve_auth(authorization, x_device_token)
    actor = auth["userName"] if auth else str(payload.get("reporterName") or "Field Crew")
    role = auth["role"] if auth else "Operations Officer"
    device_id = str(payload.get("deviceId") or (auth["deviceId"] if auth else "web-client"))
    client_uuid = str(payload.get("clientUuid") or f"inc-{uuid.uuid4().hex}")
    base_version = int(payload["baseVersion"]) if payload.get("baseVersion") is not None else None
    recorded_at = str(payload.get("updatedAt") or utc_now())
    res = _ingest_incident_entity(client_uuid, payload, device_id, recorded_at, base_version, actor, role)
    await _emit_ws("FIELD_INCIDENT_UPDATE", {"entityId": res["entityId"], "status": res["status"]})
    return res


@router.get("/api/field/incidents/{incident_id}/evidence")
def list_incident_evidence(incident_id: str) -> dict[str, Any]:
    conn = get_conn()
    rows = conn.execute(
        "SELECT * FROM incident_evidence WHERE incident_id = ? ORDER BY captured_at DESC",
        (incident_id,),
    ).fetchall()
    conn.close()
    return {
        "items": [
            {
                "id": r["id"],
                "clientUuid": r["client_uuid"],
                "incidentId": r["incident_id"],
                "filename": r["filename"],
                "mimeType": r["mime_type"],
                "sizeBytes": r["size_bytes"],
                "sha256Hash": r["sha256_hash"],
                "caption": r["caption"],
                "capturedAt": r["captured_at"],
                "gpsLat": r["gps_lat"],
                "gpsLon": r["gps_lon"],
                "deviceId": r["device_id"],
                "uploadedBy": r["uploaded_by"],
                "serverReceivedAt": r["server_received_at"],
                "url": f"/api/field/evidence/{r['id']}",
            }
            for r in rows
        ]
    }


@router.get("/api/field/evidence/{evidence_id}")
def download_evidence(evidence_id: str) -> FileResponse:
    conn = get_conn()
    row = conn.execute("SELECT * FROM incident_evidence WHERE id = ?", (evidence_id,)).fetchone()
    conn.close()
    if not row:
        raise HTTPException(status_code=404, detail="Evidence file not found.")
    path = Path(row["storage_path"])
    if not path.exists():
        raise HTTPException(status_code=404, detail="Evidence file missing on disk.")
    return FileResponse(path, media_type=row["mime_type"], filename=row["filename"])


@router.get("/api/field/units")
def list_field_units() -> dict[str, Any]:
    conn = get_conn()
    rows = conn.execute("SELECT * FROM field_unit_status ORDER BY unit_id").fetchall()
    conn.close()
    return {"items": [_row_to_unit(r) for r in rows], "count": len(rows)}


@router.post("/api/field/units/{unit_id}/status")
async def update_field_unit_status(
    unit_id: str,
    payload: dict[str, Any],
    authorization: str | None = Header(default=None),
    x_device_token: str | None = Header(default=None),
) -> dict[str, Any]:
    auth = _resolve_auth(authorization, x_device_token)
    actor = auth["userName"] if auth else str(payload.get("updatedBy") or "Field Crew")
    role = auth["role"] if auth else "Operations Officer"
    device_id = str(payload.get("deviceId") or (auth["deviceId"] if auth else "web-client"))
    client_uuid = str(payload.get("clientUuid") or f"unit-{uuid.uuid4().hex}")
    base_version = int(payload["baseVersion"]) if payload.get("baseVersion") is not None else None
    recorded_at = str(payload.get("updatedAt") or utc_now())
    res = _ingest_unit_status_entity(
        client_uuid, {**payload, "unitId": unit_id}, device_id, recorded_at, base_version, actor, role
    )
    await _emit_ws("UNIT_STATUS_UPDATE", {"unitId": unit_id, "status": res["status"]})
    return res


@router.get("/api/protocols")
def list_protocols() -> dict[str, Any]:
    conn = get_conn()
    rows = conn.execute("SELECT * FROM emergency_protocols ORDER BY code").fetchall()
    conn.close()
    return {
        "items": [
            {
                "id": r["id"],
                "code": r["code"],
                "title": r["title"],
                "category": r["category"],
                "severity": r["severity"],
                "summary": r["summary"],
                "steps": json.loads(r["steps_json"]),
                "safetyRuleId": r["safety_rule_id"],
                "version": r["version"],
                "updatedAt": r["updated_at"],
            }
            for r in rows
        ]
    }


@router.get("/api/audit/logs")
def get_audit_logs(limit: int = 100, deviceId: str | None = None) -> dict[str, Any]:
    conn = get_conn()
    if deviceId:
        rows = conn.execute(
            "SELECT * FROM sync_audit_logs WHERE device_id = ? ORDER BY timestamp DESC LIMIT ?",
            (deviceId, min(limit, 500)),
        ).fetchall()
    else:
        rows = conn.execute(
            "SELECT * FROM sync_audit_logs ORDER BY timestamp DESC LIMIT ?",
            (min(limit, 500),),
        ).fetchall()
    conn.close()
    return {
        "items": [
            {
                "id": r["id"],
                "level": r["level"],
                "actor": r["actor"],
                "role": r["role"],
                "deviceId": r["device_id"],
                "action": r["action"],
                "entityType": r["entity_type"],
                "entityId": r["entity_id"],
                "clientUuid": r["client_uuid"],
                "status": r["status"],
                "details": r["details"],
                "checksumSha256": r["checksum_sha256"],
                "timestamp": r["timestamp"],
            }
            for r in rows
        ]
    }


@router.get("/api/ai/hybrid-status")
def hybrid_ai_status() -> dict[str, Any]:
    metrics = get_model_metrics()
    return {
        "serverTime": utc_now(),
        "localMlAvailable": True,
        "selectedModel": metrics.get("selectedModel", "logistic_regression_calibrated"),
        "holdoutRocAuc": metrics.get("calibratedTestMetrics", {}).get("rocAuc"),
        "holdoutBrier": metrics.get("calibratedTestMetrics", {}).get("brierScore"),
        "offlineCapabilities": [
            "Calibrated fire-spread transition probability (local logistic_regression_calibrated)",
            "64x64 terrain ignition risk lookup & deterministic simulation",
            "LCES/ICS emergency protocol decision support",
        ],
        "onlineCapabilities": [
            "Full backend scikit-learn ML inference & Blackout Bayesian fusion",
            "SciPy Hungarian + Dijkstra resource optimisation",
            "7-Agent centralized coordination & conflict detection",
            "Adaption Labs cloud dataset adaptation & AutoScientist (when ADAPTION_API_KEY configured)",
        ],
    }


@router.post("/api/ai/assess-incident")
def hybrid_assess_incident(req: HybridAssessRequest) -> dict[str, Any]:
    pred = predict_single_transition(
        fuel_density=req.fuelDensity,
        moisture=req.moisture,
        slope_deg=req.slopeDeg,
        wind_toward_target_ms=req.windTowardTargetMs,
        distance_m=req.distanceM,
    )
    p = pred["ignitionProbability"]
    level = "CRITICAL" if p >= 0.65 else "HIGH" if p >= 0.35 else "MODERATE" if p >= 0.18 else "LOW"
    return {
        **pred,
        "riskLevel": level,
        "mode": "ONLINE_BACKEND_ML",
        "incidentName": req.incidentName,
        "sector": req.sector,
        "assessedAt": utc_now(),
        "limitations": [
            "Advisory decision support only — never autonomously dispatches teams or issues evacuation orders.",
            "Uses single-step neighbor transition classifier trained on benchmark scenarios (100 m cell, 10 min step).",
        ],
        "recommendations": [
            "Verify LCES (Lookout, Comms, Escape Routes, Safety Zones) before ground engagement."
            if level in ("CRITICAL", "HIGH")
            else "Maintain routine perimeter watch and update fuel moisture reading.",
            "Log field photo + wind shift confirmation for control-room synchronization."
            if pred["fallbackUsed"] is False
            else "Backend ML artifact unavailable; heuristic fallback active.",
        ],
    }

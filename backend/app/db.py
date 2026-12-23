"""SQLite persistence layer for FIRELINE local-first command system."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

DB_PATH = Path(__file__).resolve().parent.parent / "fireline.db"


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, timeout=15.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


def init_db() -> None:
    conn = get_conn()
    cur = conn.cursor()

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS incidents (
            id TEXT PRIMARY KEY,
            payload TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS alerts (
            id TEXT PRIMARY KEY,
            incident_id TEXT NOT NULL,
            acknowledged INTEGER DEFAULT 0,
            acknowledged_by TEXT,
            acknowledged_at TEXT,
            payload TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS plan_decisions (
            id TEXT PRIMARY KEY,
            plan_id TEXT NOT NULL,
            incident_id TEXT NOT NULL,
            plan_version INTEGER NOT NULL,
            user_name TEXT NOT NULL,
            user_role TEXT NOT NULL,
            decision TEXT NOT NULL,
            comments TEXT,
            sync_state TEXT NOT NULL,
            timestamp TEXT NOT NULL
        )
        """
    )
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS datasets (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            filename TEXT NOT NULL,
            format TEXT NOT NULL,
            status TEXT NOT NULL,
            record_count INTEGER NOT NULL,
            payload TEXT NOT NULL,
            uploaded_at TEXT NOT NULL
        )
        """
    )
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS events (
            id TEXT PRIMARY KEY,
            level TEXT NOT NULL,
            module TEXT NOT NULL,
            message TEXT NOT NULL,
            sync_state TEXT NOT NULL,
            timestamp TEXT NOT NULL
        )
        """
    )
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS sync_jobs (
            client_uuid TEXT PRIMARY KEY,
            entity_type TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            device_recorded_at TEXT NOT NULL,
            server_received_at TEXT NOT NULL,
            status TEXT NOT NULL
        )
        """
    )

    # Seed default demonstration incidents if empty
    cur.execute("SELECT COUNT(*) as cnt FROM incidents")
    if cur.fetchone()["cnt"] == 0:
        demo_incidents = [
            {
                "id": "INC-2026-041",
                "name": "Doddabetta East Ridge Fire (DEMO)",
                "sector": "Sector B-3 · Nilgiris Demo Grid",
                "locationLabel": "11.4129° N, 76.6904° E (Synthetic)",
                "status": "ACTIVE",
                "riskLevel": "CRITICAL",
                "detectionSource": "Simulated Tower Visual Report",
                "activeAreaHa": 42.0,
                "predictedAreaHa": 118.4,
                "dataStatus": "SIMULATED",
                "isSimulated": True,
            },
            {
                "id": "INC-2026-042",
                "name": "Emerald Scrub Hotspot (DEMO)",
                "sector": "Sector C-1 · Nilgiris Demo Grid",
                "locationLabel": "11.3992° N, 76.7061° E (Synthetic)",
                "status": "CONTAINING",
                "riskLevel": "HIGH",
                "detectionSource": "Cached Demonstration Dataset",
                "activeAreaHa": 16.5,
                "predictedAreaHa": 34.2,
                "dataStatus": "CACHED",
                "isSimulated": True,
            },
            {
                "id": "INC-2026-043",
                "name": "Upper Shola Smolder Watch (DEMO)",
                "sector": "Sector A-2 · Nilgiris Demo Grid",
                "locationLabel": "11.4258° N, 76.6815° E (Synthetic)",
                "status": "MONITORING",
                "riskLevel": "MODERATE",
                "detectionSource": "Simulated Ground Patrol Log",
                "activeAreaHa": 5.0,
                "predictedAreaHa": 12.8,
                "dataStatus": "SIMULATED",
                "isSimulated": True,
            },
        ]
        ts = utc_now()
        for inc in demo_incidents:
            cur.execute(
                "INSERT INTO incidents (id, payload, updated_at) VALUES (?, ?, ?)",
                (inc["id"], json.dumps(inc), ts),
            )

        cur.execute(
            "INSERT INTO events (id, level, module, message, sync_state, timestamp) VALUES (?, ?, ?, ?, ?, ?)",
            (
                "evt-boot-1",
                "INFO",
                "SYSTEM",
                "FIRELINE FastAPI local backend initialised with SQLite store (SIMULATED demo seed).",
                "SERVER_ACK",
                ts,
            ),
        )

    conn.commit()
    conn.close()


def list_incidents() -> list[dict[str, Any]]:
    conn = get_conn()
    rows = conn.execute("SELECT payload, updated_at FROM incidents ORDER BY id").fetchall()
    conn.close()
    return [{**json.loads(r["payload"]), "updatedAt": r["updated_at"]} for r in rows]


def log_event(event_id: str, level: str, module: str, message: str, sync_state: str = "SERVER_ACK") -> dict[str, Any]:
    ts = utc_now()
    conn = get_conn()
    conn.execute(
        "INSERT OR REPLACE INTO events (id, level, module, message, sync_state, timestamp) VALUES (?, ?, ?, ?, ?, ?)",
        (event_id, level, module, message, sync_state, ts),
    )
    conn.commit()
    conn.close()
    return {
        "id": event_id,
        "level": level,
        "module": module,
        "message": message,
        "syncState": sync_state,
        "timestamp": ts,
    }


def list_events(limit: int = 50) -> list[dict[str, Any]]:
    conn = get_conn()
    rows = conn.execute(
        "SELECT id, level, module, message, sync_state, timestamp FROM events ORDER BY timestamp DESC LIMIT ?",
        (limit,),
    ).fetchall()
    conn.close()
    return [
        {
            "id": r["id"],
            "level": r["level"],
            "module": r["module"],
            "message": r["message"],
            "syncState": r["sync_state"],
            "timestamp": r["timestamp"],
        }
        for r in rows
    ]


def record_plan_decision(decision: dict[str, Any]) -> dict[str, Any]:
    conn = get_conn()
    conn.execute(
        """
        INSERT INTO plan_decisions
        (id, plan_id, incident_id, plan_version, user_name, user_role, decision, comments, sync_state, timestamp)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            decision["id"],
            decision["planId"],
            decision["incidentId"],
            decision["planVersion"],
            decision["user"],
            decision["role"],
            decision["decision"],
            decision.get("comments", ""),
            "SERVER_ACK",
            decision["timestamp"],
        ),
    )
    conn.commit()
    conn.close()
    log_event(
        f"evt-dec-{decision['id']}",
        "AUDIT",
        "APPROVAL_CENTRE",
        f"{decision['user']} ({decision['role']}) marked plan {decision['planId']} v{decision['planVersion']} as {decision['decision']}.",
        "SERVER_ACK",
    )
    return {**decision, "syncState": "SERVER_ACK"}


def list_plan_decisions(incident_id: str | None = None) -> list[dict[str, Any]]:
    conn = get_conn()
    if incident_id:
        rows = conn.execute(
            "SELECT * FROM plan_decisions WHERE incident_id = ? ORDER BY timestamp DESC",
            (incident_id,),
        ).fetchall()
    else:
        rows = conn.execute("SELECT * FROM plan_decisions ORDER BY timestamp DESC").fetchall()
    conn.close()
    return [
        {
            "id": r["id"],
            "planId": r["plan_id"],
            "incidentId": r["incident_id"],
            "planVersion": r["plan_version"],
            "user": r["user_name"],
            "role": r["user_role"],
            "decision": r["decision"],
            "comments": r["comments"],
            "syncState": r["sync_state"],
            "timestamp": r["timestamp"],
        }
        for r in rows
    ]


def save_dataset(record: dict[str, Any]) -> dict[str, Any]:
    conn = get_conn()
    conn.execute(
        """
        INSERT OR REPLACE INTO datasets
        (id, name, filename, format, status, record_count, payload, uploaded_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            record["id"],
            record["name"],
            record["filename"],
            record["format"],
            record["status"],
            record["recordCount"],
            json.dumps(record),
            record["uploadedAt"],
        ),
    )
    conn.commit()
    conn.close()
    return record


def list_datasets() -> list[dict[str, Any]]:
    conn = get_conn()
    rows = conn.execute("SELECT payload FROM datasets ORDER BY uploaded_at DESC").fetchall()
    conn.close()
    return [json.loads(r["payload"]) for r in rows]


def upsert_alert_ack(alert_id: str, incident_id: str, user_name: str, ack_time: str) -> None:
    conn = get_conn()
    conn.execute(
        """
        INSERT INTO alerts (id, incident_id, acknowledged, acknowledged_by, acknowledged_at, payload, updated_at)
        VALUES (?, ?, 1, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            acknowledged = 1,
            acknowledged_by = excluded.acknowledged_by,
            acknowledged_at = excluded.acknowledged_at,
            updated_at = excluded.updated_at
        """,
        (alert_id, incident_id, user_name, ack_time, json.dumps({"id": alert_id}), ack_time),
    )
    conn.commit()
    conn.close()


def ingest_idempotent_sync_item(
    client_uuid: str,
    entity_type: str,
    payload: dict[str, Any],
    device_recorded_at: str,
) -> dict[str, Any]:
    """Store an offline field/control-room sync record idempotently by client UUID."""
    conn = get_conn()
    existing = conn.execute("SELECT * FROM sync_jobs WHERE client_uuid = ?", (client_uuid,)).fetchone()
    if existing:
        conn.close()
        return {
            "clientUuid": existing["client_uuid"],
            "entityType": existing["entity_type"],
            "status": "ALREADY_ACKNOWLEDGED",
            "duplicate": True,
            "deviceRecordedAt": existing["device_recorded_at"],
            "serverReceivedAt": existing["server_received_at"],
        }
    now = utc_now()
    conn.execute(
        """
        INSERT INTO sync_jobs (client_uuid, entity_type, payload_json, device_recorded_at, server_received_at, status)
        VALUES (?, ?, ?, ?, ?, 'SERVER_ACK')
        """,
        (client_uuid, entity_type, json.dumps(payload), device_recorded_at, now),
    )
    conn.commit()
    conn.close()
    return {
        "clientUuid": client_uuid,
        "entityType": entity_type,
        "status": "SERVER_ACK",
        "duplicate": False,
        "deviceRecordedAt": device_recorded_at,
        "serverReceivedAt": now,
    }


def list_sync_jobs(limit: int = 50) -> list[dict[str, Any]]:
    conn = get_conn()
    rows = conn.execute("SELECT * FROM sync_jobs ORDER BY server_received_at DESC LIMIT ?", (limit,)).fetchall()
    conn.close()
    return [
        {
            "clientUuid": r["client_uuid"],
            "entityType": r["entity_type"],
            "payload": json.loads(r["payload_json"]),
            "deviceRecordedAt": r["device_recorded_at"],
            "serverReceivedAt": r["server_received_at"],
            "status": r["status"],
        }
        for r in rows
    ]

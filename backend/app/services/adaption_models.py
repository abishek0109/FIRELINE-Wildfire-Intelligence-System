"""Central Model Registry for both LOCAL and ADAPTION models.

Governance rule:
- Newly trained models are registered as CANDIDATE / PENDING_APPROVAL.
- They NEVER automatically replace an active production model.
- Explicit validation & human approval are required to promote a model.
"""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from typing import Any

from ..db import get_conn, init_db, log_event


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def ensure_registry_schema() -> None:
    init_db()
    conn = get_conn()
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS model_registry (
            id TEXT PRIMARY KEY,
            model_name TEXT NOT NULL,
            model_type TEXT NOT NULL,
            source TEXT NOT NULL,
            version TEXT NOT NULL,
            training_dataset TEXT NOT NULL,
            experiment_id TEXT,
            metrics_json TEXT NOT NULL,
            artifact_path TEXT,
            inference_endpoint TEXT,
            training_date TEXT NOT NULL,
            deployment_status TEXT NOT NULL,
            compatibility_status TEXT NOT NULL,
            approval_status TEXT NOT NULL,
            approved_by TEXT,
            approved_at TEXT,
            compatible_tasks_json TEXT NOT NULL,
            notes TEXT
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS adaption_jobs (
            id TEXT PRIMARY KEY,
            job_type TEXT NOT NULL,
            status TEXT NOT NULL,
            dataset_id TEXT,
            experiment_id TEXT,
            payload_json TEXT NOT NULL,
            error_message TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )
    conn.commit()
    conn.close()


def register_model(
    *,
    model_name: str,
    model_type: str,
    source: str,
    version: str,
    training_dataset: str,
    experiment_id: str | None = None,
    metrics: dict[str, Any] | None = None,
    artifact_path: str | None = None,
    inference_endpoint: str | None = None,
    compatible_tasks: list[str] | None = None,
    notes: str = "",
    deployment_status: str = "CANDIDATE",
    approval_status: str = "PENDING_APPROVAL",
    compatibility_status: str = "COMPATIBLE",
    model_id: str | None = None,
) -> dict[str, Any]:
    ensure_registry_schema()
    mid = model_id or f"mdl-{source.lower()}-{uuid.uuid4().hex[:8]}"
    now = _utc_now()
    conn = get_conn()
    conn.execute(
        """
        INSERT OR REPLACE INTO model_registry (
            id, model_name, model_type, source, version, training_dataset, experiment_id,
            metrics_json, artifact_path, inference_endpoint, training_date,
            deployment_status, compatibility_status, approval_status,
            compatible_tasks_json, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            mid,
            model_name,
            model_type,
            source,
            version,
            training_dataset,
            experiment_id,
            json.dumps(metrics or {}),
            artifact_path,
            inference_endpoint,
            now,
            deployment_status,
            compatibility_status,
            approval_status,
            json.dumps(compatible_tasks or []),
            notes,
        ),
    )
    conn.commit()
    conn.close()
    return get_model(mid)  # type: ignore[return-value]


def _row_to_model(row: Any) -> dict[str, Any]:
    return {
        "id": row["id"],
        "modelName": row["model_name"],
        "modelType": row["model_type"],
        "source": row["source"],
        "version": row["version"],
        "trainingDataset": row["training_dataset"],
        "experimentId": row["experiment_id"],
        "metrics": json.loads(row["metrics_json"]),
        "artifactPath": row["artifact_path"],
        "inferenceEndpoint": row["inference_endpoint"],
        "trainingDate": row["training_date"],
        "deploymentStatus": row["deployment_status"],
        "compatibilityStatus": row["compatibility_status"],
        "approvalStatus": row["approval_status"],
        "approvedBy": row["approved_by"],
        "approvedAt": row["approved_at"],
        "compatibleTasks": json.loads(row["compatible_tasks_json"]),
        "notes": row["notes"] or "",
    }


def list_models() -> list[dict[str, Any]]:
    ensure_registry_schema()
    conn = get_conn()
    rows = conn.execute("SELECT * FROM model_registry ORDER BY training_date DESC").fetchall()
    conn.close()
    return [_row_to_model(r) for r in rows]


def get_model(model_id: str) -> dict[str, Any] | None:
    ensure_registry_schema()
    conn = get_conn()
    row = conn.execute("SELECT * FROM model_registry WHERE id = ?", (model_id,)).fetchone()
    conn.close()
    return _row_to_model(row) if row else None


def approve_model(
    model_id: str,
    *,
    approved_by: str,
    role: str,
    comments: str = "",
    promote_to_active: bool = False,
) -> dict[str, Any] | None:
    ensure_registry_schema()
    target = get_model(model_id)
    if not target:
        return None
    now = _utc_now()
    conn = get_conn()
    if promote_to_active:
        # Demote prior active model of same model_type (do NOT delete history)
        conn.execute(
            "UPDATE model_registry SET deployment_status = 'ARCHIVED' WHERE model_type = ? AND deployment_status = 'ACTIVE_PRODUCTION'",
            (target["modelType"],),
        )
    new_deploy = "ACTIVE_PRODUCTION" if promote_to_active else "APPROVED_STANDBY"
    conn.execute(
        """
        UPDATE model_registry
        SET approval_status = 'APPROVED',
            deployment_status = ?,
            approved_by = ?,
            approved_at = ?,
            notes = CASE WHEN ? != '' THEN ? ELSE notes END
        WHERE id = ?
        """,
        (new_deploy, f"{approved_by} ({role})", now, comments, comments, model_id),
    )
    conn.commit()
    conn.close()
    log_event(
        f"evt-mdl-{uuid.uuid4().hex[:8]}",
        "AUDIT",
        "MODEL_REGISTRY",
        f"Model {model_id} ({target['modelName']} {target['version']}) approved by {approved_by} ({role}); status={new_deploy}.",
        "SERVER_ACK",
    )
    return get_model(model_id)


def record_adaption_job(
    job_type: str,
    status: str,
    payload: dict[str, Any],
    *,
    dataset_id: str | None = None,
    experiment_id: str | None = None,
    error_message: str | None = None,
) -> dict[str, Any]:
    ensure_registry_schema()
    jid = f"ajob-{uuid.uuid4().hex[:8]}"
    now = _utc_now()
    conn = get_conn()
    conn.execute(
        """
        INSERT INTO adaption_jobs (id, job_type, status, dataset_id, experiment_id, payload_json, error_message, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (jid, job_type, status, dataset_id, experiment_id, json.dumps(payload), error_message, now, now),
    )
    conn.commit()
    conn.close()
    return {
        "id": jid,
        "jobType": job_type,
        "status": status,
        "datasetId": dataset_id,
        "experimentId": experiment_id,
        "payload": payload,
        "errorMessage": error_message,
        "createdAt": now,
        "updatedAt": now,
    }


def list_adaption_jobs(limit: int = 50) -> list[dict[str, Any]]:
    ensure_registry_schema()
    conn = get_conn()
    rows = conn.execute("SELECT * FROM adaption_jobs ORDER BY created_at DESC LIMIT ?", (limit,)).fetchall()
    conn.close()
    return [
        {
            "id": r["id"],
            "jobType": r["job_type"],
            "status": r["status"],
            "datasetId": r["dataset_id"],
            "experimentId": r["experiment_id"],
            "payload": json.loads(r["payload_json"]),
            "errorMessage": r["error_message"],
            "createdAt": r["created_at"],
            "updatedAt": r["updated_at"],
        }
        for r in rows
    ]


def count_queued_adaption_jobs() -> int:
    ensure_registry_schema()
    conn = get_conn()
    row = conn.execute("SELECT COUNT(*) as cnt FROM adaption_jobs WHERE status IN ('QUEUED_OFFLINE', 'PENDING_CONFIG')").fetchone()
    conn.close()
    return int(row["cnt"])

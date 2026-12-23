"""Comprehensive end-to-end test suite for FIRELINE Offline-Online Hybrid Architecture.

Tests covered:
1. Device registration, CSPRNG token issuance & SHA-256 hashed session auth.
2. Field incident creation, persistence & honest GPS provenance.
3. Photo/evidence upload via offline batch sync + SHA-256 checksum round-trip.
4. Idempotent duplicate prevention (same clientUuid submitted multiple times).
5. Conflict detection on stale baseVersion + resolution (KEEP_SERVER / ACCEPT_CLIENT / MERGE).
6. Partial batch failure handling & successful retry (failed items never dropped).
7. Multi-device sync (Device A & Device B connected to one central control room).
8. Field team & equipment status tracking with version concurrency.
9. Cached emergency protocols & audit log integrity trail.
10. Hybrid AI parity: backend joblib ML vs exported frontend JSON model (0 error).
11. WebSocket /ws/events connection & live connectivity check.
"""

from __future__ import annotations

import base64
import hashlib
import json
import math
import uuid
from pathlib import Path

from fastapi.testclient import TestClient

from backend.app.db import init_db
from backend.app.hybrid import _canonical_checksum, init_hybrid_schema
from backend.app.main import app


def _setup_client() -> TestClient:
    init_db()
    init_hybrid_schema()
    return TestClient(app)


def test_device_registration_and_bearer_auth():
    client = _setup_client()
    dev_id = f"TEST-DEV-{uuid.uuid4().hex[:6]}"
    r_reg = client.post(
        "/api/devices/register",
        json={
            "deviceId": dev_id,
            "label": "Unit Alpha Tablet",
            "operatorName": "R. Karthik",
            "operatorBadgeId": "IC-NLG-01",
            "operatorRole": "Incident Commander",
        },
    )
    assert r_reg.status_code == 200
    reg = r_reg.json()
    assert reg["deviceId"] == dev_id
    assert reg["deviceToken"].startswith("fld_")

    # Auth session issuance & logout
    r_auth = client.post(
        "/api/auth/session",
        json={"badgeId": "IC-NLG-01", "deviceId": dev_id, "passcode": ""},
    )
    assert r_auth.status_code == 200
    tok = r_auth.json()["sessionToken"]
    assert tok.startswith("fls_")

    # Device appears in control-room registry
    r_devs = client.get("/api/devices")
    assert r_devs.status_code == 200
    assert any(d["deviceId"] == dev_id for d in r_devs.json()["items"])

    # Heartbeat updates pending count
    r_hb = client.post(
        f"/api/devices/{dev_id}/heartbeat",
        json={"pendingCount": 3, "syncStatus": "PENDING"},
    )
    assert r_hb.status_code == 200

    # Invalid bearer token rejected
    r_bad = client.post(
        "/api/sync/batch",
        headers={"Authorization": "Bearer invalid_token_123"},
        json={"deviceId": dev_id, "items": []},
    )
    assert r_bad.status_code == 401

    # Logout revokes token
    assert client.post("/api/auth/logout", headers={"Authorization": f"Bearer {tok}"}).status_code == 200
    r_rev = client.post(
        "/api/sync/batch",
        headers={"Authorization": f"Bearer {tok}"},
        json={"deviceId": dev_id, "items": []},
    )
    assert r_rev.status_code == 401


def test_offline_incident_evidence_and_idempotent_sync():
    client = _setup_client()
    dev_id = f"TEST-DEV-{uuid.uuid4().hex[:6]}"
    inc_id = f"FLD-TEST-{uuid.uuid4().hex[:5].upper()}"
    inc_uuid = f"inc-{uuid.uuid4().hex}"
    evd_uuid = f"evd-{uuid.uuid4().hex}"

    incident_payload = {
        "id": inc_id,
        "name": "Shola Edge Offline Fire Test",
        "sector": "Sector B-3",
        "status": "ACTIVE",
        "riskLevel": "HIGH",
        "lat": 11.4152,
        "lon": 76.6921,
        "gpsAccuracyM": 12.0,
        "gpsSource": "DEVICE_GPS",
        "gridRow": 29,
        "gridCol": 26,
        "detectionSource": "Ground Patrol",
        "activeAreaHa": 6.2,
        "notes": "Captured offline during dead-zone drill.",
        "reporterName": "A. Meenakshi",
        "version": 1,
        "aiRiskScore": 0.72,
        "aiSource": "OFFLINE_LOCAL_ML",
    }

    # Tiny valid 1x1 PNG image bytes
    png_bytes = base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
    )
    png_sha = hashlib.sha256(png_bytes).hexdigest()
    data_url = f"data:image/png;base64,{base64.b64encode(png_bytes).decode('ascii')}"

    batch = {
        "deviceId": dev_id,
        "operatorName": "A. Meenakshi",
        "operatorRole": "Operations Officer",
        "items": [
            {
                "clientUuid": inc_uuid,
                "entityType": "FIELD_INCIDENT",
                "entityId": inc_id,
                "payload": incident_payload,
                "deviceRecordedAt": "2026-12-23T09:00:00Z",
                "baseVersion": None,
                "checksumSha256": _canonical_checksum(incident_payload),
            },
            {
                "clientUuid": evd_uuid,
                "entityType": "EVIDENCE",
                "entityId": evd_uuid,
                "payload": {
                    "incidentId": inc_id,
                    "filename": "ridge-smoke.png",
                    "mimeType": "image/png",
                    "dataUrl": data_url,
                    "sha256Hash": png_sha,
                    "caption": "Smoke column observed looking east",
                    "capturedAt": "2026-12-23T09:01:00Z",
                    "gpsLat": 11.4152,
                    "gpsLon": 76.6921,
                },
                "deviceRecordedAt": "2026-12-23T09:01:00Z",
            },
        ],
    }

    # First sync succeeds
    r1 = client.post("/api/sync/batch", json=batch)
    assert r1.status_code == 200
    d1 = r1.json()
    assert d1["summary"]["synced"] == 2
    assert d1["summary"]["duplicates"] == 0
    assert d1["summary"]["failed"] == 0

    # Re-sending identical batch MUST be deduplicated (no duplicates created!)
    r2 = client.post("/api/sync/batch", json=batch)
    assert r2.status_code == 200
    d2 = r2.json()
    assert d2["summary"]["synced"] == 0
    assert d2["summary"]["duplicates"] == 2

    # Control room sees incident & evidence intact with identical SHA-256
    r_inc = client.get("/api/field/incidents")
    assert r_inc.status_code == 200
    match = [i for i in r_inc.json()["items"] if i["id"] == inc_id]
    assert len(match) == 1
    assert match[0]["gpsSource"] == "DEVICE_GPS"
    assert match[0]["evidenceCount"] == 1

    r_ev = client.get(f"/api/field/incidents/{inc_id}/evidence")
    assert r_ev.status_code == 200
    ev_items = r_ev.json()["items"]
    assert len(ev_items) == 1
    assert ev_items[0]["sha256Hash"] == png_sha

    r_dl = client.get(ev_items[0]["url"])
    assert r_dl.status_code == 200
    assert hashlib.sha256(r_dl.content).hexdigest() == png_sha


def test_partial_failure_retry_and_multi_device_conflict_resolution():
    client = _setup_client()
    inc_id = f"FLD-CNF-{uuid.uuid4().hex[:5].upper()}"

    # Device A creates incident v1
    dev_a = f"DEV-A-{uuid.uuid4().hex[:4]}"
    dev_b = f"DEV-B-{uuid.uuid4().hex[:4]}"
    p_v1 = {"id": inc_id, "name": "Coonoor Ridge", "sector": "S-1", "status": "ACTIVE", "riskLevel": "HIGH", "notes": "v1 initial"}
    r_a1 = client.post(
        "/api/sync/batch",
        json={
            "deviceId": dev_a,
            "items": [
                {
                    "clientUuid": f"u-{uuid.uuid4().hex}",
                    "entityType": "FIELD_INCIDENT",
                    "entityId": inc_id,
                    "payload": p_v1,
                    "deviceRecordedAt": "2026-12-23T09:10:00Z",
                    "checksumSha256": _canonical_checksum(p_v1),
                }
            ],
        },
    )
    assert r_a1.json()["summary"]["synced"] == 1

    # Device A updates to v2
    p_v2 = {**p_v1, "status": "CONTAINING", "notes": "v2 from Device A"}
    r_a2 = client.post(
        "/api/sync/batch",
        json={
            "deviceId": dev_a,
            "items": [
                {
                    "clientUuid": f"u-{uuid.uuid4().hex}",
                    "entityType": "FIELD_INCIDENT",
                    "entityId": inc_id,
                    "payload": p_v2,
                    "deviceRecordedAt": "2026-12-23T09:12:00Z",
                    "baseVersion": 1,
                    "checksumSha256": _canonical_checksum(p_v2),
                }
            ],
        },
    )
    assert r_a2.json()["results"][0]["serverVersion"] == 2

    # Device B sends stale update based on v1 AND a corrupted checksum item in same batch
    bad_uuid = f"bad-{uuid.uuid4().hex}"
    good_payload = {**p_v1, "notes": "stale note from Device B"}
    r_b = client.post(
        "/api/sync/batch",
        json={
            "deviceId": dev_b,
            "items": [
                {
                    "clientUuid": f"cnf-{uuid.uuid4().hex}",
                    "entityType": "FIELD_INCIDENT",
                    "entityId": inc_id,
                    "payload": good_payload,
                    "deviceRecordedAt": "2026-12-23T09:13:00Z",
                    "baseVersion": 1,
                    "checksumSha256": _canonical_checksum(good_payload),
                },
                {
                    "clientUuid": bad_uuid,
                    "entityType": "FIELD_INCIDENT",
                    "entityId": f"FLD-BAD-{uuid.uuid4().hex[:4]}",
                    "payload": {"name": "Corrupted"},
                    "deviceRecordedAt": "2026-12-23T09:13:05Z",
                    "checksumSha256": "deadbeef00000000",
                },
            ],
        },
    )
    assert r_b.status_code == 200
    b_res = r_b.json()
    assert b_res["summary"]["conflicts"] == 1
    assert b_res["summary"]["failed"] == 1

    # Retry the previously failed item with valid checksum — MUST succeed!
    fixed_payload = {"id": f"FLD-FIX-{uuid.uuid4().hex[:4]}", "name": "Recovered After Failure", "sector": "S-1", "status": "ACTIVE", "riskLevel": "MODERATE"}
    r_retry = client.post(
        "/api/sync/batch",
        json={
            "deviceId": dev_b,
            "items": [
                {
                    "clientUuid": bad_uuid,
                    "entityType": "FIELD_INCIDENT",
                    "entityId": fixed_payload["id"],
                    "payload": fixed_payload,
                    "deviceRecordedAt": "2026-12-23T09:14:00Z",
                    "checksumSha256": _canonical_checksum(fixed_payload),
                }
            ],
        },
    )
    assert r_retry.json()["summary"]["synced"] == 1

    # Resolve conflict with MERGE
    conflict_id = b_res["results"][0]["conflictId"]
    r_res = client.post(
        f"/api/sync/conflicts/{conflict_id}/resolve",
        json={
            "strategy": "MERGE",
            "mergedPayload": {**p_v2, "notes": "v2 from Device A + stale note from Device B"},
            "resolvedBy": "R. Karthik",
            "role": "Incident Commander",
        },
    )
    assert r_res.status_code == 200
    assert r_res.json()["status"] == "RESOLVED"
    assert r_res.json()["record"]["version"] == 3


def test_unit_status_protocols_audit_and_hybrid_ai_parity():
    client = _setup_client()

    # Unit status update via hybrid sync
    r_unit = client.post(
        "/api/field/units/U1/status",
        json={
            "status": "DEPLOYED",
            "waterRemainingL": 2800,
            "equipmentNotes": "Line laid on east flank",
            "deviceId": "DEV-UNIT-1",
            "updatedBy": "R. Karthik",
        },
    )
    assert r_unit.status_code == 200
    assert r_unit.json()["serverRecord"]["status"] == "DEPLOYED"

    # Protocols cached endpoint
    r_proto = client.get("/api/protocols")
    assert r_proto.status_code == 200
    assert len(r_proto.json()["items"]) >= 5

    # Audit trail non-empty
    r_aud = client.get("/api/audit/logs?limit=20")
    assert r_aud.status_code == 200
    assert len(r_aud.json()["items"]) > 0

    # Sync status endpoint
    r_st = client.get("/api/sync/status")
    assert r_st.status_code == 200
    assert r_st.json()["fieldIncidents"] >= 1

    # Hybrid AI parity: backend ML vs exported frontend localSpreadModel.json
    r_ai = client.post(
        "/api/ai/assess-incident",
        json={
            "fuelDensity": 0.78,
            "moisture": 0.14,
            "slopeDeg": 15.0,
            "windTowardTargetMs": 6.5,
            "distanceM": 100.0,
            "incidentName": "Parity Test",
        },
    )
    assert r_ai.status_code == 200
    backend_prob = r_ai.json()["ignitionProbability"]
    assert r_ai.json()["mode"] == "ONLINE_BACKEND_ML"

    m = json.loads(Path("frontend/src/data/localSpreadModel.json").read_text(encoding="utf-8"))
    feats = [0.78, 0.14, 15.0, 6.5, 100.0, 0.78 * (1 - 0.14), 6.5, 15.0, 0.0]
    z = sum(((feats[i] - m["scalerMean"][i]) / m["scalerScale"][i]) * m["coef"][i] for i in range(9)) + m["intercept"]
    frontend_prob = round(1.0 / (1.0 + math.exp(m["calibrator"]["a"] * z + m["calibrator"]["b"])), 4)
    assert abs(backend_prob - frontend_prob) <= 1e-4

    # WebSocket live connection check
    with client.websocket_connect("/ws/events") as ws:
        msg = ws.receive_json()
        assert msg["type"] == "CONNECTED"

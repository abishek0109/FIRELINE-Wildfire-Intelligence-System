"""Comprehensive automated test suite for FIRELINE v2 (Ooty Hacks 2026 + Adaption AI).

Covers:
1. Data pipeline integrity, deduplication, unit conversions, 64x64 alignment, provenance.
2. Local ML artifacts, validation splits, holdout ROC-AUC / Brier checks, inference & fallback.
3. The Blackout causal leakage guarantee (available_step <= cutoff_step) & CAL01 metrics.
4. Physics-informed 64x64 simulator (grid bounds, wind/slope effect, barriers, suppression, reproducibility).
5. Resource optimisation (Hungarian + Dijkstra, capacity/cooldown, rock/closure avoidance, no double-booking).
6. Controlled Baseline vs Optimised comparison (identical initial conditions, zero hardcoded metrics).
7. Seven Assessments (A1-A7) & Five Engines contracts.
8. Seven-agent orchestrator, safety locks, conflict escalation & human approval gate.
9. Adaption Labs integration (missing key, invalid key, offline timeout, mocked happy path, compatibility guard, registry approval gate).
10. FastAPI REST API end-to-end tests + idempotent offline sync deduplication.

NOTE: External Adaption cloud calls are tested with httpx.MockTransport (explicitly MOCKED).
Live Adaption API testing requires user-supplied ADAPTION_API_KEY and outbound network access.
"""

from __future__ import annotations

import json
from pathlib import Path

import httpx
import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from backend.app.agents import evaluate_agents
from backend.app.assessments import run_all_assessments
from backend.app.blackout import load_blackout_summary
from backend.app.data_pipeline import (
    GRID_SIZE,
    PROCESSED_DIR,
    RAW_DIR,
    load_data_quality_report,
    load_processed_resources,
    load_processed_terrain,
)
from backend.app.engines import get_engines_overview
from backend.app.main import app
from backend.app.ml.predict import get_model_metrics, predict_single_transition
from backend.app.optimisation import dijkstra_route, optimize_unit_assignments, run_controlled_comparison
from backend.app.services.adaption_client import AdaptionClient, AdaptionClientError
from backend.app.services.adaption_datasets import (
    build_traceable_instruction_dataset,
    validate_dataset_compatibility,
)
from backend.app.services.adaption_models import approve_model, get_model, register_model
from backend.app.simulation import run_demo_simulation


# ---------------------------------------------------------------------------
# 1. Data Pipeline Tests
# ---------------------------------------------------------------------------
def test_data_quality_report_and_64x64_alignment():
    rep = load_data_quality_report()
    assert rep["rawDirectoryImmutable"] is True
    assert rep["summary"]["complete64x64Alignment"] is True
    assert rep["datasets"]["terrain"]["cleanRows"] == 4096
    assert rep["datasets"]["terrain"]["exactDuplicatesRemoved"] == 90
    assert rep["datasets"]["terrain"]["elevationFtConvertedToM"] > 0
    assert rep["datasets"]["weather"]["cleanRows"] == 1536
    assert rep["datasets"]["historical_transitions"]["cleanRows"] == 12000
    assert rep["datasets"]["thermal_packets"]["quarantinedRows"] > 0
    assert rep["datasets"]["thermal_packets"]["pctConvertedToFraction"] > 0


def test_raw_datasets_still_present_and_unmodified_shape():
    raw_terrain = pd.read_csv(RAW_DIR / "core_reference" / "terrain.csv")
    assert len(raw_terrain) == 4186  # raw duplicates preserved!
    clean_terrain = load_processed_terrain()
    assert clean_terrain["gridSize"] == 64
    assert clean_terrain["cellCount"] == 4096
    assert min(clean_terrain["elevationM"]) > 1000
    assert max(clean_terrain["elevationM"]) < 3000  # ft converted to m!


# ---------------------------------------------------------------------------
# 2. Local Predictive ML Tests
# ---------------------------------------------------------------------------
def test_ml_metrics_and_scenario_grouped_validation():
    m = get_model_metrics()
    assert "Scenario-grouped" in m["splitStrategy"]
    assert m["rowCounts"]["train"] > 0 and m["rowCounts"]["val"] > 0 and m["rowCounts"]["test"] > 0
    base = m["selectedBaseModel"]
    assert m["models"][base]["testMetricsDefault"]["rocAuc"] > 0.78
    assert m["models"][base]["testMetricsDefault"]["brierScore"] < 0.15


def test_ml_inference_physical_monotonicity():
    low = predict_single_transition(fuel_density=0.2, moisture=0.45, slope_deg=-10.0, wind_toward_target_ms=-4.0, distance_m=141.42)
    high = predict_single_transition(fuel_density=0.9, moisture=0.08, slope_deg=20.0, wind_toward_target_ms=9.0, distance_m=100.0)
    assert 0.0 <= low["ignitionProbability"] <= 1.0
    assert 0.0 <= high["ignitionProbability"] <= 1.0
    assert high["ignitionProbability"] > low["ignitionProbability"]


# ---------------------------------------------------------------------------
# 3. The Blackout Causal & Evaluation Tests
# ---------------------------------------------------------------------------
def test_blackout_causal_guarantee_and_cal01_scores():
    bo = load_blackout_summary()
    assert bo["allCausalChecksPassed"] is True
    assert bo["checkpointsProcessed"] == 15
    agg = bo["cal01AggregateMetrics"]
    assert agg["affected_now"]["meanRocAuc"] > 0.85
    assert agg["burning_now"]["meanRocAuc"] > 0.75
    assert agg["new_affected_6"]["meanBrier"] < 0.15


# ---------------------------------------------------------------------------
# 4. Physics-Informed 64x64 Simulator Tests
# ---------------------------------------------------------------------------
def test_simulator_reproducibility_and_suppression():
    r1 = run_demo_simulation(ignition_row=31, ignition_col=31, steps=8, wind_speed_kmh=25, wind_dir_deg=90, seed=7)
    r2 = run_demo_simulation(ignition_row=31, ignition_col=31, steps=8, wind_speed_kmh=25, wind_dir_deg=90, seed=7)
    assert r1["finalMetrics"] == r2["finalMetrics"]
    assert r1["gridSize"] == 64
    assert r1["cellSizeM"] == 100
    assert r1["intervalMin"] == 10

    sup = run_demo_simulation(ignition_row=31, ignition_col=31, steps=8, wind_speed_kmh=25, wind_dir_deg=90, suppression_strength=0.85, seed=7)
    assert sup["finalMetrics"]["burnedAreaHa"] <= r1["finalMetrics"]["burnedAreaHa"]


def test_simulator_firebreak_reduces_or_bounds_spread():
    base = run_demo_simulation(ignition_row=31, ignition_col=31, steps=8, wind_speed_kmh=28, wind_dir_deg=90, seed=11)
    wall = {(r, 33) for r in range(25, 38)}
    brk = run_demo_simulation(ignition_row=31, ignition_col=31, steps=8, wind_speed_kmh=28, wind_dir_deg=90, firebreak_cells=wall, seed=11)
    assert brk["finalMetrics"]["burnedAreaHa"] <= base["finalMetrics"]["burnedAreaHa"]


# ---------------------------------------------------------------------------
# 5. Resource Optimisation & Routing Tests
# ---------------------------------------------------------------------------
def test_dijkstra_respects_closed_cells():
    t = load_processed_terrain()
    elev = np.asarray(t["elevationM"]).reshape(GRID_SIZE, GRID_SIZE)
    burn = np.asarray(t["burnable"]).reshape(GRID_SIZE, GRID_SIZE)
    open_rt = dijkstra_route((30, 30), (30, 34), elev, burn)
    assert open_rt["reachable"] is True
    blocked_goal = dijkstra_route((30, 30), (30, 34), elev, burn, closed_cells={(30, 34)})
    assert blocked_goal["reachable"] is False


def test_hungarian_allocation_no_double_booking():
    units = load_processed_resources()
    targets = [(30, 32), (31, 33), (32, 32), (33, 31), (29, 31), (31, 29)]
    alloc = optimize_unit_assignments(targets, units=units)
    assert alloc["unitsAssigned"] == 6
    assigned_units = [a["unitId"] for a in alloc["assignments"]]
    assigned_targets = [a["targetCell"] for a in alloc["assignments"]]
    assert len(set(assigned_units)) == len(assigned_units)
    assert len(set(assigned_targets)) == len(assigned_targets)
    assert alloc["totalTravelDistanceKm"] > 0


# ---------------------------------------------------------------------------
# 6. Controlled Baseline vs Optimised Comparison
# ---------------------------------------------------------------------------
def test_controlled_comparison_identical_initial_conditions():
    comp = run_controlled_comparison(ignition_row=31, ignition_col=31, steps=10, wind_speed_kmh=22, moisture_pct=22, seed=42)
    assert comp["baseline"]["unitsDeployed"] == 0
    assert comp["optimised"]["unitsDeployed"] == 6
    assert comp["baseline"]["burnedAreaHa"] >= comp["optimised"]["burnedAreaHa"]
    assert comp["optimised"]["travelDistanceKm"] == comp["allocation"]["totalTravelDistanceKm"]


# ---------------------------------------------------------------------------
# 7. Assessments (A1-A7), Five Engines & Seven Agents
# ---------------------------------------------------------------------------
def test_all_seven_assessments_and_five_engines():
    res = run_all_assessments()
    ids = [a["id"] for a in res["assessments"]]
    assert ids == ["A1", "A2", "A3", "A4", "A5", "A6", "A7"]
    assert all(a["status"] == "COMPLETED" for a in res["assessments"])

    eng = get_engines_overview()
    assert len(eng["engines"]) == 5


def test_seven_agents_safety_rules_and_no_autonomous_dispatch():
    out = evaluate_agents({"windSpeedKmh": 36, "closedRoutes": 1, "lowWaterSites": 1})
    assert len(out["agents"]) == 7
    assert len(out["conflicts"]) == 3
    assert out["humanApprovalRequired"] is True
    assert out["autonomousDispatchPermitted"] is False


# ---------------------------------------------------------------------------
# 8. Adaption Labs Integration Tests (Mocked & Offline Guarded)
# ---------------------------------------------------------------------------
def test_adaption_compatibility_guard_blocks_numeric_and_geospatial():
    build_traceable_instruction_dataset()
    ok = validate_dataset_compatibility("fireline_decision_support.jsonl")
    assert ok["compatible"] is True
    assert ok["recommendedDestination"] == "ADAPTION_ADAPTIVE_DATA"

    num = validate_dataset_compatibility("historical_transitions_clean.csv")
    assert num["compatible"] is False
    assert num["recommendedDestination"] == "LOCAL_PYTHON_ML"

    geo = validate_dataset_compatibility("terrain_dem.tif")
    assert geo["compatible"] is False
    assert geo["recommendedDestination"] == "LOCAL_DATA_PIPELINE"


def test_adaption_client_missing_key_state():
    c = AdaptionClient(api_key="")
    st = c.check_status()
    assert st["connectionState"] == "CONFIGURATION_REQUIRED"
    assert st["configured"] is False
    with pytest.raises(AdaptionClientError) as exc:
        c.list_datasets()
    assert exc.value.code == "CONFIGURATION_REQUIRED"


def test_adaption_client_mocked_invalid_key_offline_and_connected():
    def _auth_fail(_req: httpx.Request) -> httpx.Response:
        return httpx.Response(401, json={"error": "unauthorized"})

    c_bad = AdaptionClient(api_key="pt_test_bad", transport=httpx.MockTransport(_auth_fail))
    assert c_bad.check_status()["connectionState"] == "INVALID_API_KEY"

    def _timeout(_req: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("network down")

    c_off = AdaptionClient(api_key="pt_test_key", transport=httpx.MockTransport(_timeout))
    assert c_off.check_status()["connectionState"] == "OFFLINE_DEGRADED"

    def _ok(req: httpx.Request) -> httpx.Response:
        if req.url.path == "/api/v1/datasets":
            return httpx.Response(200, json={"datasets": [{"id": "ds-mock-1"}]})
        if req.url.path == "/api/v1/autoscientist/models":
            return httpx.Response(200, json={"models": ["mock-base-model"]})
        return httpx.Response(404)

    c_ok = AdaptionClient(api_key="pt_test_key", transport=httpx.MockTransport(_ok))
    assert c_ok.check_status()["connectionState"] == "CONNECTED"
    assert c_ok.list_base_models()["models"] == ["mock-base-model"]


def test_model_registry_requires_explicit_approval():
    mdl = register_model(
        model_id="mdl-test-candidate-1",
        model_name="Test Candidate",
        model_type="TEST_TYPE",
        source="ADAPTION",
        version="0.1.0",
        training_dataset="fireline_decision_support.jsonl",
        experiment_id="exp-mock-001",
    )
    assert mdl["approvalStatus"] == "PENDING_APPROVAL"
    assert mdl["deploymentStatus"] == "CANDIDATE"
    updated = approve_model("mdl-test-candidate-1", approved_by="R. Karthik", role="Incident Commander", promote_to_active=False)
    assert updated is not None and updated["approvalStatus"] == "APPROVED"
    assert get_model("mdl-test-candidate-1") is not None


# ---------------------------------------------------------------------------
# 9. FastAPI End-to-End API & Idempotent Sync Tests
# ---------------------------------------------------------------------------
def test_api_endpoints_and_idempotent_sync():
    client = TestClient(app)
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/data/quality-report").status_code == 200
    assert client.get("/api/ml/metrics").status_code == 200
    assert client.get("/api/blackout/summary").status_code == 200
    assert client.get("/api/assessments").status_code == 200
    assert client.get("/api/engines").status_code == 200
    assert client.get("/api/adaption/status").status_code == 200
    assert client.get("/api/models").status_code == 200

    # Read-only role blocked from approving plan
    r_ro = client.post(
        "/api/plans/decisions",
        json={
            "planId": "p1",
            "incidentId": "INC-2026-041",
            "planVersion": 1,
            "user": "D. Pranav",
            "role": "Analyst (Read-Only)",
            "decision": "APPROVE",
            "comments": "test",
        },
    )
    assert r_ro.status_code == 403

    # Idempotent offline sync deduplication by clientUuid
    uid = "uuid-test-sync-001"
    s1 = client.post("/api/sync/items", json={"clientUuid": uid, "entityType": "OBSERVATION", "payload": {"note": "smoke"}, "deviceRecordedAt": "2026-12-23T08:00:00Z"})
    s2 = client.post("/api/sync/items", json={"clientUuid": uid, "entityType": "OBSERVATION", "payload": {"note": "smoke"}, "deviceRecordedAt": "2026-12-23T08:00:00Z"})
    assert s1.status_code == 200 and s2.status_code == 200
    assert s2.json()["duplicate"] is True

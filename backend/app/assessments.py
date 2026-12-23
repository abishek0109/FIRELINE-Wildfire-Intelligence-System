"""The Seven FIRELINE Assessments (A1–A7) as explicit, testable analytical services.

Every assessment returns:
  id, name, status, inputs, method, outputs, explanation, dataSource, limitations, generatedAt
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import numpy as np

from .blackout import load_blackout_summary
from .data_pipeline import GRID_SIZE, load_data_quality_report, load_processed_resources, load_processed_terrain
from .ml.predict import get_model_metrics, get_terrain_ignition_risk
from .optimisation import optimize_unit_assignments, run_controlled_comparison
from .simulation import run_demo_simulation


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def run_a1_data_quality() -> dict[str, Any]:
    rep = load_data_quality_report()
    t = rep["datasets"]["terrain"]
    th = rep["datasets"]["thermal_packets"]
    w = rep["datasets"]["weather_packets"]
    completeness = round((1.0 - t["imputedCellsTotal"] / t["expectedCells"]) * 100.0, 2)
    valid_pkt_rate = round((th["validRows"] / max(1, th["afterDedupRows"])) * 100.0, 2)
    return {
        "id": "A1",
        "name": "Data Quality & Input Reliability Assessment",
        "status": "COMPLETED",
        "generatedAt": _now(),
        "inputs": ["PS1_THE_BLACKOUT_Wind_Shift_Datasets/* (immutable raw CSVs)"],
        "method": "Schema checks, exact/ID deduplication, unit standardization (ft→m, km/h→m/s, pct→fraction), sentinel (-999) masking, physical bounds quarantine, SHA-256 provenance hashing.",
        "outputs": {
            "complete64x64Grid": t["complete64x64Grid"],
            "terrainCompletenessBeforeImputationPct": completeness,
            "duplicatesRemovedTotal": rep["summary"]["totalExactDuplicatesRemoved"],
            "thermalValidPacketRatePct": valid_pkt_rate,
            "thermalQuarantinedCount": th["quarantinedRows"],
            "weatherInvalidFieldCounts": w["invalidCounts"],
            "overallStatus": rep["summary"]["overallStatus"],
        },
        "explanation": f"Cleaned {rep['summary']['totalDatasetsProcessed']} datasets, removed {rep['summary']['totalExactDuplicatesRemoved']} exact duplicates, achieved exact 64×64 alignment, and quarantined {th['quarantinedRows']} invalid thermal packets.",
        "dataSource": "data/processed/data_quality_report.json",
        "limitations": [
            "Imputed terrain cells (195/4096) carry higher uncertainty and are flagged CLEANED_IMPUTED.",
            "No live satellite or PM2.5 feeds available in offline benchmark mode.",
        ],
    }


def run_a2_ignition_risk() -> dict[str, Any]:
    risk = get_terrain_ignition_risk()
    probs = np.asarray(risk["cellIgnitionProb"], dtype=float)
    top_idx = np.argsort(probs)[::-1][:8]
    hotspots = [
        {
            "cellId": f"C{int(i):04d}",
            "row": int(i // GRID_SIZE),
            "col": int(i % GRID_SIZE),
            "ignitionProb": round(float(probs[i]), 4),
        }
        for i in top_idx
    ]
    return {
        "id": "A2",
        "name": "Ignition Risk & Landscape Vulnerability Assessment",
        "status": "COMPLETED",
        "generatedAt": _now(),
        "inputs": ["terrain_64x64.json", "spread_transition_model.joblib (reference 5 m/s wind)"],
        "method": "Calibrated local ML transition classifier evaluated across all 4,096 cells; separates ignition probability from downstream asset exposure.",
        "outputs": {
            "modelName": risk["modelName"],
            "meanRisk": risk["meanRisk"],
            "p90Risk": risk["p90Risk"],
            "maxRisk": risk["maxRisk"],
            "highRiskCellCount": int((probs >= 0.35).sum()),
            "topRiskCells": hotspots,
        },
        "explanation": f"Identified {int((probs >= 0.35).sum())} elevated-risk cells (p >= 0.35) under reference 5 m/s wind using {risk['modelName']}.",
        "dataSource": "backend/models/terrain_ignition_risk_64x64.json",
        "limitations": [
            "Assumes uniform reference wind of 5 m/s for static ranking; actual risk fluctuates with dynamic wind shifts.",
            "Benchmark lacks real historical ignition-cause labels (e.g., lightning vs human activity).",
        ],
    }


def run_a3_fire_propagation(
    ignition_row: int = 31,
    ignition_col: int = 31,
    steps: int = 6,
    wind_speed_kmh: float = 22.0,
    wind_dir_deg: float = 68.0,
    moisture_pct: float = 22.0,
) -> dict[str, Any]:
    sim = run_demo_simulation(
        ignition_row=ignition_row,
        ignition_col=ignition_col,
        steps=steps,
        wind_speed_kmh=wind_speed_kmh,
        wind_dir_deg=wind_dir_deg,
        moisture_pct=moisture_pct,
        use_real_terrain=True,
        use_ml_model=True,
    )
    return {
        "id": "A3",
        "name": "Fire Propagation & Arrival Assessment",
        "status": "COMPLETED",
        "generatedAt": _now(),
        "inputs": {
            "ignitionCell": sim["ignitionCell"],
            "steps": steps,
            "windSpeedKmh": wind_speed_kmh,
            "windDirDeg": wind_dir_deg,
            "moisturePct": moisture_pct,
        },
        "method": sim["modelType"],
        "outputs": {
            "horizonMin": steps * 10,
            "finalMetrics": sim["finalMetrics"],
            "timeline": sim["timeline"],
            "containmentTimeMin": sim["containmentTimeMin"],
        },
        "explanation": f"Over +{steps * 10} min, projected affected area reaches {sim['finalMetrics']['burnedAreaHa']} ha with perimeter {sim['finalMetrics']['perimeterKm']} km.",
        "dataSource": "backend/app/simulation.py + terrain_64x64.json + spread_transition_model.joblib",
        "limitations": sim["assumptions"],
    }


def run_a4_uncertainty() -> dict[str, Any]:
    q = load_data_quality_report()
    ml = get_model_metrics()
    bo = load_blackout_summary()
    t_imp = q["datasets"]["terrain"]["imputedCellsTotal"]
    th_quar = q["datasets"]["thermal_packets"]["quarantinedRows"]
    best = ml["models"][ml["selectedBaseModel"]]["testMetricsDefault"]
    cal_brier = bo.get("cal01AggregateMetrics", {}).get("new_affected_6", {}).get("meanBrier")
    return {
        "id": "A4",
        "name": "Uncertainty & Confidence Assessment",
        "status": "COMPLETED",
        "generatedAt": _now(),
        "inputs": ["data_quality_report.json", "spread_model_metrics.json", "blackout_summary.json"],
        "method": "Synthesizes imputation coverage, packet quarantine/conflict rates, holdout Brier calibration error, and Blackout observability gaps.",
        "outputs": {
            "imputedTerrainCells": t_imp,
            "quarantinedThermalPackets": th_quar,
            "holdoutRocAuc": best["rocAuc"],
            "holdoutPrAuc": best["prAuc"],
            "holdoutBrierScore": best["brierScore"],
            "blackoutCal01New6MeanBrier": cal_brier,
            "unavailableLiveFeeds": ["FIRMS/ISRO satellite hotspots", "PM2.5/smoke sensors", "Real radio/AVL telemetry"],
            "overallConfidenceTier": "MODERATE_CALIBRATED_SYNTHETIC",
        },
        "explanation": f"Local ML holdout ROC-AUC is {best['rocAuc']} (Brier {best['brierScore']}); {t_imp} terrain cells are imputed and {th_quar} thermal packets were quarantined due to sensor corruption.",
        "dataSource": "Combined A1, ML validation & Blackout CAL01 artifacts",
        "limitations": [
            "High confidence on synthetic benchmark does not guarantee identical real-world transfer accuracy.",
            "Missing live weather/satellite feeds reduce operational situational certainty.",
        ],
    }


def run_a5_intervention_strategy(
    ignition_row: int = 31,
    ignition_col: int = 31,
    wind_speed_kmh: float = 22.0,
    wind_dir_deg: float = 68.0,
) -> dict[str, Any]:
    """Evaluate Firewall candidate fuel break (perpendicular downwind) vs no break."""
    import math

    rad = math.radians(wind_dir_deg)
    w_r, w_c = math.cos(rad), math.sin(rad)
    # Build 9-cell perpendicular firebreak line 3 cells downwind
    br_r = int(round(ignition_row + w_r * 3))
    br_c = int(round(ignition_col + w_c * 3))
    perp_r, perp_c = -w_c, w_r
    firebreak: set[tuple[int, int]] = set()
    for k in range(-4, 5):
        rr = max(0, min(GRID_SIZE - 1, int(round(br_r + perp_r * k))))
        cc = max(0, min(GRID_SIZE - 1, int(round(br_c + perp_c * k))))
        firebreak.add((rr, cc))

    no_break = run_demo_simulation(ignition_row=ignition_row, ignition_col=ignition_col, steps=10, wind_speed_kmh=wind_speed_kmh, wind_dir_deg=wind_dir_deg, seed=42)
    with_break = run_demo_simulation(ignition_row=ignition_row, ignition_col=ignition_col, steps=10, wind_speed_kmh=wind_speed_kmh, wind_dir_deg=wind_dir_deg, firebreak_cells=firebreak, seed=42)

    base_ha = no_break["finalMetrics"]["burnedAreaHa"]
    brk_ha = with_break["finalMetrics"]["burnedAreaHa"]
    saved_ha = round(base_ha - brk_ha, 1)
    saved_pct = round((saved_ha / max(0.1, base_ha)) * 100.0, 1)

    return {
        "id": "A5",
        "name": "Intervention Strategy Assessment (Firewall Test)",
        "status": "COMPLETED",
        "generatedAt": _now(),
        "inputs": {"ignition": [ignition_row, ignition_col], "windSpeedKmh": wind_speed_kmh, "windDirDeg": wind_dir_deg, "firebreakCellsCount": len(firebreak)},
        "method": "Counterfactual FireTwin test comparing zero firebreak vs perpendicular downwind fuel-break line (identical seed & forcing).",
        "outputs": {
            "baselineAreaHa": base_ha,
            "withFirebreakAreaHa": brk_ha,
            "areaSavedHa": saved_ha,
            "areaReductionPct": saved_pct,
            "firebreakCells": [{"row": r, "col": c, "cellId": f"C{r * GRID_SIZE + c:04d}"} for r, c in sorted(firebreak)],
            "feasibility": "REQUIRES_FIELD_ACCESS_AND_SAFETY_REVIEW",
        },
        "explanation": f"A {len(firebreak)}-cell (900 m max) perpendicular downwind firebreak reduces simulated 100-min burn area from {base_ha} ha to {brk_ha} ha ({saved_pct}% reduction).",
        "dataSource": "backend/app/simulation.py (counterfactual seed=42)",
        "limitations": [
            "Assumes firebreak is constructed instantly before flame arrival (no crew build-time delay modelled).",
            "Does not model ember spotting across the break.",
        ],
    }


def run_a6_resource_optimisation(
    ignition_row: int = 31,
    ignition_col: int = 31,
) -> dict[str, Any]:
    units = load_processed_resources()
    # Select downwind/adjacent priority targets around ignition
    targets = [
        (max(0, min(63, ignition_row + dr)), max(0, min(63, ignition_col + dc)))
        for dr, dc in ((1, 2), (2, 1), (0, 2), (2, 0), (-1, 2), (2, -1))
    ]
    alloc = optimize_unit_assignments(targets, units=units)
    return {
        "id": "A6",
        "name": "Resource Optimisation Assessment",
        "status": "COMPLETED",
        "generatedAt": _now(),
        "inputs": {"units": len(units), "targets": len(targets), "source": "core_reference/resources.csv"},
        "method": alloc["method"],
        "outputs": alloc,
        "explanation": f"Assigned {alloc['unitsAssigned']}/{len(units)} units to priority targets with {alloc['totalTravelDistanceKm']} km total travel distance and estimated {alloc['estimatedWaterKL']} kL water demand (reserve ok={alloc['waterReserveOk']}).",
        "dataSource": "core_reference/resources.csv + terrain_64x64.json",
        "limitations": [
            alloc["estimationNote"],
            "Road network geometry beyond rock barriers is approximated on the 64×64 terrain grid.",
        ],
    }


def run_a7_outcome_effectiveness(
    ignition_row: int = 31,
    ignition_col: int = 31,
    steps: int = 12,
    wind_speed_kmh: float = 22.0,
    wind_dir_deg: float = 68.0,
    moisture_pct: float = 22.0,
) -> dict[str, Any]:
    comp = run_controlled_comparison(
        ignition_row=ignition_row,
        ignition_col=ignition_col,
        steps=steps,
        wind_speed_kmh=wind_speed_kmh,
        wind_dir_deg=wind_dir_deg,
        moisture_pct=moisture_pct,
    )
    return {
        "id": "A7",
        "name": "Outcome Effectiveness Assessment (Baseline vs Optimised)",
        "status": "COMPLETED",
        "generatedAt": _now(),
        "inputs": comp["initialConditions"],
        "method": comp["methodology"],
        "outputs": {
            "baseline": {k: v for k, v in comp["baseline"].items() if k != "timeline"},
            "optimised": {k: v for k, v in comp["optimised"].items() if k != "timeline"},
            "deltas": comp["deltas"],
        },
        "explanation": f"Under identical initial conditions, optimised dispatch changed burned area from {comp['baseline']['burnedAreaHa']} ha to {comp['optimised']['burnedAreaHa']} ha ({comp['deltas']['burnedAreaReductionPct']}% reduction), consuming {comp['optimised']['waterUsedKL']} kL estimated water and {comp['optimised']['travelDistanceKm']} km travel.",
        "dataSource": "backend/app/optimisation.py + simulation.py",
        "limitations": [
            "Suppression effectiveness assumes units arrive unobstructed along computed terrain paths.",
            "Water usage uses documented planning rate (1.8 kL per suppressed 100 m × 100 m cell).",
        ],
    }


def run_all_assessments(
    ignition_row: int = 31,
    ignition_col: int = 31,
    wind_speed_kmh: float = 22.0,
    wind_dir_deg: float = 68.0,
    moisture_pct: float = 22.0,
) -> dict[str, Any]:
    return {
        "generatedAt": _now(),
        "assessments": [
            run_a1_data_quality(),
            run_a2_ignition_risk(),
            run_a3_fire_propagation(ignition_row, ignition_col, 6, wind_speed_kmh, wind_dir_deg, moisture_pct),
            run_a4_uncertainty(),
            run_a5_intervention_strategy(ignition_row, ignition_col, wind_speed_kmh, wind_dir_deg),
            run_a6_resource_optimisation(ignition_row, ignition_col),
            run_a7_outcome_effectiveness(ignition_row, ignition_col, 12, wind_speed_kmh, wind_dir_deg, moisture_pct),
        ],
    }

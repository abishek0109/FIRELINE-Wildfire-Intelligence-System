"""The Five FIRELINE Engines composing A1–A7, ML, Blackout, Simulator & Optimiser.

- FIRECAST     -> Prediction & forecasting (A1, A2, A3, A4 + local ML)
- FIREGUARD    -> Safety, asset protection & Firewall testing (A2, A5)
- FIRESENTINEL -> Monitoring, source health & Blackout partial observability (A1, A4 + Blackout)
- FIRETWIN     -> Simulation & counterfactual scenarios (A3, A5, A7)
- FIRESHIELD   -> Resource optimisation, routing & water/demand balance (A6, A7)
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from .assessments import (
    run_a1_data_quality,
    run_a2_ignition_risk,
    run_a3_fire_propagation,
    run_a4_uncertainty,
    run_a5_intervention_strategy,
    run_a6_resource_optimisation,
    run_a7_outcome_effectiveness,
)
from .blackout import load_blackout_summary
from .data_pipeline import load_processed_resources


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_engines_overview() -> dict[str, Any]:
    a1 = run_a1_data_quality()
    a2 = run_a2_ignition_risk()
    a3 = run_a3_fire_propagation()
    a4 = run_a4_uncertainty()
    a5 = run_a5_intervention_strategy()
    a6 = run_a6_resource_optimisation()
    a7 = run_a7_outcome_effectiveness()
    bo = load_blackout_summary()
    units = load_processed_resources()

    return {
        "generatedAt": _now(),
        "engines": [
            {
                "id": "FIRECAST",
                "title": "Prediction & Forecasting",
                "ownerCapabilities": ["Flamecast"],
                "assessmentsConsumed": ["A1", "A2", "A3", "A4"],
                "status": "ACTIVE_LOCAL_ML",
                "summary": f"Model {a2['outputs']['modelName']} | Holdout ROC-AUC {a4['outputs']['holdoutRocAuc']} | +60m area {a3['outputs']['finalMetrics']['burnedAreaHa']} ha",
                "dataStatus": "PROCESSED_BENCHMARK",
            },
            {
                "id": "FIREGUARD",
                "title": "Prevention & Protection",
                "ownerCapabilities": ["Priority IQ", "Firewall", "SafeWay (contributes)"],
                "assessmentsConsumed": ["A2", "A5"],
                "status": "ACTIVE_COUNTERFACTUAL",
                "summary": f"{a2['outputs']['highRiskCellCount']} high-risk cells | Firewall test saves {a5['outputs']['areaSavedHa']} ha ({a5['outputs']['areaReductionPct']}%)",
                "dataStatus": "PROCESSED_BENCHMARK",
            },
            {
                "id": "FIRESENTINEL",
                "title": "Monitoring & Situation Awareness",
                "ownerCapabilities": ["AlertX", "AirWatch", "Blackout Intel"],
                "assessmentsConsumed": ["A1", "A4"],
                "status": "DEGRADED_OFFLINE_NO_LIVE_FEEDS",
                "summary": f"Causal checks: {bo['allCausalChecksPassed']} | {a1['outputs']['thermalQuarantinedCount']} bad packets quarantined | Live PM2.5/Satellite UNAVAILABLE",
                "dataStatus": "CACHED_AND_UNAVAILABLE_LIVE",
            },
            {
                "id": "FIRETWIN",
                "title": "Simulation & Scenario Testing",
                "ownerCapabilities": ["Fire Sim", "Forestverse", "Afterburn"],
                "assessmentsConsumed": ["A3", "A5", "A7"],
                "status": "ACTIVE_64X64_OFFLINE",
                "summary": f"64×64 @ 100 m / 10-min step | Baseline {a7['outputs']['baseline']['burnedAreaHa']} ha vs Optimised {a7['outputs']['optimised']['burnedAreaHa']} ha",
                "dataStatus": "PROCESSED_BENCHMARK",
            },
            {
                "id": "FIRESHIELD",
                "title": "Response & Resource Optimisation",
                "ownerCapabilities": ["BlazeNav", "AquaGuard", "ResQ AI", "Priority IQ"],
                "assessmentsConsumed": ["A6", "A7"],
                "status": "ACTIVE_HUNGARIAN_DIJKSTRA",
                "summary": f"{a6['outputs']['unitsAssigned']}/{len(units)} units assigned | {a6['outputs']['totalTravelDistanceKm']} km travel | Reserve OK: {a6['outputs']['waterReserveOk']}",
                "dataStatus": "PROCESSED_BENCHMARK",
            },
        ],
        "flow": [
            "A1 (Data Quality) → FIRESENTINEL & FIRECAST",
            "FIRECAST (ML Risk + Uncertainty) → FIRETWIN & FIREGUARD",
            "FIREGUARD (Protection & Firewall) → FIRETWIN counterfactual testing",
            "FIRETWIN (64×64 Simulation) → FIRESHIELD resource optimisation & A7 evaluation",
            "FIRESHIELD (Hungarian + Dijkstra) → 7-Agent Coordination → Human Approval Centre",
        ],
    }

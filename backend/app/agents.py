"""Seven-agent structured coordination orchestrator (Spec Section 19).

All seven agents operate over shared canonical incident & assessment state,
return typed finding envelopes, emit versioned event records, detect conflicts,
enforce deterministic safety rules (RULE-SAFE-01..04), and require explicit
human approval for operationally consequential actions.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

from .assessments import (
    run_a1_data_quality,
    run_a2_ignition_risk,
    run_a3_fire_propagation,
    run_a4_uncertainty,
    run_a6_resource_optimisation,
)

SAFETY_RULES = [
    "RULE-SAFE-01: No unit may traverse a CLOSED road segment regardless of route length.",
    "RULE-SAFE-02: Hand crews cannot deploy downwind on slopes > 25 deg when wind > 30 km/h.",
    "RULE-SAFE-03: Maintain minimum 20% water reserve at primary check-dams.",
    "RULE-SAFE-04: Evacuation advisories require authorised human sign-off; zero autonomous dispatch.",
]


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _event_envelope(
    incident_id: str,
    producer: str,
    event_type: str,
    summary: str,
    confidence: float,
    data_status: str = "PROCESSED_BENCHMARK",
) -> dict[str, Any]:
    return {
        "event_id": f"evt-{uuid.uuid4().hex[:8]}",
        "incident_id": incident_id,
        "event_type": event_type,
        "producer_agent": producer,
        "schema_version": "1.0",
        "occurred_at": _now(),
        "confidence": round(confidence, 2),
        "data_status": data_status,
        "summary": summary,
    }


def evaluate_agents(payload: dict[str, Any]) -> dict[str, Any]:
    now = _now()
    incident_id = str(payload.get("incidentId", "INC-2026-041"))
    wind_kmh = float(payload.get("windSpeedKmh", 28.0))
    wind_dir_deg = float(payload.get("windDirDeg", 68.0))
    moisture_pct = float(payload.get("moisturePct", 22.0))
    ignition_row = int(payload.get("ignitionRow", 31))
    ignition_col = int(payload.get("ignitionCol", 31))
    closed_routes = int(payload.get("closedRoutes", 1))
    low_water = int(payload.get("lowWaterSites", 1))
    exposed_settlements = int(payload.get("exposedSettlements", 2))
    is_offline = bool(payload.get("isOffline", False))

    a1 = run_a1_data_quality()
    a2 = run_a2_ignition_risk()
    a3 = run_a3_fire_propagation(ignition_row, ignition_col, 6, wind_kmh, wind_dir_deg, moisture_pct)
    a4 = run_a4_uncertainty()
    a6 = run_a6_resource_optimisation(ignition_row, ignition_col)

    findings: list[dict[str, Any]] = []
    events: list[dict[str, Any]] = []
    conflicts: list[dict[str, Any]] = []

    area_60 = a3["outputs"]["finalMetrics"]["burnedAreaHa"]
    findings.append(
        {
            "agentId": "agent-fire-behaviour",
            "agentName": "Fire Behaviour Agent",
            "status": "COMPLETED",
            "confidence": a4["outputs"]["holdoutRocAuc"],
            "evidenceRefs": ["A2", "A3", "A4"],
            "summary": f"ML-coupled 64×64 forecast projects {area_60} ha affected at +60m under {wind_kmh} km/h wind and {moisture_pct}% moisture.",
            "recommendations": [
                "Prioritise indirect flank anchor lines along ridge/road corridors.",
                "Trigger immediate replanning if wind shifts > 25° or exceeds 30 km/h.",
            ],
            "constraintsTriggered": ["RULE-SAFE-02"] if wind_kmh > 30 else [],
        }
    )
    events.append(_event_envelope(incident_id, "fire_behaviour", "SPREAD_RISK_UPDATED", f"+60m projected {area_60} ha", a4["outputs"]["holdoutRocAuc"]))

    alloc_out = a6["outputs"]
    findings.append(
        {
            "agentId": "agent-resource-alloc",
            "agentName": "Resource Allocation Agent",
            "status": "COMPLETED",
            "confidence": 0.84,
            "evidenceRefs": ["A6", "core_reference/resources.csv"],
            "summary": f"Hungarian+Dijkstra optimiser assigned {alloc_out['unitsAssigned']} units ({alloc_out['totalTravelDistanceKm']} km total travel, est. {alloc_out['estimatedWaterKL']} kL water).",
            "recommendations": [
                f"Review proposed {alloc_out['unitsAssigned']} unit taskings respecting capacity & cooldown.",
                "Shift high-draw drafting away from low-level check-dams." if low_water > 0 else "Water reserve floor satisfied.",
            ],
            "constraintsTriggered": ["RULE-SAFE-03"] if low_water > 0 or not alloc_out["waterReserveOk"] else [],
        }
    )
    events.append(_event_envelope(incident_id, "resource_allocation", "ALLOCATION_PROPOSED", f"{alloc_out['unitsAssigned']} units assigned", 0.84))

    safety_triggers: list[str] = []
    if closed_routes > 0:
        safety_triggers.append("RULE-SAFE-01")
    if wind_kmh > 30:
        safety_triggers.append("RULE-SAFE-02")
    if low_water > 0 or not alloc_out["waterReserveOk"]:
        safety_triggers.append("RULE-SAFE-03")
    findings.append(
        {
            "agentId": "agent-safety",
            "agentName": "Firefighter Safety Agent",
            "status": "ACTIVE",
            "confidence": 1.0,
            "evidenceRefs": ["RULE-SAFE-01..04"],
            "summary": f"Deterministic guardrails active: {len(safety_triggers)} rule(s) triggered (closedRoutes={closed_routes}, wind={wind_kmh} km/h, lowWater={low_water}).",
            "recommendations": [
                "Block all travel over closed route segments regardless of ETA savings." if closed_routes > 0 else "No route closure locks active.",
                "Prohibit downwind hand-crew tasking on slopes > 25°." if wind_kmh > 30 else "Standard crew lookout watch active.",
            ],
            "constraintsTriggered": safety_triggers,
        }
    )
    events.append(_event_envelope(incident_id, "firefighter_safety", "SAFETY_CHECK_EXECUTED", f"{len(safety_triggers)} rules triggered", 1.0, "DETERMINISTIC_RULES"))

    findings.append(
        {
            "agentId": "agent-evac",
            "agentName": "Evacuation & Protection Agent",
            "status": "COMPLETED",
            "confidence": 0.72,
            "evidenceRefs": ["A2", "A3", "A4"],
            "summary": f"{exposed_settlements} settlement(s) flagged for advisory exposure monitoring; 0 autonomous evacuation orders issued.",
            "recommendations": ["Prepare advisory risk-window packets for authorised officer review only."],
            "constraintsTriggered": ["RULE-SAFE-04"],
        }
    )
    events.append(_event_envelope(incident_id, "evacuation_protection", "ADVISORY_UPDATED", f"{exposed_settlements} settlements monitored (advisory only)", 0.72, "SIMULATED"))

    findings.append(
        {
            "agentId": "agent-field-coord",
            "agentName": "Field Team Coordination Agent",
            "status": "COMPLETED",
            "confidence": 0.88,
            "evidenceRefs": ["A6"],
            "summary": f"Prepared {alloc_out['unitsAssigned']} DRAFT task packages awaiting officer approval before issuance.",
            "recommendations": ["Require manual radio acknowledgement for field task lifecycle transitions."],
            "constraintsTriggered": ["RULE-SAFE-04"],
        }
    )
    events.append(_event_envelope(incident_id, "field_coordination", "TASK_PACKS_DRAFTED", f"{alloc_out['unitsAssigned']} draft tasks", 0.88))

    findings.append(
        {
            "agentId": "agent-comms-intel",
            "agentName": "Communication & Intelligence Agent",
            "status": "DEGRADED" if is_offline else "ACTIVE",
            "confidence": 0.96,
            "evidenceRefs": ["A1", "A4"],
            "summary": (
                f"Offline/local mode active; {a1['outputs']['thermalQuarantinedCount']} invalid packets quarantined; live satellite/PM2.5 UNAVAILABLE."
                if is_offline
                else f"Local API active; {a1['outputs']['thermalQuarantinedCount']} invalid packets quarantined; external live feeds UNAVAILABLE."
            ),
            "recommendations": ["Preserve explicit LIVE/CACHED/SIMULATED/UNAVAILABLE provenance labels."],
            "constraintsTriggered": [],
        }
    )
    events.append(_event_envelope(incident_id, "comms_intel", "SOURCE_HEALTH_CHECKED", f"offline={is_offline}", 0.96, "LIVE_LOCAL_TELEMETRY"))

    if closed_routes > 0:
        conflicts.append(
            {
                "id": "conf-route-safety",
                "title": "Shortest Access vs. Closed Road Guardrail",
                "agentsInvolved": ["Resource Allocation Agent", "Firefighter Safety Agent"],
                "safetyRuleId": "RULE-SAFE-01",
                "severity": "HIGH",
                "resolution": "Deterministic safety lock overrides shortest-path ETA; alternate detour required pending human review.",
                "resolved": False,
            }
        )
    if wind_kmh > 30:
        conflicts.append(
            {
                "id": "conf-wind-flank",
                "title": "Head-Fire Attack vs. Wind Exposure Threshold",
                "agentsInvolved": ["Fire Behaviour Agent", "Firefighter Safety Agent"],
                "safetyRuleId": "RULE-SAFE-02",
                "severity": "HIGH",
                "resolution": "Downwind direct hand-crew assignment blocked; redirect to indirect flank line.",
                "resolved": False,
            }
        )
    if low_water > 0 or not alloc_out["waterReserveOk"]:
        conflicts.append(
            {
                "id": "conf-water-reserve",
                "title": "Drafting Demand vs. Reserve Floor",
                "agentsInvolved": ["Resource Allocation Agent", "Evacuation & Protection Agent"],
                "safetyRuleId": "RULE-SAFE-03",
                "severity": "MEDIUM",
                "resolution": "Cap drafting at low-level check-dam to keep >=20% ecological reserve.",
                "resolved": False,
            }
        )

    findings.append(
        {
            "agentId": "agent-commander",
            "agentName": "Incident Commander Agent",
            "status": "COMPLETED",
            "confidence": round(max(0.55, a4["outputs"]["holdoutRocAuc"] - len(conflicts) * 0.04), 2),
            "evidenceRefs": ["A1", "A2", "A3", "A4", "A6"],
            "summary": f"Consolidated 6 specialist briefs with {len(conflicts)} conflict(s) escalated for mandatory human approval.",
            "recommendations": ["Approve, modify, or reject draft plan in Response Plan Centre."],
            "constraintsTriggered": [r.split(":")[0] for r in SAFETY_RULES],
        }
    )
    events.append(_event_envelope(incident_id, "incident_commander", "RESPONSE_PLAN_DRAFTED", f"{len(conflicts)} conflicts escalated", 0.78))

    return {
        "incidentId": incident_id,
        "executedAt": now,
        "mode": "SEVEN_AGENT_STRUCTURED_ORCHESTRATOR",
        "safetyRules": SAFETY_RULES,
        "agents": findings,
        "events": events,
        "conflicts": conflicts,
        "allocationPreview": alloc_out,
        "highRiskCellsCount": a2["outputs"]["highRiskCellCount"],
        "humanApprovalRequired": True,
        "autonomousDispatchPermitted": False,
        "whyAi": {
            "primaryDrivers": [
                f"Wind {wind_kmh} km/h @ {wind_dir_deg}° & moisture {moisture_pct}%",
                f"Local ML model ROC-AUC {a4['outputs']['holdoutRocAuc']} (Brier {a4['outputs']['holdoutBrierScore']})",
                f"{a4['outputs']['imputedTerrainCells']} imputed terrain cells & {a1['outputs']['thermalQuarantinedCount']} quarantined thermal packets",
            ],
            "constraintsApplied": safety_triggers,
            "limitations": [
                "No real emergency services contacted; zero autonomous dispatch.",
                "Live satellite, PM2.5, and AVL telemetry are UNAVAILABLE.",
            ],
        },
    }

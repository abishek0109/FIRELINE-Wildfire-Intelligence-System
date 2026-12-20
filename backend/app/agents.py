"""Structured multi-agent coordinator API service for FIRELINE."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

SAFETY_RULES = [
    "RULE-SAFE-01: No unit may traverse a CLOSED road segment regardless of route length.",
    "RULE-SAFE-02: Hand crews cannot deploy downwind on slopes > 25 deg when wind > 30 km/h.",
    "RULE-SAFE-03: Maintain minimum 20% water reserve at primary check-dams.",
    "RULE-SAFE-04: Evacuation advisories require authorised human sign-off; zero autonomous dispatch.",
]


def evaluate_agents(payload: dict[str, Any]) -> dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat()
    incident_id = str(payload.get("incidentId", "INC-2026-041"))
    wind_kmh = float(payload.get("windSpeedKmh", 28))
    closed_routes = int(payload.get("closedRoutes", 1))
    low_water = int(payload.get("lowWaterSites", 1))

    conflicts: list[dict[str, Any]] = []
    if closed_routes > 0:
        conflicts.append(
            {
                "id": "conf-route-safety",
                "title": "Shortest Access vs. Closed Road Guardrail",
                "safetyRuleId": "RULE-SAFE-01",
                "severity": "HIGH",
            }
        )
    if wind_kmh > 30:
        conflicts.append(
            {
                "id": "conf-wind-flank",
                "title": "Head-Fire Attack vs. Wind Exposure Threshold",
                "safetyRuleId": "RULE-SAFE-02",
                "severity": "HIGH",
            }
        )
    if low_water > 0:
        conflicts.append(
            {
                "id": "conf-water-reserve",
                "title": "Drafting Demand vs. Reserve Floor",
                "safetyRuleId": "RULE-SAFE-03",
                "severity": "MEDIUM",
            }
        )

    return {
        "incidentId": incident_id,
        "executedAt": now,
        "mode": "STRUCTURED_RULE_BASED_DEMO",
        "safetyRules": SAFETY_RULES,
        "conflicts": conflicts,
        "humanApprovalRequired": True,
        "autonomousDispatchPermitted": False,
    }

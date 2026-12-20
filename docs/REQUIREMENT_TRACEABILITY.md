# Requirement traceability

| Requirement | Status | Supporting implementation |
|---|---|---|
| 64x64 grid, 100 m cells, 10 minute interval | IMPLEMENTED_AND_TESTED | `backend/fireline/schemas.py:7-12`, `backend/fireline/simulation.py:31-89` |
| Missing values, duplicates, units and ranges | IMPLEMENTED_AND_TESTED | `backend/fireline/data_registry.py:validate_rows` |
| Spatial alignment and timestamp validation | PARTIALLY_IMPLEMENTED | Declared CRS and temporal coverage fields exist; reference-grid alignment and freshness policy do not |
| Dataset provenance and source status | IMPLEMENTED_AND_TESTED | SHA-256 and registry entries in `backend/fireline/data_registry.py:ingest_dataset` |
| Ignition risk and exposure separation | IMPLEMENTED_AND_TESTED | `backend/fireline/assessments.py:a2_ignition_and_vulnerability` |
| Fire spread | IMPLEMENTED_BUT_FAILING | Simplified heuristic in `backend/fireline/simulation.py:run`; explicitly uncalibrated |
| Arrival-time outputs | NOT_IMPLEMENTED | `backend/fireline/assessments.py:a3_propagation` reports unavailable without step history |
| Alternative trajectories and confidence | PARTIALLY_IMPLEMENTED | A4 confidence and `FIRECAST` uncertainty exist; weather bands and alternatives remain limited |
| Strategy feasibility | PARTIALLY_IMPLEMENTED | `a5_strategy_candidates`; field/access/terrain time are unavailable |
| Resource optimisation | IMPLEMENTED_BUT_FAILING | `a6_resource_capacity` handles capability/capacity/cooldown without travel/water |
| Scenario effectiveness | IMPLEMENTED_AND_TESTED | `backend/fireline/scenarios.py:compare_scenarios`, tests |
| Core workflow offline | IMPLEMENTED_AND_TESTED | Browser grid and service worker; API-only workflows require API |
| Human approval and no dispatch | IMPLEMENTED_AND_TESTED | `backend/fireline/orchestrator.py:run_coordination` |
| Durable audit and role control | NOT_IMPLEMENTED | No ORM or auth implementation |
| Live alerts and urgent communication | NOT_IMPLEMENTED | `backend/fireline/alerts.py` computes local registry flags only |

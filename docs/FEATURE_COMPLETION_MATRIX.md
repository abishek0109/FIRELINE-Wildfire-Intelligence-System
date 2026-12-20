# Feature completion matrix

| Feature | Status | Evidence |
|---|---|---|
| 64x64 / 100 m / 10 minute core | IMPLEMENTED_AND_TESTED | `backend/fireline/schemas.py`, `backend/fireline/simulation.py`, tests |
| CSV/GeoJSON dataset ingest and registry | IMPLEMENTED_AND_TESTED | `backend/fireline/data_registry.py`, tests |
| Data quality A1 | PARTIALLY_IMPLEMENTED | `backend/fireline/assessments.py`; canonical ranges and provenance exist, missing organiser timestamps/freshness policy remain |
| Ignition risk A2 | IMPLEMENTED_BUT_FAILING | Heuristic works, but is uncalibrated and synthetic |
| Fire propagation A3 | IMPLEMENTED_BUT_FAILING | Final grid and perimeter work, calibrated arrival history does not |
| A4 uncertainty | IMPLEMENTED_AND_TESTED | `backend/fireline/assessments.py` |
| A5 strategy candidates | PARTIALLY_IMPLEMENTED | Simple barrier candidates; no field/access feasibility |
| A6 resource optimisation | IMPLEMENTED_BUT_FAILING | Capability/capacity/cooldown work; travel/water/availability remain unavailable |
| A7 outcome | IMPLEMENTED_AND_TESTED | Simulation and scenario metrics |
| Five engine facades | IMPLEMENTED_BUT_FAILING | Deterministic facades exist; engine evidence integration is limited |
| Seven specialist agents | IMPLEMENTED_AND_TESTED | `backend/fireline/orchestrator.py`; human approval boundary |
| Human approval | PARTIALLY_IMPLEMENTED | Proposal only; no authenticated decision or audit persistence |
| Baseline/optimised scenarios | IMPLEMENTED_AND_TESTED | `backend/fireline/scenarios.py`, tests |
| Synthetic ML training/inference | IMPLEMENTED_AND_TESTED | Synthetic-label only |
| Interactive frontend | IMPLEMENTED_AND_TESTED | `frontend/shell/App.tsx` |
| Offline web shell | IMPLEMENTED_AND_TESTED | Local grid and service worker shell caching |
| Live feeds and offline sync | NOT_IMPLEMENTED | Explicitly unavailable |
| PostgreSQL/PostGIS runtime | NOT_IMPLEMENTED | Compose service only |
| Authentication/RBAC | NOT_IMPLEMENTED | Out of current prototype |

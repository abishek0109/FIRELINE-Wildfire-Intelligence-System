# Requirement traceability (initial)

This baseline maps to the pasted master prompt and complete text from both supplied PDFs, including the 10-page multi-agent coordination supplement. The organiser's detailed dataset dictionary is not present, so mandatory input-field mapping remains open.

| Requirement | Current evidence | State |
|---|---|---|
| Phase 0 architecture and schemas | `docs/architecture.md`, `backend/fireline/schemas.py`; provenance fields are not yet consistent across outputs | Partial |
| Design system and navigation | `docs/design-system.md`, `frontend/shell/App.tsx` | Implemented foundation |
| 15 separate destinations | Sidebar routing, individual page content branches | Implemented foundation |
| Exact 64×64 / 100 m / 10 min | Frontend `simulation.ts`, backend `GridConfig` | Implemented |
| Local repeatable grid demo | seeded grid and local step controls | Implemented demonstration |
| Physics-informed calibrated simulation | simplified illustrative spread; not calibrated | Not complete |
| Competition data preprocessing and ML metrics | A1 checks and synthetic A2 risk; trained synthetic-label models and incident holdout metrics; complete canonical CSV/GeoJSON grid adapter into FireTwin. Organiser field dictionary, CRS conversion and real labels remain absent | Partial |
| Competition evaluation | matched synthetic baseline and feasible barrier counterfactuals; computes area and containment time. Travel, consumption and observation-based prediction quality remain unavailable | Partial |
| Offline operation | local web grid; no basemap dependency | Partial |
| Provenance states | UI and Pydantic status field | Partial |
| Synthetic grid generation | `backend/fireline/synthetic.py`, generation API; reproducible 4096-row CSV | Implemented foundation |
| Upload / validation / versioning | Local CSV/GeoJSON ingestion, SHA-256 provenance, versioned registry, preview and quality report; canonical complete grid can run through FireTwin; optional Excel/GeoTIFF/NetCDF readers do not yet feed simulation | Partial |
| ML training and evaluation | Three Random Forest models; grouped CV, incident-level train/validation/test, metrics, Joblib persistence, activation and inference. Synthetic labels only | Partial |
| Seven assessment services | A1–A7 service functions/API paths; A3 arrival history remains unavailable | Partial |
| Five functional engines | Versioned deterministic facades in `backend/fireline/engines.py`; full durable shared-state integration incomplete | Partial |
| Seven agent execution and coordination | Seven deterministic modules, versioned proposal, in-process event envelope and route-safety conflict block; durable state, failure timeouts and authenticated approvals absent | Partial |
| Resource optimisation | API-backed synthetic roster and task preview; prevents double-booking and checks capability, capacity and cooldown. Routing, water, real availability and multi-incident optimization absent | Partial |
| Alerts and monitoring | Local API derives flags from saved run, model registry and dataset validation status; no live feeds or notifications | Partial |
| Afterburn | Saved-run footprint and perimeter/intensity indicators; ecological and infrastructure impacts unavailable without observations | Partial |
| Baseline vs optimised matched runs | same seed/ignition/weather/duration with deterministic barrier candidates; capability/capacity/availability/cooldown matching; synthetic counterfactual only | Partial |
| Database / PostGIS, migrations, auth | Compose DB only; no ORM, migrations or role controls | Not complete |
| WebSockets | not implemented | Not complete |
| Offline field capture / sync | mobile/local queue explicitly deferred; no app or sync workflow | Not complete, correctly deferred |
| Security / role approval / audit | safety boundary documented; enforcement absent | Not complete |
| Tests, install and test reports | Four frontend tests, 23 backend/API tests and production build pass; browser/database end-to-end remains outstanding | Partial |
| Organiser PDF requirements | both PDFs text-extracted and reviewed; organiser data dictionary remains open | Reviewed |

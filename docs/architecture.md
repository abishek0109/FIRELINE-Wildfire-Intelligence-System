# FIRELINE architecture baseline

## Boundaries

```mermaid
flowchart LR
  UI[React command UI] --> API[FastAPI contracts]
  UI --> LocalGrid[Offline local grid demo]
  API --> Services[Simulation and assessment services]
  Services --> Events[In-process versioned events]
  Services --> DB[(PostgreSQL / PostGIS)]
  Services --> ML[Local model artifacts]
```

The web UI can display and advance a deterministic local simulation while disconnected. The API provides simulation, dataset ingest, model training/inference, engine and coordination endpoints. Dataset management, model training/prediction and coordination pages call the API. The FireTwin browser grid remains local UI state and runs are not yet persisted in the database.

## Shared configuration and status
Grid dimensions are fixed at 64 × 64, spatial resolution 100 m, and interval 10 minutes. Every dataset or result carries a `LIVE`, `CACHED`, `SIMULATED`, or `UNAVAILABLE` data status. Synthetic records retain `SIMULATED` provenance through their registry and visible UI labels.

The source specification additionally requires source ID/type, observation and receipt timestamps, validity period, geometry/grid reference, CRS, units, quality, confidence, freshness and processing version on observations and datasets. This metadata contract is not yet applied consistently to every generated output. Observations should remain append-only; corrections should be revisions/events rather than silent overwrites.

Five engine facades now expose versioned deterministic results over local services. The seven-agent orchestrator emits versioned event records to a bounded in-process history and prepares a pending human-review plan. This prototype history is memory-only, not the durable shared source of truth specified by the source document.

## API contract (v1)
| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Local API and service state |
| GET | `/api/v1/datasets` | Dataset summaries and provenance |
| POST | `/api/v1/datasets/upload` | Upload CSV/GeoJSON or optional Excel/GeoTIFF/NetCDF; version, hash, preview and validate locally |
| GET | `/api/v1/datasets/registry` | List local dataset identities and latest versions |
| GET | `/api/v1/datasets/{dataset_id}` | Read version and validation metadata |
| POST | `/api/v1/simulation/run` | Repeatable grid simulation; validated config/weather/ignition/steps |
| POST | `/api/v1/scenarios/compare` | Compare a matched synthetic baseline with feasible barrier counterfactuals; selects lowest modeled area |
| POST | `/api/v1/datasets/synthetic/generate?seed=2026` | Write a reproducible 4096-cell synthetic CSV |
| GET | `/api/v1/assessments/a1` | Check schema ranges, missing values and duplicate cell keys |
| GET | `/api/v1/assessments/a2` | Compute a synthetic ignition-risk field, keeping asset exposure separate |
| POST | `/api/v1/assessments/a3` | Derive spread perimeter and intensity indicator from a simulation result |
| GET | `/api/v1/assessments/a4` | Explain confidence reductions from missing/stale/unvalidated inputs |
| POST | `/api/v1/assessments/a5` | Propose a simple candidate barrier; requires human review |
| POST | `/api/v1/assessments/a6` | Capability-match tasks to available units without double-booking |
| POST | `/api/v1/assessments/a7` | Compute local area, active cells, and elapsed/containment duration |
| POST | `/api/v1/engines/run` | Invoke five versioned engine facades against a local scenario |
| POST | `/api/v1/incidents/{incident_id}/coordination-runs` | Execute seven deterministic agent modules and return a proposal plus event history |
| POST | `/api/v1/models/train-synthetic` | Train three synthetic-label classifiers with incident-group splits and grouped CV |
| GET | `/api/v1/models` | List saved model versions, holdout reports and active versions |
| POST | `/api/v1/models/{model_id}/activate` | Mark a model version active for local inference |
| POST | `/api/v1/models/predict` | Run local inference from numeric feature rows |

The source specification also proposes incident ingestion/query/status, source-health/map-package, forecast/job status, recommendation/explanation, alerts, audit, agent events/status, response plans/decisions, task acknowledgements/status and allocation candidates. Those routes are not implemented in this foundation.

Simulation response includes 64×64 cells, per-cell state/fuel/moisture/intensity/spread probability, computed burned area, active cell count, source status, and explicit assumptions. Errors return 422 for invalid ignition. The API uses local CORS allow-list for Vite ports.

## Data flow and safety
Dataset source -> schema validation -> versioned registry -> analytical service -> structured result -> UI with source label. Missing mandatory observation data stays `UNAVAILABLE`. Recommendations remain proposals and require human review. The application does not dispatch resources or issue evacuation decisions.

The local dataset registry stores the uploaded file under a generated ID, its SHA-256 digest, parsed preview, source metadata, validation report and immutable version entries. CSV/GeoJSON work with base dependencies; Excel, GeoTIFF and NetCDF readers are optional extras. CRS alignment cannot be inferred without a supplied reference grid. Model artifacts and evaluation reports persist locally through Joblib/JSON. Current training uses synthetic rule-generated labels; uploaded organiser datasets are not yet used by the trainer.

The supplemental agent specification calls for modular deterministic agents using an in-process event interface first. The current event envelope carries event/incident IDs, type, producer, schema version, occurred/received times, provenance, payload, correlation and causation fields. Durable retries, idempotency, authenticated plan approval, task lifecycle and audit persistence remain future work. The offline field workflow and mobile client are deferred until the web-first core is functional.

## Persistence target
PostgreSQL/PostGIS is provisioned by Compose. Planned SQLAlchemy entities: incident, dataset, dataset version, observation, asset, road, water source, resource, assignment, simulation run, scenario, model version, agent run/event, response plan/task, approval, alert, recommendation and audit event. Schema migrations and RBAC are not implemented in this foundation.

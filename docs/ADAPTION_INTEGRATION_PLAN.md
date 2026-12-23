# Adaption Labs Integration Plan

Official platform: https://adaptionlabs.ai/app  
Official documentation: https://docs.adaptionlabs.ai/  
Official Python SDK: `pip install adaption` (supports sync `Adaption` and async `AsyncAdaption`)

## 1. Documented Capabilities Verified Against Official Docs
Based on `https://docs.adaptionlabs.ai/` (verified 2026-12-23):
- **Authentication:** API key created under Settings → API keys, passed via environment variable `ADAPTION_API_KEY`.
- **Adaptive Data (`/api/v1/datasets`):**
  - `POST /api/v1/datasets` — create dataset
  - `GET /api/v1/datasets` — list datasets
  - `GET /api/v1/datasets/{dataset_id}` — get metadata
  - `GET /api/v1/datasets/{dataset_id}/status` — processing status
  - `GET /api/v1/datasets/{dataset_id}/download` — download processed dataset (e.g., Parquet)
  - `POST /api/v1/datasets/{dataset_id}/adapt` — Adaptive Data optimization
  - `POST /api/v1/datasets/{dataset_id}/augment` — curated pool augmentation
  - `POST /api/v1/datasets/{dataset_id}/translate` & `/localize` — multi-language adaptation
  - `GET /api/v1/datasets/{dataset_id}/evaluation` — dataset quality evaluation
  - `POST /api/v1/datasets/invent` — synthetic dataset invention (not used for physical truth)
- **AutoScientist (`/api/v1/autoscientist`):**
  - `GET /api/v1/autoscientist/models` — list supported base models
  - `POST /api/v1/autoscientist/recommend-hyperparams` — recommend defaults
  - `POST /api/v1/autoscientist` — launch iterative training loop
  - `GET /api/v1/autoscientist` — list experiments
  - `GET /api/v1/autoscientist/{experiment_id}` — experiment status & metrics
  - `POST /api/v1/autoscientist/{experiment_id}/cancel` — cancel run
  - `GET /api/v1/autoscientist/{experiment_id}/download` — stream best model archive (`.tgz`)
- **Inference:** `POST /api/v1/responses` (Responses API / `client.responses.create(...)`).

## 2. Strict Compatibility Boundary
Adaption's Adaptive Data and AutoScientist workflows target **text-based instruction/preference datasets and language model training**. Therefore:

| FIRELINE Task / Dataset | Destination | Rationale |
|---|---|---|
| `terrain.csv`, `weather.csv`, `thermal_packets.csv`, `weather_packets.csv` | **Local Python pipeline** | Numerical/spatial-temporal grids & sensor streams — unsupported in Adaptive Data. |
| `historical_transitions.csv`, `calibration_truth.csv` | **Local Python ML (`scikit-learn`)** | Tabular numerical binary classification requiring spatial/group CV and physical calibration. |
| Incident response decision-support QA pairs, safety-rule explanations, operator advisory briefs, conflict-resolution rationales | **Adaption Adaptive Data + AutoScientist** | Genuine text instruction/reasoning domain grounded in verified FIRELINE rules (`RULE-SAFE-01..04`) and real processed dataset metadata. |

## 3. Backend Integration Architecture
Created under `backend/app/`:
- `backend/app/services/adaption_client.py` — Thin wrapper supporting official `adaption` Python SDK when installed + direct `httpx` REST calls to documented `/api/v1/*` endpoints, with timeouts, bounded retries, structured error handling, and **zero secret leakage** (never logs `ADAPTION_API_KEY`).
- `backend/app/services/adaption_datasets.py` — Dataset compatibility validator (blocks raw numerical/geospatial/raster uploads), traceable JSONL builder (`data/adaption/fireline_decision_support.jsonl`), upload, adaptation, status, evaluation, and export orchestration.
- `backend/app/services/adaption_training.py` — Base-model inspection, hyperparameter recommendations, AutoScientist run submission, status refresh, cancellation, and artifact download to `backend/models/adaption/`.
- `backend/app/services/adaption_models.py` — Central Model Registry stored in SQLite (`LOCAL` and `ADAPTION` models), version tracking, metrics, artifact paths, compatibility status, explicit validation/approval workflow (never auto-replaces production model).
- `backend/app/schemas/adaption.py` — Strict Pydantic request/response contracts.
- `backend/app/api/adaption.py` — FastAPI router mounted at `/api/adaption/*` and `/api/models/*`.

## 4. Security & Offline Resilience
- Secret key read exclusively from `os.environ.get("ADAPTION_API_KEY")` (with placeholder only in `.env.example`, `.env` ignored by Git).
- If `ADAPTION_API_KEY` is missing or network is unavailable, endpoints return explicit `CONFIGURATION_REQUIRED` or `OFFLINE_DEGRADED` status — **never** fake experiment IDs, fake progress bars, or fake training success.
- Queued upload/training jobs persist locally in SQLite so offline operation never fails or blocks core 64×64 simulation or local ML inference.

## 5. UI Integration (`frontend/src/pages/AdaptionAI.tsx`)
Dedicated **Adaption AI** section in the sidebar showing:
- Live connection & configuration status (`CONNECTED`, `CONFIGURATION_REQUIRED`, `OFFLINE_DEGRADED`)
- Capability matrix & compatibility guard
- Eligible text datasets vs blocked numerical/geospatial datasets
- Dataset validation, upload, adapt, quality evaluation actions
- AutoScientist models, hyperparameter recommendations, experiment submission/refresh/download actions
- Central Model Registry (`LOCAL` + `ADAPTION`) with explicit human approval/deployment button
- Sync queue & error log

## 6. Known Execution Blocker (Honest Disclosure)
Inside this automated environment, `ADAPTION_API_KEY` is not set and outbound HTTPS is restricted. Therefore:
- Full production integration code, schemas, offline queue, traceable JSONL dataset, UI, and mocked tests will be implemented and verified here.
- Live cloud Adaptive Data / AutoScientist execution is honestly reported as **BLOCKED — requires user's `ADAPTION_API_KEY` and internet access**. Exact step-by-step instructions are documented in `docs/ADAPTION_INTEGRATION_GUIDE.md`.

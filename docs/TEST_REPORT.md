# Verification & Test Report (2026-12-23)

## 1. Backend Automated Test Suite (`pytest`)
Command:
```powershell
& "C:\Users\abish\AppData\Local\Programs\Python\Python311\python.exe" -m pytest -v backend/tests/test_fireline.py
```
Result: **`17 passed, 1 warning in 10.07s`** *(1 deprecation warning originates inside third-party `anyio`'s pytest plugin, not FIRELINE code).*

### Defect Found & Fixed During Testing
- **Initial run:** `14 passed, 3 failed` (`test_dijkstra_respects_closed_cells`, `test_hungarian_allocation_no_double_booking`, `test_controlled_comparison_identical_initial_conditions`).
- **Root cause:** `dijkstra_route()` in `backend/app/optimisation.py` omitted `heapq.heappush(pq, (nd, nr, nc))`, leaving all neighbor cells unreachable.
- **Fix:** Added `heapq.heappush(pq, (nd, nr, nc))` and re-ran `pytest` → **`17/17 PASSED`**.

### Test Distinction (Mocked vs Live)
- **REAL executed tests:** Data pipeline integrity, immutable raw files, ML scenario-grouped CV & holdout metrics, ML monotonicity, Blackout causal check & `CAL01` scores, 64×64 simulator reproducibility/suppression/firebreak, Dijkstra closure avoidance, Hungarian no-double-booking, controlled Baseline vs Optimised comparison, A1–A7, 5 Engines, 7 Agents & safety locks, Adaption compatibility guard, SQLite Model Registry approval gate, FastAPI REST endpoints & read-only `403`, idempotent UUID sync deduplication.
- **MOCKED tests (`httpx.MockTransport`):** Adaption cloud connection states (`INVALID_API_KEY`, `OFFLINE_DEGRADED`, `CONNECTED` dataset & base-model listing).
- **NOT EXECUTED (Blocked):** Live external Adaption Labs API calls — requires user-supplied `ADAPTION_API_KEY` and outbound network access.

## 2. Frontend TypeScript & Vite Production Build
Command:
```powershell
cd frontend; npm run build
```
Result: **`tsc -b && vite build` PASSED** (`✓ 2385 modules transformed`, `✓ built in 12.26s`, `dist/index.html`, `dist/assets/index-DYaXVtWm.js`).
- Zero TypeScript errors.
- Note: Vite emitted standard informational warning about single chunk > 500 kB (code-splitting optional improvement).

## 3. Data Pipeline & ML Scripts Executed
- `python -m backend.app.data_pipeline` → Exit 0, `complete64x64Alignment: true`, `1,770` exact dups removed.
- `python -m backend.app.ml.train_models` → Exit 0, `logistic_regression_calibrated` selected (`CV_AUC=0.8327`, `TEST_AUC=0.8240`, `Brier=0.1122`).
- `python -m backend.app.blackout` → Exit 0, `allCausalChecksPassed: true`, `CAL01 affected_now ROC-AUC=0.9277`, 10 blind forecast CSVs exported.

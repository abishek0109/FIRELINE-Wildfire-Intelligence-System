# FIRELINE verification report

Executed 20 December 2026 in the project workspace.

| Check | Result | Notes |
|---|---|---|
| Frontend simulation unit checks | PASS — 4 tests | Seed repeatability, 64×64 configuration, state advancement, and cell-area summary |
| Frontend production build | PASS | `tsc -b && vite build`; latest Vite build transformed 1,581 modules |
| Backend pytest checks | PASS — 23 tests | Includes complete registered-grid FireTwin execution with cached provenance, same-grid cached scenario comparison, rejection of incomplete cell coverage, persisted run list/detail/Afterburn APIs, computed alert feed and feasible resource proposals |
| Package audit | PASS — 0 reported vulnerabilities | `npm audit` after locked dependencies were installed |

The Python test run used `py -3.11` with `backend` inserted into the test process import path because the editable package is not installed in the current interpreter. The anyio pytest plugin emitted a compatibility deprecation warning; all 23 tests passed. Frontend verification passed with four Vitest tests and a Vite production build (1,581 modules). API-backed data ingestion, cached-grid simulation/comparison, run history, resource allocation, alerts and Afterburn were exercised in-process. Local HTTP smoke checks covered the Vite page, API health, resource roster and alert feed. PostgreSQL/PostGIS, browser automation and offline-browser behavior remain untested.

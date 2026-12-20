# FIRELINE verification report

Executed 20 December 2026 in the project workspace.

| Check | Result | Notes |
|---|---|---|
| Frontend simulation unit checks | PASS — 4 tests | Seed repeatability, 64×64 configuration, state advancement, and cell-area summary |
| Frontend production build | PASS | `tsc -b && vite build`; latest Vite build transformed 1,581 modules |
| Backend pytest checks | PASS — 19 tests | Synthetic repeatability/provenance, A1 quality flags, A2 separation, A4 uncertainty, A6 allocation, simulator repeatability/config and source-label guard, intervention barrier state, matched scenario comparison and source gate, API health/A1 response, API grid/provenance response, five engine facades, seven-agent safety block, dataset version/validation/upload API, three model training/evaluation/activation/inference |
| Package audit | PASS — 0 reported vulnerabilities | `npm audit` after locked dependencies were installed |

The Python test run used `py -3.11` with `backend` inserted into the test process import path because the editable package is not installed in the current interpreter. The anyio pytest plugin emitted a compatibility deprecation warning; all nineteen tests passed. The API was exercised in-process, not against PostgreSQL/PostGIS. There is no browser automation or end-to-end test yet.

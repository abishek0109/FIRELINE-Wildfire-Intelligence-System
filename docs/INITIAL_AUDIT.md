# Initial audit

## Repository and branch state

- Audited branch: `codex/repair-fireline`, created from `version-2`.
- Working tree was clean before audit; `main`, `version-1`, and `version-2` were preserved.
- `version-2` is the most complete implementation: it adds the 64x64 canonical grid adapter, dataset registry, run history, engine facades, coordination, synthetic ML training, alerts, and scenario comparison.
- Baseline verification: 23 backend tests pass, 4 frontend Vitest tests pass, and the production frontend build passes.

## Architecture findings

- React/Vite and FastAPI boundaries are intact.
- The backend owns simulation, assessment, model, dataset, resource, and coordination services.
- Browser-side grid stepping remains an offline demonstration, but it is not authoritative for saved backend runs.
- The Pydantic configuration correctly fixes grid size, resolution, and interval.
- Simulation is deterministic and source-labelled.

## Defects identified

1. The frontend coordination toast previously replaced successful coordination messages with a false “services are not implemented” statement. This has been corrected.
2. The PDF extraction dependency was not initially installed, which prevented the document extraction check; it is not a repository runtime dependency.
3. Backend tests require the backend package to be installed editable or the module path to be configured.
4. Real-time feeds, PostgreSQL integration, authentication, durable agent events, mobile capture, and offline synchronisation are not implemented.
5. The documented physics is illustrative and uncalibrated, not an operational wildfire model.
6. Asset, road, water, route, weather, and organiser datasets are absent or synthetic.

## Build and test inputs

- `npm test`
- `npm run build`
- `py -3.11 -m pytest -q`
- Both supplied requirement PDFs were extracted and reviewed.

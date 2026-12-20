# Phased implementation checklist

- [x] Phase 0: repository structure, initial schemas, API boundary, design baseline, traceability.
- [x] Phase 1 foundation: all 15 destinations, shared navigation, local grid visualization, responsive command shell.
- [ ] Phase 1 complete: MapLibre offline asset integration, complete backend integration and persisted actions. Backend simulation runs now have local JSON snapshots/history; production web shell and static assets are cached after a successful online visit.
- [x] Phase 2 foundation: reproducible synthetic grid, CSV/GeoJSON upload, local version registry, validation/preview, three synthetic-label models, grouped CV, held-out incident evaluation, saved artifacts and inference.
- [ ] Phase 2 complete: organiser field dictionary and source adapters, unit/CRS/time integration, training on organiser labels, independent real-data evaluation, richer synthetic incident/resource/infrastructure datasets. V2 now includes a strict canonical 64x64 CSV/GeoJSON grid adapter into FireTwin.
- [ ] Phase 3: validate scientific spread formulation, interventions, run history, calibration documentation. Current API has a deterministic uncalibrated grid runner and non-burnable-cell counterfactual barriers only.
- [x] Phase 4 foundation: A1-A7 assessment functions, five versioned engine facades, matched baseline/barrier comparison with capability/availability/cooldown/capacity matching.
- [ ] Phase 4 complete: calibrated interventions, travel/resource consumption and observed-outcome metrics.
- [ ] Phase 5: seven executable event-driven agents, conflict resolution, timeout/error behavior and human approvals.
- [ ] Phase 6 foundation: local resource proposal workflow, computed monitoring flags, saved-run Afterburn assessment and downloadable reports.
- [ ] Phase 6 complete: constrained optimizer with road/water models, dynamic adaptation, WebSocket updates and live alerts.
- [ ] Phase 7: auth/RBAC, migrations, offline/degraded-mode checks, automated tests and Windows run verification.
- [ ] Phase 8: organiser dataset adapters, schema reconciliation and independent re-evaluation.

Do not report a later phase as complete until its functions are implemented and verified.

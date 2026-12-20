# Bug register

| ID | Severity | Area | Finding | Status |
|---|---|---|---|---|
| BUG-001 | High | Multi-agent UI | Coordination success was overwritten by a false not-implemented toast | Fixed |
| BUG-002 | Medium | Backend setup | Backend tests fail without editable package installation | Documented setup |
| BUG-003 | Medium | PDF audit | No repository PDF text extraction dependency is declared | Use documented manual extraction; not runtime code |
| BUG-004 | High | Operational safety | UI incident and resources may be synthetic unless labels are read by the user | Protected by labels; remaining by-scope |
| BUG-005 | High | GIS | Uploaded CRS metadata is reported but coordinates are not reprojected | Explicitly rejected as GRID_INDEX_ONLY |
| BUG-006 | Medium | A3 | Arrival history is unavailable; only final perimeter/intensity is derived | Known limitation |
| BUG-007 | High | Database | Run history is JSON, not a shared transactional database | Known limitation |
| BUG-008 | High | Security | No authentication, RBAC, approval persistence, or audit enforcement | Known limitation |
| BUG-009 | High | Resource planning | No road graph, travel calculation, water logistics, or dispatch state | Known limitation |
| BUG-010 | High | ML | Synthetic labels only; no real-world accuracy claim | Protected by labels |

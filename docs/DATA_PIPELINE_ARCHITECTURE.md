# Data pipeline architecture

```mermaid
flowchart LR
  Provider[Public provider / operator download] --> Raw[Immutable datasets/raw]
  Raw --> Validate[Validation and source-specific processor]
  Validate --> Processed[Processed layers + provenance]
  Processed --> Catalog[Dataset catalog and quality status]
  Catalog --> Engines[FireSentinel / FireCast / FireGuard / FireTwin / FireShield]
  Catalog --> API[FastAPI catalog/status/jobs]
  API --> UI[Existing Dataset Management UI]
```

The pipeline is India scoped for FIRMS and provider data selection. `/api/v1/datasets/catalog` and `/status` expose the catalog. FIRMS acquisition is a FastAPI background job, partitioned by date, and retries are cache-aware. Job state is in-process; after API restart, inspect the durable catalog/raw files and submit again (existing partitions are skipped). The processor filters to India, validates essential fields, deduplicates, retains confidence and flags hotspot observations as unverified.

Other providers remain in explicit manual/authentication states until credentials or manual files exist. This implementation does not scrape protected portals, download large archives without an operator range, train on unavailable inputs, or connect unvalidated layers to engines. Future processors should preserve CRS/native resolution and include split manifests before model training. Current simulation and model demo remain visibly synthetic.

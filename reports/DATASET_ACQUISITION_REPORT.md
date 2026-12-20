# Dataset acquisition report

**Report generated:** 2026-12-20. The repository workspace had no acquired third-party raw datasets at implementation time. No external dataset is reported as successfully downloaded.

| Dataset | Result | Files / records | Blocker or next action |
|---|---|---:|---|
| NASA FIRMS | Connector implemented; acquisition not run | 0 / 0 | NASA MAP_KEY is not present in project configuration. Set `NASA_FIRMS_MAP_KEY`, then acquire bounded date ranges. |
| D-Fire | Not acquired | 0 / 0 | Review upstream download/licence; user supplied OneDrive link may need manual interaction. |
| FSI, ERA5, IMD, Sentinel-2, MCD64A1, DEM, forest cover, OSM, WorldPop | Not acquired | 0 / 0 | Authentication or manual provider download; follow the acquisition guide. |
| Synthetic firefighting scenario pack | Generated locally | 4 files; 36 resource rows, 10 scenarios | Clearly marked synthetic; fictional positions only. Reproduce with `py -3.11 -m fireline.synthetic_operational_data` from `backend/`. |

**External storage acquired:** 0 bytes. **External processed records:** 0. **Synthetic records generated:** 36 resource rows and 10 scenarios. **Models trained on real observations:** none. The existing synthetic demo models remain synthetic-only. No engine has new real-data inputs available. Catalog and resumable FIRMS connector are implemented; source-specific processors beyond FIRMS, real-data engine activation, image-model training and seven-module real-input assessment wiring remain incomplete. The generated acquisition catalog records precise statuses and updates after real acquisition.

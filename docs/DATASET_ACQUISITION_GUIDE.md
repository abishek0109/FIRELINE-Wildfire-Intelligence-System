# FIRELINE dataset acquisition guide

The backend owns `datasets/raw`, `datasets/processed`, `datasets/simulation`, and `datasets/manifests`. The generated `dataset_catalog.csv` and JSON catalog record status and provenance. No provider credentials belong in frontend settings or source control.

## NASA FIRMS (automatic, India bbox)

1. Request a free MAP_KEY at https://firms.modaps.eosdis.nasa.gov/api/map_key/.
2. Set `NASA_FIRMS_MAP_KEY` in the backend process environment (or an ignored local `.env` loaded by your deployment).
3. POST `/api/v1/datasets/acquire/firms` with `{"start":"2024-01-01","end":"2024-01-05"}`. The default sensors are VIIRS S-NPP, NOAA-20/21 and MODIS Aqua/Terra. You may pass a `sources` array.
4. Poll `/api/v1/datasets/jobs/{job_id}`. Requests are partitioned into five-day India bounding-box calls and cached by file; retrying a date range skips existing raw files.
5. POST `/api/v1/datasets/process/firms` to filter coordinates to India, normalize acquisition time to UTC, deduplicate detections and write `datasets/processed/fire_incidents/fire_incidents.csv`. Parquet is additionally emitted when pandas and a Parquet engine are installed.

FIRMS API keys and quotas are managed by NASA. Each row is a satellite hotspot detection, not a verified ignition or forest-fire incident. API reference: https://firms.modaps.eosdis.nasa.gov/api/area and https://firms.modaps.eosdis.nasa.gov/content/academy/data_api/firms_api_use.html.

## Synthetic response scenarios

Run `py -3.11 -m fireline.synthetic_operational_data` from `backend/` to reproduce the fictional resource inventory and ten scenario configurations in `datasets/simulation/`. Every row has `data_origin=synthetic` and `source_status=SIMULATED`. These positions are generated coordinates and are never real deployments.

## Manual and credentialed sources

Use the provider's own interface and permitted download options. Save original files without editing under `datasets/raw/<dataset-id>/`; keep provider readme/license/attribution files alongside them. Import spreadsheets and spatial files through the existing `/api/v1/datasets/upload` for local hashing and validation. For sources that need provider-specific transforms, retain raw originals and add a reproducible processor before marking them processed.

| Source | Required operator action |
|---|---|
| D-Fire | Inspect https://github.com/gaia-solutions-on-demand/DFireDataset and its download links; OneDrive/Kaggle access may require manual browser access. Preserve the authors' split and license metadata. |
| FSI fire records | Search the FSI archival/fire-point portals and download only files offered to the account. Protected endpoints are not scraped. |
| ERA5-Land | Create CDS account, configure CDS API credentials per https://cds.climate.copernicus.eu/how-to-api, then request hourly variables in year/month/spatial chunks. |
| IMD rainfall | Download available yearly NetCDF from https://imdpune.gov.in/cmpg/Griddata/Rainfall_25_NetCDF.html. |
| Sentinel-2 | Configure Copernicus Data Space access; query L2A scenes for selected areas/date ranges and cloud-mask before indices. |
| MODIS MCD64A1 | Configure NASA Earthdata Login and select India tiles/months. |
| DEM / forest cover / WorldPop | Select permitted India tiles or GIS products from catalog links; preserve source resolution/year. Do not vectorize a PDF map and call it source GIS. |
| OSM India | Download the Geofabrik PBF; retain ODbL attribution and extract only needed feature classes. |

The catalog intentionally marks inaccessible sources `AUTHENTICATION_REQUIRED` or `MANUAL_DOWNLOAD_REQUIRED`. Those states change only after real files are acquired and validated. See `DATASET_SCHEMA.md` for outputs and limitations.

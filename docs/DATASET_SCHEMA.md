# Dataset schemas

## Provenance catalog

`datasets/manifests/dataset_catalog.csv` (also JSON) includes dataset ID/name, provider, source URL, acquisition timestamp, observation period, spatial and temporal resolution, file format, license/attribution, relative file path, download and preprocessing states, engine mapping, file list, record count and notes. Unknown source metadata stays null. A downloaded/processed status requires files to exist; status is not a provider quality certification.

## FIRMS processed detections

`datasets/processed/fire_incidents/fire_incidents.csv` uses `latitude`, `longitude`, `acq_date`, `acq_time`, `satellite`, `instrument`, `confidence`, `bright_ti4`, `bright_ti5`, `frp`, `scan`, `track`, `daynight`, `version`, `observed_at_utc`, `source`, `observation_type`, and `verified_wildfire`. Original provider fields are preserved. `observation_type=satellite_hotspot` and `verified_wildfire=unknown` prevent conflating thermal detections with verified incidents. `observed_at_utc` is UTC; display layers may derive IST.

## Ingestion and future standardized layers

FSI adapter targets the requested `incident_id, latitude, longitude, detection_date, detection_time, state, district, sensor, confidence, incident_type, source, data_year` fields but should fill only columns present in provider records. ERA5/IMD, vegetation, terrain, burned-area, forest cover, population and OSM layer schemas are source-specific until real file readers are configured. Preserve CRS, native resolution, acquisition time, source identifier, nodata and units in sidecar/catalog metadata; do not resample and claim finer resolution.

`parquet` outputs are optional and are emitted only where pandas plus a Parquet engine are installed. CSV remains an honest portable output. Simulation records must include `data_origin=synthetic` and must not be treated as government asset positions.

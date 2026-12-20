# FIRELINE source catalog

The machine-readable catalog is created at `datasets/manifests/dataset_catalog.csv` on first catalog request. Statuses are factual local acquisition states, not claims of source availability.

| Dataset | Provider | Initial status | Intended engines |
|---|---|---|---|
| D-Fire | Dataset authors | MANUAL_DOWNLOAD_REQUIRED | FireSentinel |
| FIRMS hotspots | NASA LANCE | AUTHENTICATION_REQUIRED until key configured | FireSentinel, FireCast |
| Forest fire records | FSI | MANUAL_DOWNLOAD_REQUIRED | FireSentinel, FireCast |
| ERA5-Land | Copernicus CDS | AUTHENTICATION_REQUIRED | FireCast, FireTwin |
| Gridded rainfall | IMD | MANUAL_DOWNLOAD_REQUIRED | FireCast, FireTwin |
| Sentinel-2 L2A | Copernicus Data Space | AUTHENTICATION_REQUIRED | FireSentinel, FireGuard |
| MCD64A1 burned area | NASA LP DAAC | AUTHENTICATION_REQUIRED | FireTwin, FireCast |
| Copernicus DEM | Copernicus/AWS | NOT_STARTED | FireTwin, FireGuard |
| Forest cover | FSI / Bhuvan | MANUAL_DOWNLOAD_REQUIRED | FireGuard, FireCast |
| OSM India | Geofabrik | NOT_STARTED | FireGuard, FireShield |
| WorldPop | WorldPop | MANUAL_DOWNLOAD_REQUIRED | FireGuard, FireShield |
| Synthetic response scenarios | FIRELINE | NOT_STARTED | FireShield |

Source URLs and operator notes are in the generated catalog and `DATASET_ACQUISITION_GUIDE.md`. Follow each provider's terms and attribution requirements. NASA FIRMS API usage requires MAP_KEY; an HTTP success does not turn hotspot detections into confirmed fire reports.

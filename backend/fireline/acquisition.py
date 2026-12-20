"""India-focused external dataset catalog and resumable acquisition helpers.

Only FIRMS has an automatic connector here. Other sources remain explicitly
manual/authentication gated until their provider workflow is configured.
"""
from __future__ import annotations
import csv, io, json, os, time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "datasets"
MANIFESTS = DATA / "manifests"
CATALOG = MANIFESTS / "dataset_catalog.json"
CSV_CATALOG = MANIFESTS / "dataset_catalog.csv"
INDIA = "68,6,98,37"
SOURCES = [
 ("dfire","D-Fire","GitHub / dataset authors","https://github.com/gaia-solutions-on-demand/DFireDataset","MANUAL_DOWNLOAD_REQUIRED","FireSentinel","Image dataset; OneDrive/Kaggle alternatives may require manual access."),
 ("nasa_firms","NASA FIRMS","NASA LANCE FIRMS","https://firms.modaps.eosdis.nasa.gov/","AUTHENTICATION_REQUIRED","FireSentinel, FireCast","Requires FIRMS MAP_KEY in NASA_FIRMS_MAP_KEY."),
 ("fsi_fire","Forest Survey of India","FSI","https://fsiforestfire.gov.in/ArchivalData/Search","MANUAL_DOWNLOAD_REQUIRED","FireSentinel, FireCast","Download from portal where offered, then import CSV/XLSX/ZIP."),
 ("era5_land","ERA5-Land","Copernicus Climate Data Store","https://cds.climate.copernicus.eu/datasets/reanalysis-era5-land","AUTHENTICATION_REQUIRED","FireCast, FireTwin","Requires CDS account and API credentials; requests must be chunked."),
 ("imd_rainfall","IMD gridded rainfall","India Meteorological Department","https://imdpune.gov.in/cmpg/Griddata/Rainfall_25_NetCDF.html","MANUAL_DOWNLOAD_REQUIRED","FireCast, FireTwin","Download available yearly NetCDF files from IMD."),
 ("sentinel2","Sentinel-2 L2A","Copernicus Data Space","https://dataspace.copernicus.eu/browser/","AUTHENTICATION_REQUIRED","FireSentinel, FireGuard","CDSE account/API access needed; process selected areas to avoid India-wide bulk acquisition."),
 ("modis_burned_area","MODIS MCD64A1","NASA LP DAAC","https://www.earthdata.nasa.gov/data/catalog/lpcloud-mcd64a1-061","AUTHENTICATION_REQUIRED","FireTwin, FireCast","Earthdata Login required for many download paths."),
 ("copernicus_dem","Copernicus DEM GLO-30","Copernicus / AWS Registry","https://registry.opendata.aws/copernicus-dem/","NOT_STARTED","FireTwin, FireGuard","Public tiles; tile selection and storage are region-specific."),
 ("forest_cover","Indian forest cover","FSI / ISRO Bhuvan","https://www.fsi.moef.gov.in/isfr-2023.html","MANUAL_DOWNLOAD_REQUIRED","FireGuard, FireCast","Use permitted GIS downloads; report PDFs are not GIS rasters."),
 ("osm_india","OpenStreetMap India","Geofabrik","https://download.geofabrik.de/asia/india/","NOT_STARTED","FireGuard, FireShield","India extract; ODbL attribution required."),
 ("worldpop","WorldPop India population","WorldPop","https://hub.worldpop.org/geodata/summary?id=41746","MANUAL_DOWNLOAD_REQUIRED","FireGuard, FireShield","Select India raster/year and preserve source resolution."),
 ("firefighting_simulation","Synthetic response scenarios","FIRELINE","","NOT_STARTED","FireShield","Generated records are synthetic and never represent real deployments."),
]

def _read_catalog():
    if CATALOG.exists():
        try: return json.loads(CATALOG.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError): pass
    now=datetime.now(timezone.utc).isoformat()
    return {"items":[{"dataset_id":i,"dataset_name":n,"provider":p,"source_url":u,"download_date":None,"observation_start":None,"observation_end":None,"spatial_resolution":None,"temporal_resolution":None,"file_format":None,"license":None,"attribution":p,"file_path":None,"download_status":s,"preprocessing_status":"NOT_STARTED","engine":e,"notes":d,"updated_at":now,"files":[],"record_count":None} for i,n,p,u,s,e,d in SOURCES]}

def _save_catalog(cat):
    MANIFESTS.mkdir(parents=True, exist_ok=True)
    CATALOG.write_text(json.dumps(cat,indent=2),encoding="utf-8")
    fields=["dataset_id","dataset_name","provider","source_url","download_date","observation_start","observation_end","spatial_resolution","temporal_resolution","file_format","license","attribution","file_path","download_status","preprocessing_status","engine","notes","updated_at","files","record_count"]
    with CSV_CATALOG.open("w",newline="",encoding="utf-8-sig") as f:
        w=csv.DictWriter(f,fieldnames=fields);w.writeheader()
        for item in cat["items"]: w.writerow({k:json.dumps(item.get(k),ensure_ascii=False) if isinstance(item.get(k),(list,dict)) else item.get(k) for k in fields})

def catalog():
    result=_read_catalog()
    simulation=DATA/"simulation"
    synthetic_files=[p for p in simulation.glob("*") if p.is_file()] if simulation.exists() else []
    if synthetic_files:
        item=next(x for x in result["items"] if x["dataset_id"]=="firefighting_simulation")
        item.update(download_status="PROCESSED",preprocessing_status="PROCESSED",file_path="datasets/simulation",files=[str(p.relative_to(ROOT)) for p in synthetic_files],record_count=None,updated_at=datetime.now(timezone.utc).isoformat(),notes="Generated reproducibly by FIRELINE; all records are synthetic and fictional.")
    _save_catalog(result); return result

def _fetch(url, timeout=45):
    req=Request(url,headers={"User-Agent":"FIRELINE-data-pipeline/1.0 (research; contact configured by operator)"})
    with urlopen(req,timeout=timeout) as response: return response.read()

def download_firms(start: str, end: str, sources: list[str]|None=None, timeout=45):
    key=os.getenv("NASA_FIRMS_MAP_KEY")
    if not key: raise ValueError("NASA_FIRMS_MAP_KEY is not configured. Request a free key at https://firms.modaps.eosdis.nasa.gov/api/map_key/ and set it in the backend environment.")
    begin=date.fromisoformat(start); finish=date.fromisoformat(end)
    if finish<begin: raise ValueError("end must be on or after start")
    if (finish-begin).days>366: raise ValueError("Request at most 367 days per job; split longer historical ranges into yearly jobs.")
    sources=sources or ["VIIRS_SNPP_SP","VIIRS_NOAA20_SP","VIIRS_NOAA21_SP","MODIS_SP","MODIS_AQUA_SP","MODIS_TERRA_SP"]
    raw=DATA/"raw"/"nasa_firms"; raw.mkdir(parents=True,exist_ok=True)
    files=[]; day=begin
    while day<=finish:
        count=min(5,(finish-day).days+1); datearg=day.isoformat()
        for source in sources:
            target=raw/f"{source}_{datearg}_{count}d_India.csv"
            if target.exists() and target.stat().st_size>20:
                files.append(str(target.relative_to(ROOT))); continue
            url=f"https://firms.modaps.eosdis.nasa.gov/api/area/csv/{key}/{source}/{INDIA}/{count}/{datearg}"
            last=None
            for attempt in range(3):
                try:
                    payload=_fetch(url,timeout)
                    text=payload.decode("utf-8-sig")
                    if not text.strip() or "latitude" not in text.splitlines()[0].lower(): raise ValueError(f"Unexpected FIRMS response for {source} {datearg}: {text[:200]}")
                    tmp=target.with_suffix(".part");tmp.write_bytes(payload);tmp.replace(target);files.append(str(target.relative_to(ROOT)));last=None;break
                except (HTTPError,URLError,TimeoutError,ValueError) as exc:
                    last=exc
                    if attempt<2: time.sleep(1.5*(attempt+1))
            if last: raise RuntimeError(f"FIRMS request failed for {source} {datearg}: {last}")
        day+=timedelta(days=count)
    cat=_read_catalog(); item=next(x for x in cat["items"] if x["dataset_id"]=="nasa_firms")
    item.update(download_status="DOWNLOADED",download_date=datetime.now(timezone.utc).isoformat(),observation_start=start,observation_end=end,file_format="CSV",files=sorted(set(item.get("files",[])+files)),file_path="datasets/raw/nasa_firms",notes="Satellite hotspots; detections are not verified wildfire incidents.",updated_at=datetime.now(timezone.utc).isoformat())
    _save_catalog(cat); return {"dataset_id":"nasa_firms","download_status":item["download_status"],"files":files,"file_count":len(files)}

def _inside_india(lat,lon): return 6<=lat<=37 and 68<=lon<=98

def process_firms():
    raw=DATA/"raw"/"nasa_firms"; files=sorted(raw.glob("*.csv")) if raw.exists() else []
    if not files: raise ValueError("No FIRMS raw CSV files found. Download or import data first.")
    required={"latitude","longitude","acq_date","acq_time","satellite","instrument","confidence","bright_ti4","bright_ti5","frp","scan","track","daynight","version"}
    unique={}; accepted=0
    for path in files:
        with path.open(encoding="utf-8-sig",newline="") as f:
            reader=csv.DictReader(f)
            if not reader.fieldnames or not {"latitude","longitude","acq_date"}.issubset(set(reader.fieldnames)): continue
            for row in reader:
                try: lat=float(row["latitude"]);lon=float(row["longitude"])
                except (TypeError,ValueError): continue
                if not _inside_india(lat,lon): continue
                try: dt=datetime.strptime(row["acq_date"]+row.get("acq_time","").zfill(4),"%Y-%m-%d%H%M").replace(tzinfo=timezone.utc)
                except ValueError: continue
                normalized={key:row.get(key) for key in required};normalized["latitude"]=lat;normalized["longitude"]=lon;normalized["observed_at_utc"]=dt.isoformat();normalized["source"]="NASA FIRMS";normalized["observation_type"]="satellite_hotspot";normalized["verified_wildfire"]="unknown"
                ident=(round(lat,5),round(lon,5),dt.isoformat(),str(row.get("satellite")))
                unique[ident]=normalized;accepted+=1
    out=DATA/"processed"/"fire_incidents";out.mkdir(parents=True,exist_ok=True);target=out/"fire_incidents.csv"
    cols=["latitude","longitude","acq_date","acq_time","satellite","instrument","confidence","bright_ti4","bright_ti5","frp","scan","track","daynight","version","observed_at_utc","source","observation_type","verified_wildfire"]
    with target.open("w",newline="",encoding="utf-8") as f:
        w=csv.DictWriter(f,fieldnames=cols);w.writeheader();w.writerows(sorted(unique.values(),key=lambda r:r["observed_at_utc"]))
    parquet=None
    try:
        import pandas as pd
        parquet_path=target.with_suffix(".parquet");pd.read_csv(target).to_parquet(parquet_path,index=False);parquet=str(parquet_path.relative_to(ROOT))
    except (ImportError,ValueError,ModuleNotFoundError): pass
    cat=_read_catalog();item=next(x for x in cat["items"] if x["dataset_id"]=="nasa_firms")
    item.update(preprocessing_status="PROCESSED",record_count=len(unique),processed_file=parquet or str(target.relative_to(ROOT)),updated_at=datetime.now(timezone.utc).isoformat());_save_catalog(cat)
    return {"rows":len(unique),"duplicates_removed":max(0,accepted-len(unique)),"files_processed":len(files),"csv":str(target.relative_to(ROOT)),"parquet":parquet,"note":"Hotspot detections are not confirmed wildfire incidents; date/time normalized to UTC."}

def status():
    cat=catalog(); items=cat["items"]
    return {"items":items,"summary":{"total":len(items),"processed":sum(x["preprocessing_status"]=="PROCESSED" for x in items),"downloaded":sum(x["download_status"] in ("DOWNLOADED","PARTIALLY_DOWNLOADED","VALIDATED","PROCESSED") for x in items),"authentication_required":sum(x["download_status"]=="AUTHENTICATION_REQUIRED" for x in items),"manual_required":sum(x["download_status"]=="MANUAL_DOWNLOAD_REQUIRED" for x in items)}}

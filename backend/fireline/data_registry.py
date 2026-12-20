"""Local, versioned dataset registry with explicit validation/provenance."""
from __future__ import annotations
import csv
import hashlib
import io
import json
import math
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from threading import RLock

ROOT=Path(__file__).resolve().parents[2]
DATA_HOME=ROOT/"data"
UPLOAD_HOME=DATA_HOME/"uploads"
REGISTRY_FILE=DATA_HOME/"registry"/"datasets.json"
LOCK=RLock()
MAX_BYTES=25*1024*1024
SUPPORTED={".csv",".xlsx",".geojson",".json",".tif",".tiff",".nc",".netcdf"}
RANGES={"temperature_c":(-40,60),"wind_speed_mps":(0,60),"wind_speed_kmh":(0,250),"relative_humidity_pct":(0,100),"fuel_moisture":(0,1),"slope_deg":(0,90),"elevation_m":(-500,9000),"fuel_load_kg_m2":(0,100)}

def _now(): return datetime.now(timezone.utc).isoformat()
def _read_registry()->dict:
    if not REGISTRY_FILE.exists(): return {"datasets":[]}
    return json.loads(REGISTRY_FILE.read_text(encoding="utf-8"))
def _write_registry(value:dict):
    REGISTRY_FILE.parent.mkdir(parents=True,exist_ok=True)
    temp=REGISTRY_FILE.with_suffix(".tmp");temp.write_text(json.dumps(value,indent=2),encoding="utf-8");temp.replace(REGISTRY_FILE)

def _parse_file(ext:str, content:bytes)->tuple[list[dict],dict]:
    if ext==".csv":
        text=content.decode("utf-8-sig")
        reader=csv.DictReader(io.StringIO(text))
        if not reader.fieldnames: raise ValueError("CSV must include a header row")
        return list(reader),{"format":"CSV","columns":reader.fieldnames}
    if ext in (".json",".geojson"):
        data=json.loads(content)
        if data.get("type")!="FeatureCollection" or not isinstance(data.get("features"),list): raise ValueError("GeoJSON must be a FeatureCollection")
        rows=[]
        for idx,feature in enumerate(data["features"]):
            props=dict(feature.get("properties") or {})
            props["feature_id"]=feature.get("id",props.get("id",idx))
            props["geometry_type"]=(feature.get("geometry") or {}).get("type")
            props["geometry"]=(feature.get("geometry") or {}).get("coordinates")
            rows.append(props)
        return rows,{"format":"GeoJSON","columns":sorted({k for row in rows for k in row}),"crs":data.get("crs")}
    if ext==".xlsx":
        try: from openpyxl import load_workbook
        except ImportError as exc: raise ValueError("Excel support requires the optional openpyxl dependency") from exc
        workbook=load_workbook(io.BytesIO(content),read_only=True,data_only=True)
        sheet=workbook.active; values=sheet.iter_rows(values_only=True)
        headers=next(values,None)
        if not headers: raise ValueError("Excel workbook must include a header row")
        names=[str(v).strip() if v is not None else "" for v in headers]
        rows=[dict(zip(names,row)) for row in values]
        return rows,{"format":"Excel","sheet":sheet.title,"columns":names}
    if ext in (".tif",".tiff"):
        try: import rasterio
        except ImportError as exc: raise ValueError("GeoTIFF support requires the optional rasterio dependency") from exc
        with rasterio.MemoryFile(content) as mem:
            with mem.open() as raster:
                band=raster.read(1,masked=True); rows=[]
                for y in range(raster.height):
                    for x in range(raster.width):
                        if band.mask[y,x]: continue
                        px,py=raster.xy(y,x)
                        rows.append({"cell_x":x,"cell_y":y,"value":float(band[y,x]),"x":px,"y":py})
                return rows,{"format":"GeoTIFF","width":raster.width,"height":raster.height,"crs":str(raster.crs) if raster.crs else None,"transform":list(raster.transform),"nodata":raster.nodata,"band":1}
    if ext in (".nc",".netcdf"):
        try: import xarray as xr
        except ImportError as exc: raise ValueError("NetCDF support requires the optional xarray dependency") from exc
        with xr.open_dataset(io.BytesIO(content)) as dataset:
            variables={}
            for name,var in dataset.data_vars.items():
                if var.ndim>=2:
                    values=var.squeeze().values
                    if getattr(values,"ndim",0)==2: variables[name]=values.tolist()
            if not variables: raise ValueError("NetCDF needs at least one two-dimensional data variable")
            first=next(iter(variables.values())); h=len(first); w=len(first[0]) if h else 0
            rows=[{"cell_x":x,"cell_y":y,**{name:values[y][x] for name,values in variables.items() if y<len(values) and x<len(values[y])}} for y in range(h) for x in range(w)]
            return rows,{"format":"NetCDF","dimensions":{k:int(v) for k,v in dataset.sizes.items()},"variables":list(variables),"crs":str(dataset.attrs.get("crs","UNKNOWN"))}
    raise ValueError(f"Unsupported dataset format: {ext}")

def validate_rows(rows:list[dict], metadata:dict)->dict:
    missing={}; out_of_range={}; duplicates=0; seen=set(); invalid_numeric={}
    for row in rows:
        normalized={str(k).strip().lower():v for k,v in row.items()}
        for key,value in normalized.items():
            if value is None or (isinstance(value,str) and not value.strip()): missing[key]=missing.get(key,0)+1
            if key in RANGES and value not in (None,""):
                try: number=float(value)
                except (TypeError,ValueError): invalid_numeric[key]=invalid_numeric.get(key,0)+1;continue
                if math.isnan(number): missing[key]=missing.get(key,0)+1;continue
                lo,hi=RANGES[key]
                if not lo<=number<=hi: out_of_range[key]=out_of_range.get(key,0)+1
        x=normalized.get("cell_x");y=normalized.get("cell_y")
        key=(x,y) if x not in (None,"") and y not in (None,"") else tuple(sorted((str(k),str(v)) for k,v in normalized.items()))
        if key in seen: duplicates+=1
        seen.add(key)
    crs=metadata.get("crs")
    alignment="UNKNOWN"
    if crs:
        serialized=json.dumps(crs).lower()
        alignment="GEOGRAPHIC_OR_PROJECTED_DECLARED" if "epsg" in serialized or "wgs" in serialized or "urn:" in serialized else "DECLARED_UNPARSED"
    return {"row_count":len(rows),"missing_by_field":missing,"duplicate_count":duplicates,"out_of_range_by_field":out_of_range,"non_numeric_by_field":invalid_numeric,"spatial_reference":alignment,"spatial_alignment":"UNAVAILABLE_WITHOUT_REFERENCE_GRID","temporal_coverage":"AVAILABLE" if any(k.lower() in ("observed_at","timestamp","datetime","time") for row in rows[:5] for k in row) else "UNAVAILABLE","units":"CHECKED_WHERE_FIELD_NAME_IS_CANONICAL","passed":bool(rows) and not missing and not duplicates and not out_of_range and not invalid_numeric,"warnings":["Missing cells are counted; required-column rules depend on the organiser data dictionary.","Spatial alignment requires an authoritative reference grid.","Freshness cannot be established without trusted observation timestamps and policy."]}

def ingest_dataset(filename:str,content:bytes,source_type:str="UPLOADED",source_id:str|None=None)->dict:
    if len(content)>MAX_BYTES: raise ValueError(f"File exceeds {MAX_BYTES//(1024*1024)} MB limit")
    original=Path(filename).name
    ext=Path(original).suffix.lower()
    if ext not in SUPPORTED: raise ValueError(f"Unsupported format: {ext or 'no extension'}")
    sha=hashlib.sha256(content).hexdigest()
    rows,format_meta=_parse_file(ext,content)
    validation=validate_rows(rows,format_meta)
    identity=re.sub(r"[^a-z0-9]+","-",Path(original).stem.lower()).strip("-") or "dataset"
    with LOCK:
        registry=_read_registry()
        item=next((d for d in registry["datasets"] if d["identity"]==identity),None)
        if item is None:
            item={"dataset_id":str(uuid.uuid4()),"identity":identity,"name":original,"versions":[]}
            registry["datasets"].append(item)
        version=f"v{len(item['versions'])+1}"
        stored_name=f"{item['dataset_id']}-{version}{ext}"
        UPLOAD_HOME.mkdir(parents=True,exist_ok=True)
        path=UPLOAD_HOME/stored_name;path.write_bytes(content)
        declared_statuses={str(row.get("source_status", "")).strip().upper() for row in rows if row.get("source_status") not in (None, "")}
        data_status="SIMULATED" if source_type.strip().upper()=="SIMULATED" or declared_statuses=={"SIMULATED"} else "CACHED"
        entry={"version":version,"file_name":original,"stored_file":stored_name,"sha256":sha,"bytes":len(content),"format":format_meta,"row_count":len(rows),"preview":rows[:10],"source_id":source_id or str(uuid.uuid4()),"source_type":source_type,"status":data_status,"received_at":_now(),"observed_at":None,"quality_status":"VALID" if validation["passed"] else "REVIEW_REQUIRED","validation":validation}
        item["versions"].append(entry);item["updated_at"]=_now();_write_registry(registry)
    return {"dataset_id":item["dataset_id"],**entry}

def list_datasets()->list[dict]:
    with LOCK:
        return [{"dataset_id":d["dataset_id"],"name":d["name"],"version_count":len(d["versions"]),"latest":d["versions"][-1] if d["versions"] else None} for d in _read_registry()["datasets"]]

def get_dataset(dataset_id:str)->dict|None:
    with LOCK:
        return next((d for d in _read_registry()["datasets"] if d["dataset_id"]==dataset_id),None)

def load_simulation_grid(dataset_id:str, version:str|None=None)->dict:
    """Load an explicitly gridded, complete 64x64 environment for FireTwin.

    CSV and GeoJSON cell tables are accepted only when they carry all canonical
    fields and all grid cells. This adapter does not reproject geographic data.
    """
    dataset=get_dataset(dataset_id)
    if dataset is None: raise ValueError("Dataset was not found in the local registry")
    versions=dataset.get("versions",[])
    selected=next((item for item in versions if item.get("version")==version),None) if version else (versions[-1] if versions else None)
    if selected is None: raise ValueError("Requested dataset version was not found")
    if selected.get("quality_status")!="VALID": raise ValueError("Dataset validation must pass before it can be used by the simulator")
    if selected.get("format",{}).get("format") not in ("CSV","GeoJSON"):
        raise ValueError("Simulation grid adapter currently accepts CSV or GeoJSON cell tables")
    path=UPLOAD_HOME/selected["stored_file"]
    if not path.is_file(): raise ValueError("Uploaded dataset file is missing from local storage")
    rows,_=_parse_file(path.suffix.lower(),path.read_bytes())
    aliases={"cell_x":("cell_x","grid_x","column","col","x_index"),"cell_y":("cell_y","grid_y","row","y_index"),"fuel_load_kg_m2":("fuel_load_kg_m2",),"fuel_moisture":("fuel_moisture",),"slope_deg":("slope_deg",),"aspect_deg":("aspect_deg",),"temperature_c":("temperature_c",),"relative_humidity_pct":("relative_humidity_pct",),"wind_speed_mps":("wind_speed_mps",),"wind_direction_deg":("wind_direction_deg",)}
    normalized=[]
    for row in rows:
        lower={str(k).strip().lower():v for k,v in row.items()}
        item={key:next((lower[name] for name in names if name in lower),None) for key,names in aliases.items()}
        normalized.append(item)
    required=tuple(aliases)
    missing=[key for key in required if any(row[key] in (None,"") for row in normalized)]
    if missing: raise ValueError("Simulation grid is missing required canonical fields: "+", ".join(missing))
    cells={}
    for row in normalized:
        try:
            x=float(row["cell_x"]); y=float(row["cell_y"])
            if not x.is_integer() or not y.is_integer(): raise ValueError
            x=int(x); y=int(y)
            values={key:float(row[key]) for key in required[2:]}
        except (TypeError,ValueError) as exc:
            raise ValueError("Simulation grid coordinates and environmental values must be numeric") from exc
        if not (0<=x<64 and 0<=y<64): raise ValueError("Simulation grid cell coordinates must be within 0..63")
        if (x,y) in cells: raise ValueError(f"Simulation grid has duplicate cell ({x}, {y})")
        if any(not math.isfinite(v) for v in values.values()): raise ValueError(f"Simulation grid cell ({x}, {y}) has a non-finite value")
        ranges={"fuel_load_kg_m2":(0,100),"fuel_moisture":(0,1),"slope_deg":(0,90),"aspect_deg":(0,360),"temperature_c":(-40,60),"relative_humidity_pct":(0,100),"wind_speed_mps":(0,60),"wind_direction_deg":(0,360)}
        for key,value in values.items():
            lo,hi=ranges[key]
            if not lo<=value<=hi: raise ValueError(f"{key} at cell ({x}, {y}) is outside its canonical range {lo}..{hi}")
        cells[(x,y)]=values
    if len(cells)!=4096:
        raise ValueError(f"Simulation grid must contain all 4096 unique cells; received {len(cells)}")
    import numpy as np
    fuel=np.zeros((64,64),dtype=np.float32); moisture=np.zeros_like(fuel); slope=np.zeros_like(fuel); aspect=np.zeros_like(fuel)
    weather_values={key:np.zeros((64,64),dtype=np.float64) for key in required[6:]}
    for (x,y),values in cells.items():
        fuel[y,x]=min(1.0,values["fuel_load_kg_m2"]/2.5)
        moisture[y,x]=values["fuel_moisture"]
        slope[y,x]=values["slope_deg"]*(.5/90.0)
        aspect[y,x]=math.radians(values["aspect_deg"])
        for key in weather_values: weather_values[key][y,x]=values[key]
    wind_dir=weather_values["wind_direction_deg"]
    direction=math.degrees(math.atan2(float(np.sin(np.radians(wind_dir)).mean()),float(np.cos(np.radians(wind_dir)).mean())))%360
    weather={"temperature_c":float(weather_values["temperature_c"].mean()),"relative_humidity":float(weather_values["relative_humidity_pct"].mean()),"wind_speed_mps":float(weather_values["wind_speed_mps"].mean()),"wind_direction_deg":direction}
    return {"fuel":fuel,"moisture":moisture,"slope":slope,"aspect":aspect,"weather":weather,"source_status":selected["status"],"provenance":{"dataset_id":dataset_id,"dataset_name":dataset["name"],"version":selected["version"],"source_id":selected["source_id"],"source_type":selected["source_type"],"source_status":selected["status"],"sha256":selected["sha256"],"received_at":selected["received_at"],"format":selected["format"].get("format"),"spatial_alignment":"GRID_INDEX_ONLY_REFERENCE_CRS_NOT_VERIFIED","weather_aggregation":"CELL_MEAN_CIRCULAR_MEAN_DIRECTION"}}

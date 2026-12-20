"""Durable local simulation run snapshots for offline-first development."""
from __future__ import annotations
from datetime import datetime, timezone
import json
from pathlib import Path
from threading import RLock
from uuid import uuid4

ROOT=Path(__file__).resolve().parents[2]
RUNS_HOME=ROOT/"data"/"runs"
INDEX_FILE=RUNS_HOME/"index.json"
LOCK=RLock()

def _read_index()->list[dict]:
    if not INDEX_FILE.exists(): return []
    return json.loads(INDEX_FILE.read_text(encoding="utf-8"))

def _write_json(path:Path,value:dict|list)->None:
    path.parent.mkdir(parents=True,exist_ok=True)
    temp=path.with_suffix(path.suffix+".tmp")
    temp.write_text(json.dumps(value,ensure_ascii=False,indent=2),encoding="utf-8")
    temp.replace(path)

def save_run(result:dict)->dict:
    run_id=str(uuid4())
    created_at=datetime.now(timezone.utc).isoformat()
    summary={"run_id":run_id,"created_at":created_at,"source_status":result["source_status"],"tick":result["tick"],"seed":result["config"]["seed"],"dataset_id":result.get("input_provenance",{}).get("dataset_id"),"dataset_version":result.get("input_provenance",{}).get("version"),"burned_area_ha":result["burned_area_ha"],"active_cells":result["active_cells"],"containment_time_minutes":result["containment_time_minutes"]}
    with LOCK:
        _write_json(RUNS_HOME/f"{run_id}.json",{"run_id":run_id,"created_at":created_at,"result":result})
        index=_read_index();index.append(summary);_write_json(INDEX_FILE,index)
    return {**summary,"result":result}

def list_runs(limit:int=50)->dict:
    if not 1<=limit<=200: raise ValueError("limit must be between 1 and 200")
    with LOCK:
        items=list(reversed(_read_index()))[:limit]
    return {"count":len(items),"items":items}

def get_run(run_id:str)->dict|None:
    if not run_id or any(ch not in "0123456789abcdef-" for ch in run_id.lower()): return None
    with LOCK:
        if not any(row.get("run_id")==run_id for row in _read_index()): return None
        path=RUNS_HOME/f"{run_id}.json"
        return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else None

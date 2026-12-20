"""Computed local monitoring flags; these are not live wildfire alerts."""
from __future__ import annotations
from datetime import datetime, timezone
from .data_registry import list_datasets
from .model_pipeline import list_models
from .run_history import list_runs

def current_alerts()->dict:
    alerts=[]
    recent=list_runs(1)["items"]
    models=list_models()
    datasets=list_datasets()
    if not recent:
        alerts.append({"alert_id":"NO_SAVED_SIMULATION","severity":"INFO","title":"No backend simulation run has been saved","source_status":"UNAVAILABLE","evidence":"Run a simulation from Fire Simulation to create a persisted result.","action":"Open Fire Simulation"})
    else:
        latest=recent[0]
        if latest["active_cells"]>0:
            alerts.append({"alert_id":"MODELED_ACTIVE_CELLS","severity":"WARNING","title":"Latest saved simulation ends with active fire cells","source_status":latest["source_status"],"evidence":f"{latest['active_cells']} active cells at step {latest['tick']}; {latest['burned_area_ha']} ha modeled burned area.","action":"Review saved run"})
    alerts.append({"alert_id":"LIVE_FEEDS_UNAVAILABLE","severity":"WARNING","title":"Live observation feeds are not connected","source_status":"UNAVAILABLE","evidence":"Weather, satellite and incident feeds have no configured adapters.","action":"Review dataset sources"})
    active_targets=set(models.get("active",{}))
    if not {"ignition_risk","propagation","vulnerability"}.issubset(active_targets):
        alerts.append({"alert_id":"MODEL_TARGETS_INCOMPLETE","severity":"CAUTION","title":"One or more prediction targets have no active model","source_status":"UNAVAILABLE","evidence":"Model availability is checked from the local model registry; synthetic scores are not field validation.","action":"Review Model Training"})
    review_count=sum(1 for dataset in datasets if dataset.get("latest",{}).get("quality_status")!="VALID")
    if review_count:
        alerts.append({"alert_id":"DATASET_REVIEW_REQUIRED","severity":"CAUTION","title":"Uploaded datasets need validation review","source_status":"CACHED","evidence":f"{review_count} latest dataset version(s) are not marked valid.","action":"Review Dataset Management"})
    rank={"CRITICAL":0,"WARNING":1,"CAUTION":2,"INFO":3}
    alerts.sort(key=lambda item:(rank[item["severity"]],item["alert_id"]))
    return {"generated_at":datetime.now(timezone.utc).isoformat(),"source_status":"SIMULATED","items":alerts,"limitations":["Flags are computed from local simulation, dataset and model registries only.","They are not current incident alerts or a substitute for official emergency notifications."]}

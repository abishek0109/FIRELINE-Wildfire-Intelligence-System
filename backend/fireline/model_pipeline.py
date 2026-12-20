"""Local incident-grouped synthetic ML training, evaluation and inference."""
from __future__ import annotations
import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from threading import RLock
import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import GridSearchCV, GroupKFold
from sklearn.metrics import (average_precision_score, brier_score_loss, confusion_matrix,
    f1_score, precision_score, recall_score, accuracy_score)
from .synthetic import generate_grid

ROOT=Path(__file__).resolve().parents[2]
MODEL_HOME=ROOT/"data"/"models"
REGISTRY_PATH=MODEL_HOME/"registry.json"
LOCK=RLock()
MODEL_FEATURES={
    "ignition_risk":["temperature_c","relative_humidity_pct","wind_speed_mps","vegetation_density","fuel_moisture","slope_deg","wind_alignment"],
    "fire_propagation":["wind_speed_mps","relative_humidity_pct","fuel_load_kg_m2","fuel_moisture","slope_deg","wind_alignment","neighbor_fire_fraction"],
    "landscape_vulnerability":["vegetation_density","fuel_load_kg_m2","slope_deg","asset_distance_cells","asset_consequence_score","relative_humidity_pct"]
}
MODEL_NAMES={"ignition_risk":"Ignition Risk Prediction","fire_propagation":"Fire Propagation Prediction","landscape_vulnerability":"Landscape Vulnerability"}

def _load_registry()->dict:
    if not REGISTRY_PATH.exists(): return {"versions":[],"active":{}}
    return json.loads(REGISTRY_PATH.read_text(encoding="utf-8"))
def _save_registry(registry:dict):
    MODEL_HOME.mkdir(parents=True,exist_ok=True)
    tmp=REGISTRY_PATH.with_suffix(".tmp");tmp.write_text(json.dumps(registry,indent=2),encoding="utf-8");tmp.replace(REGISTRY_PATH)

def _build_training_data(seed:int=2026,incident_count:int=20,cells_per_incident:int=128):
    rng=np.random.default_rng(seed); records=[]
    for incident in range(incident_count):
        incident_seed=seed+incident*7919
        grid=generate_grid(incident_seed)
        selected=rng.choice(len(grid),size=min(cells_per_incident,len(grid)),replace=False)
        asset_x=float(rng.integers(0,64));asset_y=float(rng.integers(0,64)); consequence=float(rng.choice([.35,.65,1.0]))
        incident_wind_direction=float(rng.uniform(0,360))
        for index in selected:
            row=grid[int(index)]; x=row["cell_x"]; y=row["cell_y"]
            alignment=float(rng.uniform(-1,1));neighbor=float(rng.beta(1.2,5.0))
            distance=float(np.hypot(x-asset_x,y-asset_y))
            rec={k:float(row[k]) for k in ("temperature_c","relative_humidity_pct","wind_speed_mps","vegetation_density","fuel_moisture","slope_deg","fuel_load_kg_m2")}
            rec.update({"wind_alignment":alignment,"neighbor_fire_fraction":neighbor,"asset_distance_cells":distance,"asset_consequence_score":consequence,"incident_group":f"incident-{incident:02d}","cell_x":x,"cell_y":y,"incident_wind_direction_deg":incident_wind_direction})
            dry=1-rec["relative_humidity_pct"]/100
            ignition_score=.28*((rec["temperature_c"]+10)/50)+.22*(rec["wind_speed_mps"]/15)+.22*rec["vegetation_density"]+.20*dry-.24*rec["fuel_moisture"]+.12*alignment
            propagation_score=.28*neighbor+.19*(rec["wind_speed_mps"]/15)+.2*rec["fuel_load_kg_m2"]/2.5+.14*max(0,alignment)+.12*(1-rec["fuel_moisture"])+.07*rec["slope_deg"]/90
            exposure=float(np.exp(-distance/24))
            vulnerability_score=.42*exposure+.29*consequence+.20*rec["fuel_load_kg_m2"]/2.5+.09*rec["vegetation_density"]
            rec["label_ignition_risk"]=int(ignition_score+rng.normal(0,.09)>.52)
            rec["label_fire_propagation"]=int(propagation_score+rng.normal(0,.1)>.39)
            rec["label_landscape_vulnerability"]=int(vulnerability_score+rng.normal(0,.08)>.48)
            rec["source_status"]="SIMULATED"
            records.append(rec)
    return records

def _metrics(y_true,y_prob)->dict:
    y_pred=(y_prob>=.5).astype(int)
    matrix=confusion_matrix(y_true,y_pred,labels=[0,1])
    tp=int(matrix[1,1]);fp=int(matrix[0,1]);fn=int(matrix[1,0])
    denom=tp+fp+fn
    return {"precision":float(precision_score(y_true,y_pred,zero_division=0)),"recall":float(recall_score(y_true,y_pred,zero_division=0)),"f1":float(f1_score(y_true,y_pred,zero_division=0)),"pr_auc_average_precision":float(average_precision_score(y_true,y_prob)),"brier_score":float(brier_score_loss(y_true,y_prob)),"confusion_matrix":{"labels":[0,1],"values":matrix.tolist()},"spatial_iou_sampled_cells":float(tp/denom) if denom else 0.,"spatial_f1_sampled_cells":float((2*tp)/(2*tp+fp+fn)) if (2*tp+fp+fn) else 0.,"sample_count":int(len(y_true)),"positive_count":int(np.sum(y_true))}

def train_synthetic_models(seed:int=2026,incident_count:int=20,cells_per_incident:int=128)->dict:
    if incident_count<12: raise ValueError("At least 12 independent synthetic incidents are required for train/validation/test and grouped CV")
    records=_build_training_data(seed,incident_count,cells_per_incident)
    # Incident groups are disjoint: 70% train, 15% validation, 15% final test.
    train_cut=int(incident_count*.70); val_cut=int(incident_count*.85)
    assignments={f"incident-{i:02d}":("train" if i<train_cut else "validation" if i<val_cut else "test") for i in range(incident_count)}
    group=np.asarray([r["incident_group"] for r in records])
    registry_items=[]; comparisons={}
    MODEL_HOME.mkdir(parents=True,exist_ok=True)
    for target,features in MODEL_FEATURES.items():
        X=np.asarray([[r[f] for f in features] for r in records],dtype=float)
        y=np.asarray([r[f"label_{target}"] for r in records],dtype=int)
        train_mask=np.asarray([assignments[g]=="train" for g in group]); val_mask=np.asarray([assignments[g]=="validation" for g in group]); test_mask=np.asarray([assignments[g]=="test" for g in group])
        if len(np.unique(y[train_mask]))<2 or len(np.unique(y[test_mask]))<2: raise ValueError(f"Generated {target} split does not contain both classes; change seed or incident count")
        train_groups=group[train_mask]; n_splits=min(3,len(np.unique(train_groups)))
        base=RandomForestClassifier(n_estimators=48,random_state=seed,class_weight="balanced",n_jobs=1)
        search=GridSearchCV(base,{"max_depth":[6,10],"min_samples_leaf":[2,6]},scoring="f1",cv=GroupKFold(n_splits=n_splits),n_jobs=1,refit=True)
        search.fit(X[train_mask],y[train_mask],groups=train_groups)
        model=search.best_estimator_
        val_probability=model.predict_proba(X[val_mask])[:,1]
        test_probability=model.predict_proba(X[test_mask])[:,1]
        model_id=str(uuid.uuid4()); version=f"v{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S')}-{model_id[:8]}"
        artifact=MODEL_HOME/f"{target}-{version}.joblib"
        joblib.dump({"model":model,"features":features,"target":target,"model_version":version,"seed":seed},artifact)
        report={"model_id":model_id,"model_version":version,"target":target,"name":MODEL_NAMES[target],"training_data_status":"SIMULATED","training_method":"RandomForestClassifier; grouped CV on incident IDs; validation selected only after fit; final test held out by incident","incident_group_split":{"train":sorted(set(group[train_mask])),"validation":sorted(set(group[val_mask])),"test":sorted(set(group[test_mask]))},"sample_counts":{"train":int(np.sum(train_mask)),"validation":int(np.sum(val_mask)),"test":int(np.sum(test_mask))},"features":features,"best_parameters":search.best_params_,"grouped_cv_f1":float(search.best_score_),"validation_metrics":_metrics(y[val_mask],val_probability),"independent_test_metrics":_metrics(y[test_mask],test_probability),"artifact":artifact.name,"status":"TRAINED_NOT_ACTIVATED","limitation":"Scores measure agreement with synthetic rule-generated labels only; they do not establish real-world predictive performance."}
        (MODEL_HOME/f"{target}-{version}-evaluation.json").write_text(json.dumps(report,indent=2),encoding="utf-8")
        registry_items.append(report);comparisons[target]=report["independent_test_metrics"]
    with LOCK:
        registry=_load_registry();registry["versions"].extend(registry_items);_save_registry(registry)
    return {"training_run_id":str(uuid.uuid4()),"status":"COMPLETED","data_status":"SIMULATED","models":registry_items,"comparison_on_held_out_synthetic_incidents":comparisons,"warning":"No metric in this report is evidence of real-world accuracy."}

def list_models()->dict:
    with LOCK: return _load_registry()

def activate_model(model_id:str)->dict:
    with LOCK:
        registry=_load_registry(); model=next((m for m in registry["versions"] if m["model_id"]==model_id),None)
        if model is None: raise ValueError("Model version was not found")
        for existing in registry["versions"]:
            if existing["target"]==model["target"] and existing.get("status")=="ACTIVE": existing["status"]="TRAINED_NOT_ACTIVATED"
        registry["active"][model["target"]]=model_id
        model["status"]="ACTIVE";_save_registry(registry)
        return {"model_id":model_id,"target":model["target"],"status":"ACTIVE","data_status":"SIMULATED"}

def predict(target:str,rows:list[dict],source_status:str="SIMULATED")->dict:
    if target not in MODEL_FEATURES: raise ValueError(f"Unknown prediction target: {target}")
    if source_status not in ("LIVE","CACHED","SIMULATED","UNAVAILABLE"): raise ValueError("source_status must be LIVE, CACHED, SIMULATED or UNAVAILABLE")
    with LOCK:
        registry=_load_registry();model_id=registry["active"].get(target)
        entry=next((m for m in registry["versions"] if m["model_id"]==model_id),None)
    if entry is None: raise ValueError(f"No active model for {target}")
    if not rows: raise ValueError("At least one feature row is required")
    loaded=joblib.load(MODEL_HOME/entry["artifact"]);features=loaded["features"]
    try: X=np.asarray([[float(row[name]) for name in features] for row in rows],dtype=float)
    except (KeyError,TypeError,ValueError) as exc: raise ValueError(f"Feature rows must contain numeric columns: {features}") from exc
    if not np.isfinite(X).all(): raise ValueError("Feature values must be finite")
    probabilities=loaded["model"].predict_proba(X)[:,1]
    return {"target":target,"model_version":entry["model_version"],"source_status":source_status,"prediction_status":"SIMULATED_MODEL_INFERENCE" if source_status=="SIMULATED" else source_status,"predictions":[{"probability":float(p),"label":int(p>=.5)} for p in probabilities],"real_world_accuracy_claim":False}

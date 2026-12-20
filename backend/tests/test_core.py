from fireline.synthetic import generate_grid
from fireline.assessments import a1_data_quality, a2_ignition_and_vulnerability, a4_uncertainty, a6_resource_capacity
from fireline.schemas import SimulationRequest
from fireline.simulation import run
from fastapi.testclient import TestClient
from fireline.main import app
from fireline.engines import run_engines
from fireline.orchestrator import run_coordination
from fireline import data_registry, model_pipeline
from fireline.scenarios import compare_scenarios
import pytest

def test_synthetic_grid_is_reproducible_and_labelled():
    a=generate_grid(10); b=generate_grid(10)
    assert a==b and len(a)==4096
    assert all(r["source_status"]=="SIMULATED" for r in a)

def test_a1_flags_missing_duplicates_and_bad_ranges():
    rows=[{"cell_x":1,"cell_y":1,"temperature":10},{"cell_x":1,"cell_y":1,"temperature":99}]
    result=a1_data_quality(rows,{"temperature":(-30,60),"humidity":(0,100)})
    assert result["duplicate_cell_count"]==1
    assert result["missing_by_field"]["humidity"]==2
    assert result["out_of_range_by_field"]["temperature"]==1
    assert not result["passed"]

def test_a2_keeps_exposure_separate_from_ignition_risk():
    result=a2_ignition_and_vulnerability(generate_grid(3),[{"id":"home-1","cell_x":20,"cell_y":20,"consequence":"HIGH"}])
    assert result["exposure_is_not_ignition_probability"]
    assert 0 <= result["cells"][0]["ignition_risk"] <= 1
    assert result["asset_exposure"][0]["consequence"]=="HIGH"

def test_resource_allocation_does_not_double_book():
    result=a6_resource_capacity([{"id":"crew-1","status":"AVAILABLE","capabilities":["handline"]}], [{"id":"t1","capabilities":["handline"]},{"id":"t2","capabilities":["handline"]}])
    assert len(result["assignments"])==1
    assert result["unmet_task_ids"]==["t2"]

def test_uncertainty_reduces_without_validation_and_freshness():
    result=a4_uncertainty("SIMULATED",.1,None,False)
    assert result["confidence_indicator"] < .5
    assert not result["is_operational_confidence"]

def test_simulator_obeys_configuration_and_repeats():
    request=SimulationRequest(steps=2)
    result=run(request)
    assert len(result.cells)==64 and len(result.cells[0])==64
    assert result==run(request)
    assert result.config.resolution_m==100 and result.config.interval_minutes==10

def test_synthetic_simulator_refuses_live_or_cached_label():
    with pytest.raises(ValueError,match="LIVE/CACHED simulation inputs"):
        run(SimulationRequest(source_status="CACHED"))
    response=TestClient(app).post("/api/v1/simulation/run",json={"source_status":"LIVE"})
    assert response.status_code==422

def test_containment_cells_are_explicit_nonburnable_and_repeatable():
    baseline=run(SimulationRequest(steps=8))
    barrier_request=SimulationRequest(steps=8,containment_cells=[(20,20),(21,20)])
    barrier=run(barrier_request)
    assert barrier==run(barrier_request)
    assert barrier.cells[20][20].state=="CONTAINED"
    assert barrier.cells[20][21].state=="CONTAINED"
    assert barrier.burned_area_ha<=baseline.burned_area_ha

def test_scenario_comparison_runs_matched_synthetic_counterfactuals():
    result=compare_scenarios(SimulationRequest(steps=12))
    assert result["status"]=="COMPLETED_SIMULATED_COUNTERFACTUAL"
    assert result["source_status"]==result["resource_source_status"]=="SIMULATED"
    assert result["matched_inputs"]["steps"]==12
    assert result["candidate_count_evaluated"]>0
    assert result["candidate"]["metrics"]["assigned_units"]>0
    assert result["candidate"]["metrics"]["burned_area_ha"]<result["baseline"]["metrics"]["burned_area_ha"]
    assert result["candidate"]["metrics"]["resource_consumption"]=="UNAVAILABLE"
    assert result["improvement"]["burned_area_delta_ha"]<0

def test_scenario_comparison_requires_simulated_inputs():
    with pytest.raises(ValueError,match="requires explicitly SIMULATED"):
        compare_scenarios(SimulationRequest(source_status="CACHED"))

def test_local_api_health_and_quality_contract():
    client=TestClient(app)
    assert client.get("/health").json()["data_status"]=="SIMULATED"
    quality=client.get("/api/v1/assessments/a1").json()
    assert quality["row_count"]==4096 and quality["passed"]

def test_simulation_api_returns_grid_and_provenance():
    response=TestClient(app).post("/api/v1/simulation/run",json={"steps":1})
    assert response.status_code==200
    payload=response.json()
    assert len(payload["cells"])==64 and len(payload["cells"][0])==64
    assert payload["source_status"]=="SIMULATED"

def test_five_engine_facades_return_versioned_results():
    result=run_engines(SimulationRequest(steps=1))
    assert {engine["engine"] for engine in result["engines"]}=={"FIRECAST","FIREGUARD","FIRESENTINEL","FIRETWIN","FIRESHIELD"}
    assert all(engine["engine_version"] for engine in result["engines"])

def test_seven_agents_publish_proposal_and_block_unverified_route():
    result=run_coordination("INC-1",[(2,2)],[ ],[{"id":"crew-1","status":"AVAILABLE","capabilities":["containment"]}],[{"id":"task-1","capabilities":["containment"],"priority":10,"route_verified":False}])
    assert len(result["agent_runs"])==7
    assert result["plan"]["approval_status"]=="PENDING_AUTHORISED_HUMAN"
    assert result["plan"]["safety_blocked"][0]["task_id"]=="task-1"
    assert result["plan"]["no_dispatch"] is True

def test_csv_upload_validation_provenance_and_versioning(tmp_path,monkeypatch):
    monkeypatch.setattr(data_registry,"UPLOAD_HOME",tmp_path/"uploads")
    monkeypatch.setattr(data_registry,"REGISTRY_FILE",tmp_path/"registry"/"datasets.json")
    content=b"cell_x,cell_y,temperature_c\n0,0,21\n1,0,23\n"
    first=data_registry.ingest_dataset("weather-grid.csv",content,"ORGANISER","weather")
    second=data_registry.ingest_dataset("weather-grid.csv",content,"ORGANISER","weather")
    assert first["version"]=="v1" and second["version"]=="v2"
    assert first["status"]=="CACHED" and first["validation"]["passed"]
    assert first["sha256"]==second["sha256"]
    assert len(data_registry.get_dataset(first["dataset_id"])["versions"])==2

def test_csv_upload_flags_missing_duplicate_and_out_of_range(tmp_path,monkeypatch):
    monkeypatch.setattr(data_registry,"UPLOAD_HOME",tmp_path/"uploads")
    monkeypatch.setattr(data_registry,"REGISTRY_FILE",tmp_path/"registry"/"datasets.json")
    content=b"cell_x,cell_y,temperature_c\n0,0,18\n0,0,99\n"
    result=data_registry.ingest_dataset("bad.csv",content)
    quality=result["validation"]
    assert not quality["passed"]
    assert quality["duplicate_count"]==1
    assert quality["out_of_range_by_field"]["temperature_c"]==1

def test_dataset_validation_treats_nan_as_missing_without_false_duplicate():
    rows=[{"cell_x":0,"cell_y":0,"temperature_c":"NaN"},{"cell_x":0,"cell_y":1,"temperature_c":"20"}]
    quality=data_registry.validate_rows(rows,{})
    assert quality["missing_by_field"]["temperature_c"]==1
    assert quality["duplicate_count"]==0
    assert not quality["passed"]

def test_dataset_multipart_api_persists_preview_and_quality(tmp_path,monkeypatch):
    monkeypatch.setattr(data_registry,"UPLOAD_HOME",tmp_path/"uploads")
    monkeypatch.setattr(data_registry,"REGISTRY_FILE",tmp_path/"registry"/"datasets.json")
    response=TestClient(app).post("/api/v1/datasets/upload?source_type=ORGANISER",files={"file":("core.csv",b"cell_x,cell_y,temperature_c\n0,0,20\n","text/csv")})
    assert response.status_code==200
    payload=response.json()
    assert payload["status"]=="CACHED" and payload["preview"][0]["temperature_c"]=="20"

def test_synthetic_model_training_holdout_registry_and_inference(tmp_path,monkeypatch):
    monkeypatch.setattr(model_pipeline,"MODEL_HOME",tmp_path/"models")
    monkeypatch.setattr(model_pipeline,"REGISTRY_PATH",tmp_path/"models"/"registry.json")
    result=model_pipeline.train_synthetic_models(seed=71,incident_count=20,cells_per_incident=64)
    assert result["status"]=="COMPLETED" and len(result["models"])==3
    for entry in result["models"]:
        assert set(entry["incident_group_split"]["train"]).isdisjoint(entry["incident_group_split"]["test"])
        assert "synthetic rule-generated labels" in entry["limitation"]
    ignition=next(m for m in result["models"] if m["target"]=="ignition_risk")
    client=TestClient(app)
    assert client.post(f"/api/v1/models/{ignition['model_id']}/activate").status_code==200
    row={"temperature_c":22,"relative_humidity_pct":35,"wind_speed_mps":5,"vegetation_density":.7,"fuel_moisture":.2,"slope_deg":12,"wind_alignment":.3}
    prediction=client.post("/api/v1/models/predict",json={"target":"ignition_risk","rows":[row],"source_status":"SIMULATED"}).json()
    assert prediction["model_version"]==ignition["model_version"]
    assert 0<=prediction["predictions"][0]["probability"]<=1
    assert prediction["real_world_accuracy_claim"] is False
    assert client.post("/api/v1/models/predict",json={"target":"ignition_risk","rows":[row],"source_status":"SIMULATED_LIVE"}).status_code==422

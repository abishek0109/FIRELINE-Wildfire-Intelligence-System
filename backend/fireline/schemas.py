from typing import Literal
from pydantic import BaseModel, Field

DataStatus = Literal["LIVE", "CACHED", "SIMULATED", "UNAVAILABLE"]

class GridConfig(BaseModel):
    size: Literal[64] = 64
    resolution_m: Literal[100] = 100
    interval_minutes: Literal[10] = 10
    seed: int = 2026

class Weather(BaseModel):
    wind_speed_mps: float = Field(5.0, ge=0, le=60)
    wind_direction_deg: float = Field(270, ge=0, le=360)
    temperature_c: float = Field(24, ge=-40, le=60)
    relative_humidity: float = Field(38, ge=0, le=100)

class SimulationRequest(BaseModel):
    config: GridConfig = GridConfig()
    weather: Weather = Weather()
    ignition: tuple[int, int] = (32, 32)
    steps: int = Field(1, ge=1, le=144)
    source_status: DataStatus = "SIMULATED"
    containment_cells: list[tuple[int,int]] = Field(default_factory=list)
    dataset_id: str | None = None
    dataset_version: str | None = None

class ScenarioCompareRequest(BaseModel):
    simulation: SimulationRequest = Field(default_factory=SimulationRequest)
    resources: list[dict] | None = None

class DatasetSummary(BaseModel):
    name: str
    kind: str
    status: DataStatus
    version: str
    validation: str

class CellOut(BaseModel):
    state: Literal["UNBURNED", "BURNING", "BURNED", "CONTAINED"]
    fuel_load: float
    fuel_moisture: float
    intensity: float
    spread_probability: float

class SimulationResult(BaseModel):
    config: GridConfig
    tick: int
    source_status: DataStatus
    cells: list[list[CellOut]]
    burned_area_ha: float
    active_cells: int
    containment_time_minutes: int | None
    weather_used: Weather
    input_provenance: dict
    assumptions: list[str]

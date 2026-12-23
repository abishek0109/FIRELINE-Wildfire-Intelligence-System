export type NavPageId =
  | 'command-center'
  | 'forestverse'
  | 'flamecast'
  | 'fire-simulation'
  | 'priority-iq'
  | 'blazenav'
  | 'aquaguard'
  | 'safeway'
  | 'firewall'
  | 'airwatch'
  | 'resq-ai'
  | 'why-ai'
  | 'alertx'
  | 'ai-agents'
  | 'response-plans'
  | 'scenario-analysis'
  | 'afterburn'
  | 'blackout-intel'
  | 'adaption-ai'
  | 'hybrid-sync'
  | 'data-management'
  | 'system-settings'

export type DataSourceStatus = 'LIVE' | 'CACHED' | 'SIMULATED' | 'UNAVAILABLE'

export type SyncState =
  | 'SAVED_LOCAL'
  | 'RADIO_CONFIRMED'
  | 'SATELLITE_SENT'
  | 'UPLOAD_PENDING'
  | 'UPLOAD_IN_PROGRESS'
  | 'SERVER_ACK'
  | 'SYNC_FAILED'

export type RiskLevel = 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL'

export type FireCellState = 0 | 1 | 2 | 3 // 0=unburned, 1=active fire, 2=recently burned, 3=contained/suppressed

export type FuelType =
  | 'SHOLA_FOREST'
  | 'EUCALYPTUS_PLANTATION'
  | 'MONTANE_GRASSLAND'
  | 'PINE_THICKET'
  | 'TEA_ESTATE'
  | 'SCRUB_MIXED'
  | 'WATER_BODY'
  | 'ROCK_BARREN'
  | 'SETTLEMENT'

export type ForestLayer =
  | 'terrain'
  | 'elevation'
  | 'slope'
  | 'vegetation'
  | 'fuel'
  | 'moisture'
  | 'wind'
  | 'weather'
  | 'ignition'
  | 'perimeter'
  | 'predicted'
  | 'resources'

export interface GridCell {
  row: number
  col: number
  lat: number
  lon: number
  elevationM: number
  slopeDeg: number
  aspectDeg: number
  vegetationDensity: number // 0..1
  fuelType: FuelType
  fuelLoad: number // 0..1
  moisture: number // 0..1
  windExposure: number // 0..1
  tempC: number
  humidityPct: number
  ignitionRisk: number // 0..1
  isRoad: boolean
  isWater: boolean
  isSettlement: boolean
  isProtectedZone: boolean
  dataSource: DataSourceStatus
  freshnessLabel: string
}

export interface Incident {
  id: string
  name: string
  sector: string
  locationLabel: string
  lat: number
  lon: number
  gridRow: number
  gridCol: number
  status: 'ACTIVE' | 'CONTAINING' | 'MONITORING' | 'CONTAINED'
  riskLevel: RiskLevel
  detectionSource: string
  lastObservation: string
  confidencePct: number
  freshnessLabel: string
  dataStatus: DataSourceStatus
  activeAreaHa: number
  predictedAreaHa: number
  perimeterKm: number
  windSpeedKmh: number
  windDirDeg: number
  humidityPct: number
  tempC: number
  fuelMoisturePct: number
  notes: string
  isSimulated: boolean
}

export interface ResponseUnit {
  id: string
  name: string
  type: 'ENGINE' | 'HAND_CREW' | 'TANKER' | 'DRONE_RECON' | 'RAPID_RESPONSE'
  status: 'AVAILABLE' | 'EN_ROUTE' | 'DEPLOYED' | 'STANDBY' | 'MAINTENANCE'
  assignedIncidentId: string | null
  lat: number
  lon: number
  gridRow: number
  gridCol: number
  personnelCount: number
  waterCapacityL: number
  waterRemainingL: number
  baseStation: string
  lastUpdate: string
  dataStatus: DataSourceStatus
}

export interface WaterSource {
  id: string
  name: string
  type: 'RESERVOIR' | 'CHECK_DAM' | 'STREAM_INTAKE' | 'STATIC_TANK' | 'LAKE'
  lat: number
  lon: number
  gridRow: number
  gridCol: number
  capacityKL: number
  availableKL: number
  estimatedDemandKL: number
  pumpRateLpm: number
  accessStatus: 'OPEN' | 'RESTRICTED' | 'LOW_LEVEL'
  refillOptions: string[]
  allocatedUnits: string[]
  lastVerified: string
  dataStatus: DataSourceStatus
}

export interface VulnerableAsset {
  id: string
  name: string
  category: 'SETTLEMENT' | 'INFRASTRUCTURE' | 'ROAD' | 'ECOLOGICAL' | 'UTILITY'
  lat: number
  lon: number
  gridRow: number
  gridCol: number
  populationEstimate?: number
  exposureLevel: RiskLevel
  arrivalEstimateMin: number | null
  vulnerabilityScore: number // 0..100
  priorityScore: number // 0..100
  priorityClass: 'P1_IMMEDIATE' | 'P2_URGENT' | 'P3_MONITOR' | 'P4_LOW'
  confidencePct: number
  protectionNotes: string
  dataStatus: DataSourceStatus
}

export interface RoadRoute {
  id: string
  name: string
  unitId: string
  targetLabel: string
  distanceKm: number
  estTimeMin: number
  feasibility: 'REVIEW_REQUIRED' | 'CONSTRAINED' | 'CLOSED' | 'ADVISORY_ONLY'
  safetyFlags: string[]
  closureReason?: string
  waypoints: Array<[number, number]>
  lastChecked: string
  dataStatus: DataSourceStatus
}

export interface AlertItem {
  id: string
  incidentId: string
  timestamp: string
  location: string
  category: 'FIRE_GROWTH' | 'WEATHER' | 'SAFETY' | 'EVACUATION_SUPPORT' | 'RESOURCE' | 'DATA_QUALITY'
  severity: 'CRITICAL' | 'HIGH' | 'WARNING' | 'INFO'
  source: string
  title: string
  message: string
  status: 'OPEN' | 'REVIEWED' | 'RESOLVED'
  acknowledged: boolean
  acknowledgedBy?: string
  acknowledgedAt?: string
  deliveryChannel: 'SIMULATED_LOCAL' | 'SERVER_ACK' | 'RADIO_CONFIRMED'
  dataStatus: DataSourceStatus
}

export type AgentStatus = 'Active' | 'Idle' | 'Processing' | 'Completed' | 'Degraded' | 'Unavailable'

export interface AgentFinding {
  id: string
  agentId: string
  agentName: string
  incidentId: string
  timestamp: string
  summary: string
  metrics: Record<string, string | number>
  recommendations: string[]
  constraintsTriggered: string[]
  confidencePct: number
  inputFreshness: string
  severity: RiskLevel
}

export interface AgentConflict {
  id: string
  title: string
  agentsInvolved: string[]
  description: string
  safetyRuleId: string
  resolutionRequirement: string
  resolved: boolean
  severity: 'HIGH' | 'MEDIUM'
}

export interface AgentState {
  id: string
  name: string
  shortName: string
  tier: 'CORE' | 'EXTENDED'
  responsibility: string
  currentTask: string
  status: AgentStatus
  lastExecution: string
  latestEvent: string
  inputFreshness: string
  outputSummary: string
  latestFinding: AgentFinding | null
}

export interface PlanAssignment {
  unitId: string
  unitName: string
  targetZone: string
  task: string
  waterSourceId?: string
  constraints: string[]
}

export interface PlanDecisionRecord {
  id: string
  planVersion: number
  user: string
  role: string
  timestamp: string
  decision: 'APPROVE' | 'MODIFY' | 'REJECT'
  comments: string
  syncState: SyncState
}

export interface ResponsePlan {
  id: string
  incidentId: string
  version: number
  createdAt: string
  status: 'PENDING_REVIEW' | 'APPROVED' | 'MODIFIED' | 'REJECTED'
  summary: string
  targetZones: string[]
  assignments: PlanAssignment[]
  agentFindingsSummary: string[]
  constraints: string[]
  conflicts: AgentConflict[]
  confidencePct: number
  assumptions: string[]
  decisionHistory: PlanDecisionRecord[]
  isSimulationOnly: true
}

export interface SimulationConfig {
  windSpeedKmh: number
  windDirDeg: number // meteorological blowing FROM or direction vector (0=N, 90=E, 180=S, 270=W)
  moisturePct: number
  fuelMultiplier: number
  tempC: number
  humidityPct: number
  suppressionStrength: number // 0..1 for optimised scenarios
  scenarioId: string
}

export interface SimulationStepSnapshot {
  step: number // 0..N, each step = 10 min
  elapsedMin: number
  activeCells: number
  burnedCells: number
  containedCells: number
  totalAffectedCells: number
  burnedAreaHa: number
  perimeterKm: number
}

export interface SimulationScenario {
  id: string
  name: string
  description: string
  ignitionRow: number
  ignitionCol: number
  config: Omit<SimulationConfig, 'scenarioId'>
}

export interface ScenarioComparisonResult {
  incidentId: string
  scenarioName: string
  generatedAt: string
  stepsSimulated: number
  initialConditions: Omit<SimulationConfig, 'scenarioId' | 'suppressionStrength'>
  baseline: {
    label: string
    burnedAreaHa: number
    containmentStep: number | null
    containmentTimeMin: number | null
    waterUsedKL: number
    travelDistanceKm: number
    resourcesUsed: number
    protectedAssetsCount: number
    totalAssetsCount: number
    protectionEffectivenessPct: number
    timeline: SimulationStepSnapshot[]
  }
  optimised: {
    label: string
    burnedAreaHa: number
    containmentStep: number | null
    containmentTimeMin: number | null
    waterUsedKL: number
    travelDistanceKm: number
    resourcesUsed: number
    protectedAssetsCount: number
    totalAssetsCount: number
    protectionEffectivenessPct: number
    timeline: SimulationStepSnapshot[]
  }
  deltas: {
    burnedAreaReductionPct: number
    containmentTimeSavedMin: number | null
    waterDeltaKL: number
    protectionGainPts: number
  }
}

export interface DatasetRecord {
  id: string
  name: string
  filename: string
  format: 'CSV' | 'JSON' | 'GEOTIFF_META'
  category: 'WEATHER' | 'FUEL' | 'TOPOGRAPHY' | 'INCIDENTS' | 'RESOURCES' | 'INFRASTRUCTURE'
  status: DataSourceStatus
  recordCount: number
  fileSizeKB: number
  uploadedAt: string
  timestampRange: string
  spatialCoverage: string
  freshnessLabel: string
  validation: {
    missingValues: number
    duplicateRecords: number
    unitWarnings: number
    schemaValid: boolean
    issues: string[]
  }
  previewRows?: Record<string, string | number | boolean | null>[]
}

export interface SystemEvent {
  id: string
  timestamp: string
  level: 'INFO' | 'WARN' | 'CRITICAL' | 'AUDIT'
  module: string
  message: string
  syncState: SyncState
}

export interface UserProfile {
  name: string
  role: 'Incident Commander' | 'Operations Officer' | 'Analyst (Read-Only)'
  badgeId: string
  canApprovePlans: boolean
  station: string
}

export interface SystemSettingsState {
  offlineModeForced: boolean
  onlineBasemapEnabled: boolean
  autoRunAgentsOnSim: boolean
  apiBaseUrl: string
  refreshIntervalSec: number
  activeUser: UserProfile
  unitSystem: 'METRIC'
  safetyLockEnabled: boolean
}

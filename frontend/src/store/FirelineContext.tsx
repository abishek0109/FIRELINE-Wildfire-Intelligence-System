import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  AgentConflict,
  AgentState,
  AlertItem,
  DatasetRecord,
  GridCell,
  Incident,
  NavPageId,
  PlanDecisionRecord,
  ResponsePlan,
  ResponseUnit,
  RoadRoute,
  ScenarioComparisonResult,
  SimulationConfig,
  SimulationStepSnapshot,
  SyncState,
  SystemEvent,
  SystemSettingsState,
  VulnerableAsset,
  WaterSource,
} from '../types/fireline'
import { getDemoLandscape } from '../engine/landscape'
import {
  advanceSimulationStep,
  createInitialSimulation,
  runForecastFromState,
  SimulationState,
} from '../engine/simulator'
import { DEMO_SCENARIOS, runScenarioComparison } from '../engine/scenarios'
import { createInitialAgents, runStructuredAgentCycle } from '../engine/agents'
import {
  DEMO_USERS,
  SEED_ALERTS,
  SEED_ASSETS,
  SEED_DATASETS,
  SEED_EVENTS,
  SEED_INCIDENTS,
  SEED_ROUTES,
  SEED_UNITS,
  SEED_WATER_SOURCES,
} from '../data/seedData'
import { checkBackendHealth, postAlertAck, postPlanDecision, uploadDatasetToBackend } from '../services/api'

const STORAGE_KEY = 'fireline_state_v2'

interface PersistedSlice {
  activePage: NavPageId
  selectedIncidentId: string
  alerts: AlertItem[]
  datasets: DatasetRecord[]
  events: SystemEvent[]
  plans: ResponsePlan[]
  settings: SystemSettingsState
  pendingSyncCount: number
}

function loadPersisted(): Partial<PersistedSlice> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    return JSON.parse(raw)
  } catch {
    return {}
  }
}

const DEFAULT_SETTINGS: SystemSettingsState = {
  offlineModeForced: true,
  onlineBasemapEnabled: false,
  autoRunAgentsOnSim: false,
  apiBaseUrl: 'http://127.0.0.1:8000',
  refreshIntervalSec: 15,
  activeUser: DEMO_USERS[0],
  unitSystem: 'METRIC',
  safetyLockEnabled: true,
}

export interface ForecastEnvelope {
  arrivalMap: Int16Array
  snapshots: SimulationStepSnapshot[]
  finalStates: Uint8Array
}

interface FirelineContextValue {
  // Navigation & Search
  activePage: NavPageId
  setActivePage: (page: NavPageId) => void
  globalSearch: string
  setGlobalSearch: (q: string) => void

  // Data collections
  landscape: GridCell[]
  incidents: Incident[]
  selectedIncidentId: string
  selectedIncident: Incident
  setSelectedIncidentId: (id: string) => void
  units: ResponseUnit[]
  waterSources: WaterSource[]
  assets: VulnerableAsset[]
  routes: RoadRoute[]
  alerts: AlertItem[]
  datasets: DatasetRecord[]
  events: SystemEvent[]

  // Selected grid cell (shared across Forestverse / FireSim)
  selectedCell: [number, number]
  setSelectedCell: (cell: [number, number]) => void

  // Simulation Engine
  simState: SimulationState
  simConfig: SimulationConfig
  setSimConfig: React.Dispatch<React.SetStateAction<SimulationConfig>>
  simRunning: boolean
  simSpeedMs: number
  setSimSpeedMs: (ms: number) => void
  startSim: () => void
  pauseSim: () => void
  resumeSim: () => void
  resetSim: (ignition?: [number, number]) => void
  stepSimForward: () => void
  selectScenario: (scenarioId: string) => void
  setIgnitionPoint: (row: number, col: number) => void

  // Forecast (derived from current simState + simConfig)
  forecast: ForecastEnvelope

  // Scenario Comparison
  comparisonScenarioId: string
  setComparisonScenarioId: (id: string) => void
  comparisonResult: ScenarioComparisonResult
  runComparisonForScenario: (id: string) => void

  // Multi-Agent & Response Plan
  agents: AgentState[]
  conflicts: AgentConflict[]
  plans: ResponsePlan[]
  activePlan: ResponsePlan | null
  runAgentsNow: () => void
  submitPlanDecision: (decision: 'APPROVE' | 'MODIFY' | 'REJECT', comments: string) => Promise<{ ok: boolean; error?: string }>

  // Alerts
  acknowledgeAlert: (alertId: string) => Promise<void>
  markAlertRadioConfirmed: (alertId: string) => void

  // Datasets
  uploadLocalDataset: (file: File) => Promise<DatasetRecord>

  // Connectivity & Offline
  backendConnected: boolean
  isOffline: boolean
  lastSyncCheck: string
  pendingSyncCount: number
  checkConnection: () => Promise<void>
  flushSyncQueue: () => Promise<void>

  // Settings & Audit
  settings: SystemSettingsState
  updateSettings: (patch: Partial<SystemSettingsState>) => void
  switchUser: (badgeId: string) => void
  resetDemoState: () => void
  addEvent: (level: SystemEvent['level'], module: string, message: string, syncState?: SyncState) => void
}

const FirelineContext = createContext<FirelineContextValue | null>(null)

export function FirelineProvider({ children }: { children: React.ReactNode }) {
  const persisted = useMemo(() => loadPersisted(), [])
  const landscape = useMemo(() => getDemoLandscape(), [])

  const [activePage, setActivePage] = useState<NavPageId>(persisted.activePage ?? 'command-center')
  const [globalSearch, setGlobalSearch] = useState('')
  const [incidents] = useState<Incident[]>(SEED_INCIDENTS)
  const [selectedIncidentId, setSelectedIncidentIdState] = useState<string>(
    persisted.selectedIncidentId ?? SEED_INCIDENTS[0].id
  )
  const [units] = useState<ResponseUnit[]>(SEED_UNITS)
  const [waterSources] = useState<WaterSource[]>(SEED_WATER_SOURCES)
  const [assets] = useState<VulnerableAsset[]>(SEED_ASSETS)
  const [routes] = useState<RoadRoute[]>(SEED_ROUTES)
  const [alerts, setAlerts] = useState<AlertItem[]>(persisted.alerts ?? SEED_ALERTS)
  const [datasets, setDatasets] = useState<DatasetRecord[]>(persisted.datasets ?? SEED_DATASETS)
  const [events, setEvents] = useState<SystemEvent[]>(persisted.events ?? SEED_EVENTS)
  const [settings, setSettings] = useState<SystemSettingsState>({
    ...DEFAULT_SETTINGS,
    ...(persisted.settings ?? {}),
  })
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(persisted.pendingSyncCount ?? 2)
  const [backendConnected, setBackendConnected] = useState(false)
  const [lastSyncCheck, setLastSyncCheck] = useState<string>(new Date().toISOString())

  const selectedIncident = useMemo(
    () => incidents.find((i) => i.id === selectedIncidentId) ?? incidents[0],
    [incidents, selectedIncidentId]
  )

  const [selectedCell, setSelectedCell] = useState<[number, number]>([
    selectedIncident.gridRow,
    selectedIncident.gridCol,
  ])

  const [simConfig, setSimConfig] = useState<SimulationConfig>({
    windSpeedKmh: selectedIncident.windSpeedKmh,
    windDirDeg: selectedIncident.windDirDeg,
    moisturePct: selectedIncident.fuelMoisturePct,
    fuelMultiplier: 1.12,
    tempC: selectedIncident.tempC,
    humidityPct: selectedIncident.humidityPct,
    suppressionStrength: 0,
    scenarioId: DEMO_SCENARIOS[0].id,
  })

  // Start with 3 elapsed steps so the Command Center & map immediately show a rich active fire perimeter
  const buildSeededSim = useCallback(
    (inc: Incident, cfg: SimulationConfig) => {
      let s = createInitialSimulation([[inc.gridRow, inc.gridCol]], landscape)
      for (let i = 0; i < 3; i++) {
        s = advanceSimulationStep(s, landscape, { ...cfg, suppressionStrength: 0 })
      }
      return s
    },
    [landscape]
  )

  const [simState, setSimState] = useState<SimulationState>(() =>
    buildSeededSim(selectedIncident, simConfig)
  )
  const [simRunning, setSimRunning] = useState(false)
  const [simSpeedMs, setSimSpeedMs] = useState(900)

  const forecast = useMemo<ForecastEnvelope>(
    () => runForecastFromState(simState, landscape, simConfig, 6),
    [simState, landscape, simConfig]
  )

  const [comparisonScenarioId, setComparisonScenarioId] = useState(DEMO_SCENARIOS[0].id)
  const [comparisonResult, setComparisonResult] = useState<ScenarioComparisonResult>(() =>
    runScenarioComparison(selectedIncident.id, DEMO_SCENARIOS[0], landscape, assets, 12)
  )

  const isOffline = settings.offlineModeForced || !backendConnected

  const [agents, setAgents] = useState<AgentState[]>(() => createInitialAgents(selectedIncident.id))
  const [conflicts, setConflicts] = useState<AgentConflict[]>([])
  const [plans, setPlans] = useState<ResponsePlan[]>(persisted.plans ?? [])

  const addEvent = useCallback(
    (level: SystemEvent['level'], module: string, message: string, syncState?: SyncState) => {
      const effectiveSync: SyncState = syncState ?? (backendConnected && !settings.offlineModeForced ? 'SERVER_ACK' : 'SAVED_LOCAL')
      const evt: SystemEvent = {
        id: `EVT-${Date.now().toString(36).slice(-5).toUpperCase()}`,
        timestamp: new Date().toISOString(),
        level,
        module,
        message,
        syncState: effectiveSync,
      }
      setEvents((prev) => [evt, ...prev].slice(0, 60))
      if (effectiveSync === 'SAVED_LOCAL' || effectiveSync === 'UPLOAD_PENDING') {
        setPendingSyncCount((c) => c + 1)
      }
    },
    [backendConnected, settings.offlineModeForced]
  )

  // Initial agent cycle so Command Center & Agent Control have structured data on load
  const initializedRef = useRef(false)
  useEffect(() => {
    if (initializedRef.current) return
    initializedRef.current = true
    const projected60 = forecast.snapshots[forecast.snapshots.length - 1]?.burnedAreaHa ?? selectedIncident.predictedAreaHa
    const out = runStructuredAgentCycle(
      {
        incident: selectedIncident,
        units,
        waterSources,
        assets,
        routes,
        alerts,
        predictedArea60MinHa: projected60,
        isOffline,
      },
      1
    )
    setAgents(out.agents)
    setConflicts(out.conflicts)
    setPlans((prev) => {
      if (prev.some((p) => p.incidentId === selectedIncident.id)) return prev
      return [out.proposedPlan, ...prev]
    })
  }, [alerts, assets, forecast.snapshots, isOffline, routes, selectedIncident, units, waterSources])

  // Persist key state to localStorage so refreshes preserve demo progress
  useEffect(() => {
    try {
      const slice: PersistedSlice = {
        activePage,
        selectedIncidentId,
        alerts,
        datasets,
        events,
        plans,
        settings,
        pendingSyncCount,
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(slice))
    } catch {
      // Ignore quota errors in restricted browsers
    }
  }, [activePage, alerts, datasets, events, pendingSyncCount, plans, selectedIncidentId, settings])

  const checkConnection = useCallback(async () => {
    if (settings.offlineModeForced) {
      setBackendConnected(false)
      setLastSyncCheck(new Date().toISOString())
      return
    }
    const res = await checkBackendHealth(settings.apiBaseUrl)
    setBackendConnected(res.reachable)
    setLastSyncCheck(new Date().toISOString())
  }, [settings.apiBaseUrl, settings.offlineModeForced])

  useEffect(() => {
    checkConnection()
    const id = window.setInterval(checkConnection, settings.refreshIntervalSec * 1000)
    return () => window.clearInterval(id)
  }, [checkConnection, settings.refreshIntervalSec])

  // Simulation playback loop
  useEffect(() => {
    if (!simRunning) return
    const timer = window.setInterval(() => {
      setSimState((prev) => {
        if (prev.step >= 36) {
          setSimRunning(false)
          return prev
        }
        return advanceSimulationStep(prev, landscape, simConfig)
      })
    }, simSpeedMs)
    return () => window.clearInterval(timer)
  }, [landscape, simConfig, simRunning, simSpeedMs])

  const setSelectedIncidentId = useCallback(
    (id: string) => {
      const inc = incidents.find((i) => i.id === id)
      if (!inc) return
      setSelectedIncidentIdState(id)
      setSimRunning(false)
      setSelectedCell([inc.gridRow, inc.gridCol])
      const nextCfg: SimulationConfig = {
        windSpeedKmh: inc.windSpeedKmh,
        windDirDeg: inc.windDirDeg,
        moisturePct: inc.fuelMoisturePct,
        fuelMultiplier: 1.12,
        tempC: inc.tempC,
        humidityPct: inc.humidityPct,
        suppressionStrength: 0,
        scenarioId: simConfig.scenarioId,
      }
      setSimConfig(nextCfg)
      setSimState(buildSeededSim(inc, nextCfg))
      addEvent('INFO', 'INCIDENT', `Switched active operational view to ${inc.id} (${inc.name}).`)
    },
    [addEvent, buildSeededSim, incidents, simConfig.scenarioId]
  )

  const startSim = useCallback(() => {
    setSimRunning(true)
    addEvent('INFO', 'FIRE_SIM', `Simulation started (wind ${simConfig.windSpeedKmh} km/h, moisture ${simConfig.moisturePct}%).`)
  }, [addEvent, simConfig.moisturePct, simConfig.windSpeedKmh])

  const pauseSim = useCallback(() => {
    setSimRunning(false)
    addEvent('INFO', 'FIRE_SIM', `Simulation paused at step ${simState.step} (+${simState.step * 10} min).`)
  }, [addEvent, simState.step])

  const resumeSim = useCallback(() => {
    setSimRunning(true)
  }, [])

  const resetSim = useCallback(
    (ignition?: [number, number]) => {
      setSimRunning(false)
      const pt = ignition ?? [selectedIncident.gridRow, selectedIncident.gridCol]
      setSimState(createInitialSimulation([pt], landscape))
      addEvent('INFO', 'FIRE_SIM', `Simulation reset at ignition cell (${pt[0]}, ${pt[1]}).`)
    },
    [addEvent, landscape, selectedIncident.gridCol, selectedIncident.gridRow]
  )

  const stepSimForward = useCallback(() => {
    setSimState((prev) => advanceSimulationStep(prev, landscape, simConfig))
  }, [landscape, simConfig])

  const setIgnitionPoint = useCallback(
    (row: number, col: number) => {
      setSimRunning(false)
      setSelectedCell([row, col])
      setSimState(createInitialSimulation([[row, col]], landscape))
      addEvent('INFO', 'FIRE_SIM', `Ignition origin set to grid cell (${row}, ${col}).`)
    },
    [addEvent, landscape]
  )

  const selectScenario = useCallback(
    (scenarioId: string) => {
      const scen = DEMO_SCENARIOS.find((s) => s.id === scenarioId)
      if (!scen) return
      setSimRunning(false)
      setSimConfig({ ...scen.config, scenarioId: scen.id })
      setSelectedCell([scen.ignitionRow, scen.ignitionCol])
      setSimState(createInitialSimulation([[scen.ignitionRow, scen.ignitionCol]], landscape))
      setComparisonScenarioId(scen.id)
      setComparisonResult(runScenarioComparison(selectedIncident.id, scen, landscape, assets, 12))
      addEvent('INFO', 'SCENARIO', `Loaded scenario "${scen.name}" (${scen.config.windSpeedKmh} km/h wind, ${scen.config.moisturePct}% moisture).`)
    },
    [addEvent, assets, landscape, selectedIncident.id]
  )

  const runComparisonForScenario = useCallback(
    (id: string) => {
      const scen = DEMO_SCENARIOS.find((s) => s.id === id) ?? DEMO_SCENARIOS[0]
      setComparisonScenarioId(scen.id)
      setComparisonResult(runScenarioComparison(selectedIncident.id, scen, landscape, assets, 12))
      addEvent('INFO', 'SCENARIO', `Completed Baseline vs Optimised comparison for "${scen.name}" (12 steps).`)
    },
    [addEvent, assets, landscape, selectedIncident.id]
  )

  const runAgentsNow = useCallback(() => {
    const projected60 = forecast.snapshots[forecast.snapshots.length - 1]?.burnedAreaHa ?? selectedIncident.predictedAreaHa
    const existingForInc = plans.filter((p) => p.incidentId === selectedIncident.id)
    const nextVersion = existingForInc.length > 0 ? Math.max(...existingForInc.map((p) => p.version)) + 1 : 1
    const out = runStructuredAgentCycle(
      {
        incident: {
          ...selectedIncident,
          windSpeedKmh: simConfig.windSpeedKmh,
          windDirDeg: simConfig.windDirDeg,
          fuelMoisturePct: simConfig.moisturePct,
          tempC: simConfig.tempC,
          humidityPct: simConfig.humidityPct,
        },
        units,
        waterSources,
        assets,
        routes,
        alerts,
        predictedArea60MinHa: projected60,
        isOffline,
      },
      nextVersion
    )
    setAgents(out.agents)
    setConflicts(out.conflicts)
    setPlans((prev) => [out.proposedPlan, ...prev])
    addEvent(
      'INFO',
      'AI_AGENTS',
      `Executed 7-agent structured cycle; generated Draft Plan v${nextVersion} with ${out.conflicts.length} conflict(s).`
    )
  }, [
    addEvent,
    alerts,
    assets,
    forecast.snapshots,
    isOffline,
    plans,
    routes,
    selectedIncident,
    simConfig,
    units,
    waterSources,
  ])

  const activePlan = useMemo(
    () => plans.find((p) => p.incidentId === selectedIncident.id) ?? plans[0] ?? null,
    [plans, selectedIncident.id]
  )

  const submitPlanDecision = useCallback(
    async (decision: 'APPROVE' | 'MODIFY' | 'REJECT', comments: string) => {
      if (!activePlan) return { ok: false, error: 'No active response plan selected.' }
      if (!settings.activeUser.canApprovePlans) {
        return {
          ok: false,
          error: `Role "${settings.activeUser.role}" is read-only and cannot authorise response plans.`,
        }
      }
      const ts = new Date().toISOString()
      let syncState: SyncState = 'SAVED_LOCAL'

      if (!isOffline) {
        const res = await postPlanDecision(settings.apiBaseUrl, {
          planId: activePlan.id,
          incidentId: activePlan.incidentId,
          planVersion: activePlan.version,
          user: settings.activeUser.name,
          role: settings.activeUser.role,
          decision,
          comments,
        })
        syncState = res.ok ? 'SERVER_ACK' : 'UPLOAD_PENDING'
      }

      const record: PlanDecisionRecord = {
        id: `DEC-${Date.now().toString(36).slice(-5).toUpperCase()}`,
        planVersion: activePlan.version,
        user: settings.activeUser.name,
        role: settings.activeUser.role,
        timestamp: ts,
        decision,
        comments: comments.trim() || `${decision} recorded via Command Approval Centre.`,
        syncState,
      }

      const statusMap = {
        APPROVE: 'APPROVED',
        MODIFY: 'MODIFIED',
        REJECT: 'REJECTED',
      } as const

      setPlans((prev) =>
        prev.map((p) =>
          p.id === activePlan.id
            ? {
                ...p,
                status: statusMap[decision],
                decisionHistory: [record, ...p.decisionHistory],
              }
            : p
        )
      )

      addEvent(
        'AUDIT',
        'APPROVAL_CENTRE',
        `${settings.activeUser.name} (${settings.activeUser.role}) marked ${activePlan.id} v${activePlan.version} as ${decision}. No real unit dispatched.`,
        syncState
      )

      return { ok: true }
    },
    [activePlan, addEvent, isOffline, settings.activeUser, settings.apiBaseUrl]
  )

  const acknowledgeAlert = useCallback(
    async (alertId: string) => {
      const target = alerts.find((a) => a.id === alertId)
      if (!target) return
      const ts = new Date().toISOString()
      let delivered: AlertItem['deliveryChannel'] = 'SIMULATED_LOCAL'
      if (!isOffline) {
        const ok = await postAlertAck(settings.apiBaseUrl, alertId, target.incidentId, settings.activeUser.name)
        if (ok) delivered = 'SERVER_ACK'
      }
      setAlerts((prev) =>
        prev.map((a) =>
          a.id === alertId
            ? {
                ...a,
                acknowledged: true,
                status: 'REVIEWED',
                acknowledgedBy: settings.activeUser.name,
                acknowledgedAt: ts,
                deliveryChannel: delivered,
              }
            : a
        )
      )
      addEvent(
        'AUDIT',
        'ALERTX',
        `Alert ${alertId} acknowledged by ${settings.activeUser.name} (${delivered === 'SERVER_ACK' ? 'server ack' : 'local simulated only'}).`,
        delivered === 'SERVER_ACK' ? 'SERVER_ACK' : 'SAVED_LOCAL'
      )
    },
    [addEvent, alerts, isOffline, settings.activeUser.name, settings.apiBaseUrl]
  )

  const markAlertRadioConfirmed = useCallback(
    (alertId: string) => {
      const ts = new Date().toISOString()
      setAlerts((prev) =>
        prev.map((a) =>
          a.id === alertId
            ? {
                ...a,
                acknowledged: true,
                status: 'REVIEWED',
                acknowledgedBy: settings.activeUser.name,
                acknowledgedAt: ts,
                deliveryChannel: 'RADIO_CONFIRMED',
              }
            : a
        )
      )
      addEvent('AUDIT', 'ALERTX', `Alert ${alertId} manually marked RADIO_CONFIRMED by ${settings.activeUser.name}.`, 'RADIO_CONFIRMED')
    },
    [addEvent, settings.activeUser.name]
  )

  const uploadLocalDataset = useCallback(
    async (file: File): Promise<DatasetRecord> => {
      // Attempt FastAPI upload if online, else parse & validate locally
      if (!isOffline) {
        const apiRes = await uploadDatasetToBackend(settings.apiBaseUrl, file)
        if (apiRes.ok && apiRes.dataset) {
          setDatasets((prev) => [apiRes.dataset!, ...prev])
          addEvent('INFO', 'DATA_MGMT', `Uploaded ${file.name} to FastAPI backend (${apiRes.dataset.recordCount} rows).`, 'SERVER_ACK')
          return apiRes.dataset
        }
      }

      const text = await file.text()
      const ext = file.name.split('.').pop()?.toLowerCase() ?? 'csv'
      let rows: Record<string, string | number | boolean | null>[] = []
      const issues: string[] = []
      let missingValues = 0
      let duplicateRecords = 0
      let unitWarnings = 0

      if (ext === 'json') {
        const parsed = JSON.parse(text)
        rows = Array.isArray(parsed) ? parsed : [parsed]
      } else {
        const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0)
        if (lines.length > 0) {
          const headers = lines[0].split(',').map((h) => h.trim())
          rows = lines.slice(1).map((line) => {
            const vals = line.split(',')
            const obj: Record<string, string | number | boolean | null> = {}
            headers.forEach((h, i) => {
              obj[h] = vals[i]?.trim() ?? ''
            })
            return obj
          })
        }
      }

      const seen = new Set<string>()
      for (const r of rows) {
        const sig = JSON.stringify(r)
        if (seen.has(sig)) duplicateRecords++
        seen.add(sig)
        Object.entries(r).forEach(([k, v]) => {
          if (v === null || v === undefined || String(v).trim() === '') missingValues++
          if (k.toLowerCase().includes('temp') && Number(v) > 65) unitWarnings++
        })
      }

      if (missingValues > 0) issues.push(`${missingValues} missing value(s) detected.`)
      if (duplicateRecords > 0) issues.push(`${duplicateRecords} duplicate record(s) detected.`)
      if (unitWarnings > 0) issues.push(`${unitWarnings} potential temperature unit warning(s) (> 65°C — check °F vs °C).`)

      const record: DatasetRecord = {
        id: `DS-${Date.now().toString(36).slice(-4).toUpperCase()}`,
        name: file.name.replace(/\.[^.]+$/, ''),
        filename: file.name,
        format: ext === 'json' ? 'JSON' : 'CSV',
        category: 'INCIDENTS',
        status: 'CACHED',
        recordCount: rows.length,
        fileSizeKB: Number((file.size / 1024).toFixed(1)),
        uploadedAt: new Date().toISOString(),
        timestampRange: 'User-uploaded local snapshot',
        spatialCoverage: 'Unverified — inspect CRS metadata',
        freshnessLabel: 'CACHED · Validated locally just now',
        validation: {
          missingValues,
          duplicateRecords,
          unitWarnings,
          schemaValid: missingValues === 0 && duplicateRecords === 0 && unitWarnings === 0,
          issues,
        },
        previewRows: rows.slice(0, 5),
      }

      setDatasets((prev) => [record, ...prev])
      addEvent('INFO', 'DATA_MGMT', `Validated ${file.name} locally (${rows.length} rows, ${missingValues} missing).`, 'SAVED_LOCAL')
      return record
    },
    [addEvent, isOffline, settings.apiBaseUrl]
  )

  const flushSyncQueue = useCallback(async () => {
    await checkConnection()
    if (!settings.offlineModeForced && backendConnected) {
      setPendingSyncCount(0)
      addEvent('INFO', 'SYNC', 'Pending local records checked against local FastAPI backend.', 'SERVER_ACK')
    } else {
      addEvent('WARN', 'SYNC', 'Cannot synchronise while offline or backend unreachable; records remain saved locally.', 'UPLOAD_PENDING')
    }
  }, [addEvent, backendConnected, checkConnection, settings.offlineModeForced])

  const updateSettings = useCallback((patch: Partial<SystemSettingsState>) => {
    setSettings((prev) => ({ ...prev, ...patch }))
  }, [])

  const switchUser = useCallback(
    (badgeId: string) => {
      const next = DEMO_USERS.find((u) => u.badgeId === badgeId)
      if (!next) return
      setSettings((prev) => ({ ...prev, activeUser: next }))
      addEvent('AUDIT', 'AUTH', `Active operator profile switched to ${next.name} (${next.role}).`, 'SAVED_LOCAL')
    },
    [addEvent]
  )

  const resetDemoState = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY)
    setAlerts(SEED_ALERTS)
    setDatasets(SEED_DATASETS)
    setEvents(SEED_EVENTS)
    setSettings(DEFAULT_SETTINGS)
    setPendingSyncCount(2)
    setSimRunning(false)
    setSimState(buildSeededSim(SEED_INCIDENTS[0], simConfig))
    addEvent('INFO', 'SYSTEM', 'Demo state reset to initial baseline dataset.', 'SAVED_LOCAL')
  }, [addEvent, buildSeededSim, simConfig])

  return (
    <FirelineContext.Provider
      value={{
        activePage,
        setActivePage,
        globalSearch,
        setGlobalSearch,
        landscape,
        incidents,
        selectedIncidentId,
        selectedIncident,
        setSelectedIncidentId,
        units,
        waterSources,
        assets,
        routes,
        alerts,
        datasets,
        events,
        selectedCell,
        setSelectedCell,
        simState,
        simConfig,
        setSimConfig,
        simRunning,
        simSpeedMs,
        setSimSpeedMs,
        startSim,
        pauseSim,
        resumeSim,
        resetSim,
        stepSimForward,
        selectScenario,
        setIgnitionPoint,
        forecast,
        comparisonScenarioId,
        setComparisonScenarioId,
        comparisonResult,
        runComparisonForScenario,
        agents,
        conflicts,
        plans,
        activePlan,
        runAgentsNow,
        submitPlanDecision,
        acknowledgeAlert,
        markAlertRadioConfirmed,
        uploadLocalDataset,
        backendConnected,
        isOffline,
        lastSyncCheck,
        pendingSyncCount,
        checkConnection,
        flushSyncQueue,
        settings,
        updateSettings,
        switchUser,
        resetDemoState,
        addEvent,
      }}
    >
      {children}
    </FirelineContext.Provider>
  )
}

export function useFireline() {
  const ctx = useContext(FirelineContext)
  if (!ctx) throw new Error('useFireline must be used inside FirelineProvider')
  return ctx
}

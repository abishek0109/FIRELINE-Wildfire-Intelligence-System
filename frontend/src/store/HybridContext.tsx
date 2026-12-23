import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useFireline } from './FirelineContext'
import {
  CachedMapSnapshot,
  canonicalJson,
  EvidenceRecord,
  FieldIncidentRecord,
  FieldUnitStatusRecord,
  generateUuid,
  getOrCreateDeviceIdentity,
  idbGetAll,
  idbGetMeta,
  idbPut,
  idbPutMany,
  idbSetMeta,
  LocalAuditEntry,
  OfflineAiPredictionLog,
  sha256Hex,
  SyncConflictRecord,
  SyncQueueItem,
} from '../services/localDb'
import {
  assessIncidentOnline,
  buildWsUrl,
  createAuthSessionApi,
  fetchHybridAiStatus,
  fetchRegisteredDevices,
  fetchServerAuditLogs,
  fetchServerConflicts,
  fetchServerFieldIncidents,
  fetchServerFieldUnits,
  fetchServerProtocols,
  fetchServerSyncStatus,
  probeBackendWithLatency,
  RegisteredDeviceInfo,
  registerDeviceApi,
  resolveServerConflict,
  sendDeviceHeartbeat,
} from '../services/hybridApi'
import { recoverInterruptedSyncItems, runSyncBatchCycle, SyncProgress, SyncRunSummary } from '../services/syncEngine'
import { predictOfflineSpread } from '../services/offlineMl'
import { CACHED_EMERGENCY_PROTOCOLS, EmergencyProtocol } from '../data/emergencyProtocols'
import { GRID_SIZE, SECTOR_BOUNDS, TOTAL_CELLS } from '../engine/landscape'
import processedResources from '../data/processedResources.json'

export type NetworkMode = 'ONLINE' | 'DEGRADED' | 'OFFLINE'

interface AuthSessionState {
  authenticated: boolean
  sessionToken: string | null
  expiresAt: string | null
  badgeId: string | null
  operatorName: string | null
  role: string | null
}

interface ReportIncidentInput {
  name: string
  sector: string
  status: FieldIncidentRecord['status']
  riskLevel: FieldIncidentRecord['riskLevel']
  lat: number | null
  lon: number | null
  gpsAccuracyM: number | null
  gpsSource: FieldIncidentRecord['gpsSource']
  gridRow: number
  gridCol: number
  detectionSource: string
  activeAreaHa: number
  notes: string
  runAiOnSave?: boolean
  fuelDensity?: number
  moisturePct?: number
  slopeDeg?: number
  windSpeedKmh?: number
}

interface HybridContextValue {
  ready: boolean
  browserOnline: boolean
  backendReachable: boolean
  backendLatencyMs: number | null
  networkMode: NetworkMode
  wsConnected: boolean
  deviceId: string
  deviceLabel: string
  deviceRegistered: boolean
  authSession: AuthSessionState
  autoSyncEnabled: boolean
  setAutoSyncEnabled: (v: boolean) => void

  // Sync state & metrics
  syncQueue: SyncQueueItem[]
  pendingCount: number
  syncingCount: number
  syncedCount: number
  failedCount: number
  conflictCount: number
  syncProgress: SyncProgress
  lastSuccessfulSyncAt: string | null
  lastSyncSummary: SyncRunSummary | null
  lastSyncError: string | null
  serverSyncStatus: Record<string, any> | null
  syncNow: (forceAllFailed?: boolean) => Promise<SyncRunSummary | null>
  retryQueueItem: (clientUuid: string) => Promise<void>
  probeNow: () => Promise<void>

  // Field data (local-first IndexedDB)
  fieldIncidents: FieldIncidentRecord[]
  evidenceRecords: EvidenceRecord[]
  unitStatuses: FieldUnitStatusRecord[]
  conflicts: SyncConflictRecord[]
  protocols: EmergencyProtocol[]
  cachedMaps: CachedMapSnapshot[]
  aiPredictions: OfflineAiPredictionLog[]
  auditLogs: LocalAuditEntry[]
  connectedDevices: RegisteredDeviceInfo[]
  hybridAiStatus: Record<string, any> | null

  // Operations
  reportFieldIncident: (input: ReportIncidentInput) => Promise<FieldIncidentRecord>
  updateFieldIncident: (id: string, patch: Partial<FieldIncidentRecord>) => Promise<FieldIncidentRecord | null>
  attachIncidentEvidence: (
    incidentId: string,
    file: File,
    caption: string,
    gps?: { lat: number | null; lon: number | null }
  ) => Promise<EvidenceRecord>
  updateUnitStatus: (
    unitId: string,
    patch: Partial<FieldUnitStatusRecord>
  ) => Promise<FieldUnitStatusRecord | null>
  runIncidentAiAssessment: (params: {
    incidentId?: string
    incidentName: string
    fuelDensity: number
    moisture: number
    slopeDeg: number
    windTowardTargetMs: number
    distanceM?: number
  }) => Promise<OfflineAiPredictionLog>
  resolveConflict: (
    conflictId: string,
    strategy: 'KEEP_SERVER' | 'ACCEPT_CLIENT' | 'MERGE',
    mergedPayload?: Record<string, any>
  ) => Promise<{ ok: boolean; error?: string }>
  cacheOperationalSnapshot: () => Promise<CachedMapSnapshot>
  authenticateOperator: (badgeId: string, passcode?: string) => Promise<{ ok: boolean; error?: string }>
  logoutOperator: () => void
  refreshControlRoom: () => Promise<void>
  setDeviceLabel: (label: string) => Promise<void>
}

const HybridContext = createContext<HybridContextValue | null>(null)

function buildSeedUnits(deviceId: string): FieldUnitStatusRecord[] {
  const raw = (processedResources as any)?.units ?? []
  const names: Record<string, { name: string; type: string; status: FieldUnitStatusRecord['status']; pers: number; wRem: number; wCap: number }> = {
    U1: { name: 'Nilgiri Engine 01', type: 'ENGINE', status: 'AVAILABLE', pers: 6, wRem: 4000, wCap: 4000 },
    U2: { name: 'Shola Hand Crew A', type: 'HAND_CREW', status: 'DEPLOYED', pers: 10, wRem: 400, wCap: 600 },
    U3: { name: 'Coonoor Water Tender', type: 'TANKER', status: 'EN_ROUTE', pers: 3, wRem: 9500, wCap: 12000 },
    U4: { name: 'Rapid Response Unit 04', type: 'RAPID_RESPONSE', status: 'STANDBY', pers: 4, wRem: 1500, wCap: 1500 },
    U5: { name: 'Highland Crew B', type: 'HAND_CREW', status: 'AVAILABLE', pers: 8, wRem: 500, wCap: 500 },
    U6: { name: 'Recon Drone Team 06', type: 'DRONE_RECON', status: 'DEPLOYED', pers: 2, wRem: 0, wCap: 0 },
  }
  const now = new Date().toISOString()
  return raw.map((u: any) => {
    const meta = names[u.unitId] ?? { name: u.unitId, type: 'HAND_CREW', status: 'AVAILABLE', pers: 4, wRem: 500, wCap: 500 }
    return {
      unitId: u.unitId,
      name: meta.name,
      unitType: meta.type,
      status: meta.status,
      personnelCount: meta.pers,
      waterRemainingL: meta.wRem,
      waterCapacityL: meta.wCap,
      assignedIncidentId: null,
      lat: null,
      lon: null,
      equipmentNotes: `Cached benchmark unit (${u.startCell})`,
      version: 1,
      updatedBy: 'Local Seed',
      deviceId,
      syncStatus: 'SYNCED' as const,
      updatedAt: now,
    }
  })
}

export function HybridProvider({ children }: { children: React.ReactNode }) {
  const { settings, addEvent } = useFireline()
  const baseUrl = settings.apiBaseUrl

  const [ready, setReady] = useState(false)
  const [browserOnline, setBrowserOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true))
  const [backendReachable, setBackendReachable] = useState(false)
  const [backendLatencyMs, setBackendLatencyMs] = useState<number | null>(null)
  const [wsConnected, setWsConnected] = useState(false)

  const [deviceId, setDeviceId] = useState('FIRELINE-DEV-INIT')
  const [deviceLabel, setDeviceLabelState] = useState('Field Terminal')
  const [deviceToken, setDeviceToken] = useState<string | null>(null)
  const [deviceRegistered, setDeviceRegistered] = useState(false)

  const [authSession, setAuthSession] = useState<AuthSessionState>({
    authenticated: false,
    sessionToken: null,
    expiresAt: null,
    badgeId: null,
    operatorName: null,
    role: null,
  })

  const [autoSyncEnabled, setAutoSyncEnabledState] = useState(true)
  const [syncQueue, setSyncQueue] = useState<SyncQueueItem[]>([])
  const [syncProgress, setSyncProgress] = useState<SyncProgress>({
    active: false,
    processed: 0,
    total: 0,
    pct: 0,
    currentLabel: '',
  })
  const [lastSuccessfulSyncAt, setLastSuccessfulSyncAt] = useState<string | null>(null)
  const [lastSyncSummary, setLastSyncSummary] = useState<SyncRunSummary | null>(null)
  const [lastSyncError, setLastSyncError] = useState<string | null>(null)
  const [serverSyncStatus, setServerSyncStatus] = useState<Record<string, any> | null>(null)

  const [fieldIncidents, setFieldIncidents] = useState<FieldIncidentRecord[]>([])
  const [evidenceRecords, setEvidenceRecords] = useState<EvidenceRecord[]>([])
  const [unitStatuses, setUnitStatuses] = useState<FieldUnitStatusRecord[]>([])
  const [conflicts, setConflicts] = useState<SyncConflictRecord[]>([])
  const [protocols, setProtocols] = useState<EmergencyProtocol[]>(CACHED_EMERGENCY_PROTOCOLS)
  const [cachedMaps, setCachedMaps] = useState<CachedMapSnapshot[]>([])
  const [aiPredictions, setAiPredictions] = useState<OfflineAiPredictionLog[]>([])
  const [auditLogs, setAuditLogs] = useState<LocalAuditEntry[]>([])
  const [connectedDevices, setConnectedDevices] = useState<RegisteredDeviceInfo[]>([])
  const [hybridAiStatus, setHybridAiStatus] = useState<Record<string, any> | null>(null)

  const syncInFlightRef = useRef(false)
  const wsRef = useRef<WebSocket | null>(null)

  const networkMode: NetworkMode = useMemo(() => {
    if (!browserOnline) return 'OFFLINE'
    if (settings.offlineModeForced || !backendReachable) return 'DEGRADED'
    return 'ONLINE'
  }, [browserOnline, backendReachable, settings.offlineModeForced])

  const appendLocalAudit = useCallback(
    async (
      level: LocalAuditEntry['level'],
      action: string,
      entityType: string,
      entityId: string,
      status: string,
      details: string,
      clientUuid?: string | null,
      checksumSha256?: string | null
    ) => {
      const entry: LocalAuditEntry = {
        id: generateUuid('aud'),
        level,
        actor: settings.activeUser.name,
        role: settings.activeUser.role,
        deviceId,
        action,
        entityType,
        entityId,
        clientUuid,
        status,
        details,
        checksumSha256,
        timestamp: new Date().toISOString(),
      }
      await idbPut('auditLogs', entry).catch(() => {})
      setAuditLogs((prev) => [entry, ...prev].slice(0, 120))
    },
    [deviceId, settings.activeUser.name, settings.activeUser.role]
  )

  const reloadLocalStores = useCallback(async () => {
    const [incs, evs, units, queue, confs, protos, maps, preds, logs] = await Promise.all([
      idbGetAll<FieldIncidentRecord>('incidents'),
      idbGetAll<EvidenceRecord>('evidence'),
      idbGetAll<FieldUnitStatusRecord>('units'),
      idbGetAll<SyncQueueItem>('syncQueue'),
      idbGetAll<SyncConflictRecord>('conflicts'),
      idbGetAll<EmergencyProtocol>('protocols'),
      idbGetAll<CachedMapSnapshot>('cachedMaps'),
      idbGetAll<OfflineAiPredictionLog>('aiPredictions'),
      idbGetAll<LocalAuditEntry>('auditLogs'),
    ])
    setFieldIncidents(incs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
    setEvidenceRecords(evs.sort((a, b) => b.capturedAt.localeCompare(a.capturedAt)))
    setUnitStatuses(units.sort((a, b) => a.unitId.localeCompare(b.unitId)))
    setSyncQueue(queue.sort((a, b) => b.deviceRecordedAt.localeCompare(a.deviceRecordedAt)))
    setConflicts(confs.sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
    if (protos.length > 0) setProtocols(protos)
    setCachedMaps(maps)
    setAiPredictions(preds.sort((a, b) => b.timestamp.localeCompare(a.timestamp)))
    setAuditLogs(logs.sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 120))
  }, [])

  // Initial hydration from IndexedDB (including recovery of interrupted SYNCING items)
  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const identity = await getOrCreateDeviceIdentity()
        const savedToken = await idbGetMeta<string>('deviceToken')
        const savedAuto = await idbGetMeta<boolean>('autoSyncEnabled')
        const savedLastSync = await idbGetMeta<string>('lastSuccessfulSyncAt')
        const savedSession = await idbGetMeta<AuthSessionState>('authSession')

        if (!active) return
        setDeviceId(identity.deviceId)
        setDeviceLabelState(identity.label)
        if (savedToken) {
          setDeviceToken(savedToken)
          setDeviceRegistered(true)
        }
        if (typeof savedAuto === 'boolean') setAutoSyncEnabledState(savedAuto)
        if (savedLastSync) setLastSuccessfulSyncAt(savedLastSync)
        if (savedSession?.sessionToken && savedSession.expiresAt && new Date(savedSession.expiresAt).getTime() > Date.now()) {
          setAuthSession(savedSession)
        }

        // Recover any interrupted syncs from prior crash/reload
        await recoverInterruptedSyncItems()

        // Seed cached emergency protocols & unit records if empty (offline-ready on first run!)
        const existingProtos = await idbGetAll<EmergencyProtocol>('protocols')
        if (existingProtos.length === 0) {
          await idbPutMany('protocols', CACHED_EMERGENCY_PROTOCOLS)
        }
        const existingUnits = await idbGetAll<FieldUnitStatusRecord>('units')
        if (existingUnits.length === 0) {
          await idbPutMany('units', buildSeedUnits(identity.deviceId))
        }
        const existingMaps = await idbGetAll<CachedMapSnapshot>('cachedMaps')
        if (existingMaps.length === 0) {
          const initialMap: CachedMapSnapshot = {
            id: 'map-nilgiris-64x64',
            name: 'Nilgiris 64×64 Processed Terrain & Ignition Grid',
            gridSize: GRID_SIZE,
            cellCount: TOTAL_CELLS,
            bounds: SECTOR_BOUNDS,
            cachedAt: new Date().toISOString(),
            source: 'Bundled processedTerrain.json (Offline Ready)',
            sizeKB: 158.1,
          }
          await idbPut('cachedMaps', initialMap)
        }

        await reloadLocalStores()
      } catch {
        // Fallback safely if IndexedDB is restricted
      } finally {
        if (active) setReady(true)
      }
    })()
    return () => {
      active = false
    }
  }, [reloadLocalStores])

  // Browser online/offline event listeners
  useEffect(() => {
    const onOnline = () => setBrowserOnline(true)
    const onOffline = () => {
      setBrowserOnline(false)
      setBackendReachable(false)
      setWsConnected(false)
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  const probeNow = useCallback(async () => {
    if (!browserOnline || settings.offlineModeForced) {
      setBackendReachable(false)
      setBackendLatencyMs(null)
      return
    }
    const probe = await probeBackendWithLatency(baseUrl)
    setBackendReachable(probe.reachable)
    setBackendLatencyMs(probe.latencyMs)
  }, [baseUrl, browserOnline, settings.offlineModeForced])

  // Poll backend health
  useEffect(() => {
    probeNow()
    const timer = window.setInterval(probeNow, 10000)
    return () => window.clearInterval(timer)
  }, [probeNow])

  // Register device automatically when online
  useEffect(() => {
    if (networkMode !== 'ONLINE' || !ready || deviceRegistered) return
    ;(async () => {
      const res = await registerDeviceApi(baseUrl, {
        deviceId,
        label: deviceLabel,
        operatorName: settings.activeUser.name,
        operatorBadgeId: settings.activeUser.badgeId,
        operatorRole: settings.activeUser.role,
      })
      if (res.ok && res.data) {
        setDeviceToken(res.data.deviceToken)
        setDeviceRegistered(true)
        await idbSetMeta('deviceToken', res.data.deviceToken).catch(() => {})
      }
    })()
  }, [baseUrl, deviceId, deviceLabel, deviceRegistered, networkMode, ready, settings.activeUser])

  const refreshControlRoom = useCallback(async () => {
    if (networkMode !== 'ONLINE') return
    const [devRes, incRes, unitRes, cnfRes, audRes, protoRes, statRes, aiRes] = await Promise.all([
      fetchRegisteredDevices(baseUrl),
      fetchServerFieldIncidents(baseUrl),
      fetchServerFieldUnits(baseUrl),
      fetchServerConflicts(baseUrl),
      fetchServerAuditLogs(baseUrl, 80),
      fetchServerProtocols(baseUrl),
      fetchServerSyncStatus(baseUrl),
      fetchHybridAiStatus(baseUrl),
    ])

    if (devRes.ok && devRes.data) setConnectedDevices(devRes.data.items)
    if (statRes.ok && statRes.data) setServerSyncStatus(statRes.data)
    if (aiRes.ok && aiRes.data) setHybridAiStatus(aiRes.data)

    if (protoRes.ok && protoRes.data?.items?.length) {
      setProtocols(protoRes.data.items)
      await idbPutMany('protocols', protoRes.data.items).catch(() => {})
    }

    // Merge server incidents with unsynced local incidents (never overwrite pending local edits!)
    if (incRes.ok && incRes.data) {
      const localIncs = await idbGetAll<FieldIncidentRecord>('incidents').catch(() => [] as FieldIncidentRecord[])
      const localMap = new Map(localIncs.map((i) => [i.id, i]))
      for (const sInc of incRes.data.items) {
        const loc = localMap.get(sInc.id)
        if (!loc || loc.syncStatus === 'SYNCED') {
          const merged: FieldIncidentRecord = { ...sInc, syncStatus: 'SYNCED' }
          await idbPut('incidents', merged).catch(() => {})
          localMap.set(merged.id, merged)
        }
      }
      setFieldIncidents(Array.from(localMap.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
    }

    if (unitRes.ok && unitRes.data) {
      const localUnits = await idbGetAll<FieldUnitStatusRecord>('units').catch(() => [] as FieldUnitStatusRecord[])
      const localMap = new Map(localUnits.map((u) => [u.unitId, u]))
      for (const su of unitRes.data.items) {
        const loc = localMap.get(su.unitId)
        if (!loc || loc.syncStatus === 'SYNCED') {
          const merged: FieldUnitStatusRecord = { ...su, syncStatus: 'SYNCED' }
          await idbPut('units', merged).catch(() => {})
          localMap.set(merged.unitId, merged)
        }
      }
      setUnitStatuses(Array.from(localMap.values()).sort((a, b) => a.unitId.localeCompare(b.unitId)))
    }

    if (cnfRes.ok && cnfRes.data) {
      setConflicts(cnfRes.data.items)
      await idbPutMany('conflicts', cnfRes.data.items).catch(() => {})
    }

    if (audRes.ok && audRes.data) {
      const localAuds = await idbGetAll<LocalAuditEntry>('auditLogs').catch(() => [] as LocalAuditEntry[])
      const byId = new Map<string, LocalAuditEntry>()
      for (const a of [...audRes.data.items, ...localAuds]) byId.set(a.id, a)
      setAuditLogs(
        Array.from(byId.values())
          .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
          .slice(0, 120)
      )
    }
  }, [baseUrl, networkMode])

  const syncNow = useCallback(
    async (forceAllFailed = false): Promise<SyncRunSummary | null> => {
      if (syncInFlightRef.current) return null
      if (networkMode !== 'ONLINE') {
        const err = !browserOnline
          ? 'Device is offline; records remain safely queued in IndexedDB.'
          : settings.offlineModeForced
            ? 'Force Offline Mode is active; turn it off to synchronize.'
            : 'Central FastAPI backend is unreachable; retry when link returns.'
        setLastSyncError(err)
        return null
      }

      syncInFlightRef.current = true
      setLastSyncError(null)
      try {
        const summary = await runSyncBatchCycle({
          baseUrl,
          deviceId,
          operatorName: settings.activeUser.name,
          operatorRole: settings.activeUser.role,
          sessionToken: authSession.sessionToken,
          deviceToken,
          forceAllFailed,
          onProgress: (p) => setSyncProgress(p),
          onItemSynced: async (item, serverRec) => {
            if (item.entityType === 'FIELD_INCIDENT' && serverRec) {
              await idbPut('incidents', { ...(serverRec as FieldIncidentRecord), syncStatus: 'SYNCED' })
            } else if (item.entityType === 'UNIT_STATUS' && serverRec) {
              await idbPut('units', { ...(serverRec as FieldUnitStatusRecord), syncStatus: 'SYNCED' })
            } else if (item.entityType === 'EVIDENCE' && serverRec) {
              const allEvs = await idbGetAll<EvidenceRecord>('evidence')
              const match = allEvs.find((e) => e.clientUuid === item.clientUuid)
              if (match) {
                await idbPut('evidence', {
                  ...match,
                  syncStatus: 'SYNCED',
                  url: serverRec.url,
                  serverReceivedAt: serverRec.serverReceivedAt,
                })
              }
            }
          },
          onConflict: async (item, conflictId, serverRec, message) => {
            if (item.entityType === 'FIELD_INCIDENT') {
              const allIncs = await idbGetAll<FieldIncidentRecord>('incidents')
              const match = allIncs.find((i) => i.id === item.entityId)
              if (match) await idbPut('incidents', { ...match, syncStatus: 'CONFLICT' })
            } else if (item.entityType === 'UNIT_STATUS') {
              const allUnits = await idbGetAll<FieldUnitStatusRecord>('units')
              const match = allUnits.find((u) => u.unitId === item.entityId)
              if (match) await idbPut('units', { ...match, syncStatus: 'CONFLICT' })
            }
            const cnf: SyncConflictRecord = {
              id: conflictId,
              entityType: item.entityType,
              entityId: item.entityId,
              clientUuid: item.clientUuid,
              deviceId,
              baseVersion: item.baseVersion,
              serverVersion: serverRec?.version ?? null,
              clientTimestamp: item.deviceRecordedAt,
              serverTimestamp: serverRec?.updatedAt ?? new Date().toISOString(),
              clientPayload: item.payload,
              serverPayload: serverRec ?? {},
              reason: message ?? 'Version mismatch detected on central server.',
              status: 'OPEN',
              createdAt: new Date().toISOString(),
            }
            await idbPut('conflicts', cnf)
          },
        })

        setLastSyncSummary(summary)
        if (summary.synced > 0 || summary.duplicates > 0) {
          setLastSuccessfulSyncAt(summary.finishedAt)
        }
        if (summary.lastError) setLastSyncError(summary.lastError)

        await reloadLocalStores()
        if (summary.synced > 0 || summary.conflicts > 0 || summary.failed > 0) {
          addEvent(
            summary.failed > 0 || summary.conflicts > 0 ? 'WARN' : 'INFO',
            'HYBRID_SYNC',
            `Sync complete: ${summary.synced} synced, ${summary.duplicates} duplicate(s) skipped, ${summary.conflicts} conflict(s), ${summary.failed} failed.`,
            summary.failed > 0 ? 'SYNC_FAILED' : 'SERVER_ACK'
          )
        }
        await refreshControlRoom()
        return summary
      } finally {
        syncInFlightRef.current = false
        setSyncProgress((p) => ({ ...p, active: false }))
      }
    },
    [
      addEvent,
      authSession.sessionToken,
      baseUrl,
      browserOnline,
      deviceId,
      deviceToken,
      networkMode,
      refreshControlRoom,
      reloadLocalStores,
      settings.activeUser.name,
      settings.activeUser.role,
      settings.offlineModeForced,
    ]
  )

  // Live WebSocket stream when online
  useEffect(() => {
    if (networkMode !== 'ONLINE') {
      wsRef.current?.close()
      wsRef.current = null
      setWsConnected(false)
      return
    }
    let closed = false
    const ws = new WebSocket(buildWsUrl(baseUrl))
    wsRef.current = ws
    ws.onopen = () => {
      if (!closed) setWsConnected(true)
    }
    ws.onmessage = () => {
      refreshControlRoom()
    }
    ws.onerror = () => {
      if (!closed) setWsConnected(false)
    }
    ws.onclose = () => {
      if (!closed) setWsConnected(false)
    }
    return () => {
      closed = true
      ws.close()
    }
  }, [baseUrl, networkMode, refreshControlRoom])

  // Auto-sync immediately when connectivity returns
  const prevModeRef = useRef<NetworkMode>(networkMode)
  useEffect(() => {
    const prev = prevModeRef.current
    prevModeRef.current = networkMode
    if (ready && networkMode === 'ONLINE') {
      refreshControlRoom()
      if (prev !== 'ONLINE' && autoSyncEnabled) {
        syncNow(true)
      }
    }
  }, [autoSyncEnabled, networkMode, ready, refreshControlRoom, syncNow])

  // Periodic heartbeat & auto-retry while online
  const pendingCount = useMemo(() => syncQueue.filter((q) => q.status === 'PENDING').length, [syncQueue])
  const syncingCount = useMemo(() => syncQueue.filter((q) => q.status === 'SYNCING').length, [syncQueue])
  const syncedCount = useMemo(() => syncQueue.filter((q) => q.status === 'SYNCED').length, [syncQueue])
  const failedCount = useMemo(() => syncQueue.filter((q) => q.status === 'FAILED').length, [syncQueue])
  const conflictCount = useMemo(() => syncQueue.filter((q) => q.status === 'CONFLICT').length, [syncQueue])

  useEffect(() => {
    if (networkMode !== 'ONLINE' || !ready) return
    const timer = window.setInterval(() => {
      sendDeviceHeartbeat(baseUrl, deviceId, {
        pendingCount: pendingCount + failedCount,
        syncStatus: syncingCount > 0 ? 'SYNCING' : conflictCount > 0 ? 'CONFLICT' : pendingCount > 0 ? 'PENDING' : 'IDLE',
        operatorName: settings.activeUser.name,
      })
      if (autoSyncEnabled && (pendingCount > 0 || failedCount > 0)) {
        syncNow(false)
      }
    }, 20000)
    return () => window.clearInterval(timer)
  }, [autoSyncEnabled, baseUrl, conflictCount, deviceId, failedCount, networkMode, pendingCount, ready, settings.activeUser.name, syncNow, syncingCount])

  const setAutoSyncEnabled = useCallback((v: boolean) => {
    setAutoSyncEnabledState(v)
    idbSetMeta('autoSyncEnabled', v).catch(() => {})
  }, [])

  const setDeviceLabel = useCallback(async (label: string) => {
    const clean = label.trim() || 'Field Terminal'
    setDeviceLabelState(clean)
    await idbSetMeta('deviceIdentity', { deviceId, label: clean })
    setDeviceRegistered(false)
  }, [deviceId])

  const reportFieldIncident = useCallback(
    async (input: ReportIncidentInput): Promise<FieldIncidentRecord> => {
      const now = new Date().toISOString()
      const clientUuid = generateUuid('inc')
      const incId = `FLD-${Date.now().toString(36).slice(-5).toUpperCase()}`

      let aiRiskScore: number | null = null
      let aiSource: string | null = null
      if (input.runAiOnSave) {
        const pred = predictOfflineSpread({
          fuelDensity: input.fuelDensity ?? 0.65,
          moisture: (input.moisturePct ?? 22) / 100,
          slopeDeg: input.slopeDeg ?? 10,
          windTowardTargetMs: ((input.windSpeedKmh ?? 20) * 1000) / 3600,
        })
        aiRiskScore = pred.ignitionProbability
        aiSource = pred.mode
        const predLog: OfflineAiPredictionLog = {
          id: generateUuid('pred'),
          incidentId: incId,
          incidentName: input.name,
          mode: 'OFFLINE_LOCAL_ML',
          ignitionProbability: pred.ignitionProbability,
          riskLevel: pred.riskLevel,
          modelName: pred.modelName,
          inputs: {
            fuelDensity: input.fuelDensity ?? 0.65,
            moisture: (input.moisturePct ?? 22) / 100,
            slopeDeg: input.slopeDeg ?? 10,
            windSpeedKmh: input.windSpeedKmh ?? 20,
          },
          recommendations: pred.recommendations,
          limitations: pred.limitations,
          timestamp: now,
        }
        await idbPut('aiPredictions', predLog)
        setAiPredictions((prev) => [predLog, ...prev])
      }

      const record: FieldIncidentRecord = {
        id: incId,
        clientUuid,
        name: input.name.trim(),
        sector: input.sector.trim() || 'Nilgiris Field Sector',
        status: input.status,
        riskLevel: input.riskLevel,
        lat: input.lat,
        lon: input.lon,
        gpsAccuracyM: input.gpsAccuracyM,
        gpsSource: input.gpsSource,
        gridRow: input.gridRow,
        gridCol: input.gridCol,
        detectionSource: input.detectionSource,
        activeAreaHa: input.activeAreaHa,
        notes: input.notes,
        reporterName: settings.activeUser.name,
        deviceId,
        version: 1,
        syncStatus: 'PENDING',
        aiRiskScore,
        aiSource,
        evidenceCount: 0,
        createdAt: now,
        updatedAt: now,
      }

      const checksum = await sha256Hex(canonicalJson(record as any))
      record.checksumSha256 = checksum

      const qItem: SyncQueueItem = {
        clientUuid,
        entityType: 'FIELD_INCIDENT',
        entityId: incId,
        label: `Incident: ${record.name}`,
        payload: record as any,
        baseVersion: null,
        checksumSha256: checksum,
        deviceRecordedAt: now,
        status: 'PENDING',
        attempts: 0,
      }

      await idbPut('incidents', record)
      await idbPut('syncQueue', qItem)
      await appendLocalAudit(
        'INFO',
        'INCIDENT_CREATED_LOCAL',
        'FIELD_INCIDENT',
        incId,
        'PENDING',
        `Created incident '${record.name}' (${record.gpsSource}) locally.`,
        clientUuid,
        checksum
      )
      await reloadLocalStores()
      addEvent('INFO', 'FIELD_OPS', `Saved field incident ${incId} locally (queued for sync).`, 'UPLOAD_PENDING')

      if (networkMode === 'ONLINE' && autoSyncEnabled) {
        setTimeout(() => {
          syncNow(false)
        }, 120)
      }
      return record
    },
    [addEvent, appendLocalAudit, autoSyncEnabled, deviceId, networkMode, reloadLocalStores, settings.activeUser.name, syncNow]
  )

  const updateFieldIncident = useCallback(
    async (id: string, patch: Partial<FieldIncidentRecord>): Promise<FieldIncidentRecord | null> => {
      const current = fieldIncidents.find((i) => i.id === id)
      if (!current) return null
      const now = new Date().toISOString()
      const clientUuid = generateUuid('incupd')
      const baseVersion = current.version
      const updated: FieldIncidentRecord = {
        ...current,
        ...patch,
        id: current.id,
        clientUuid,
        version: baseVersion + 1,
        syncStatus: 'PENDING',
        updatedAt: now,
      }
      const checksum = await sha256Hex(canonicalJson(updated as any))
      updated.checksumSha256 = checksum

      await idbPut('incidents', updated)
      await idbPut('syncQueue', {
        clientUuid,
        entityType: 'FIELD_INCIDENT',
        entityId: updated.id,
        label: `Update: ${updated.name} (v${updated.version})`,
        payload: updated as any,
        baseVersion,
        checksumSha256: checksum,
        deviceRecordedAt: now,
        status: 'PENDING',
        attempts: 0,
      } as SyncQueueItem)
      await appendLocalAudit(
        'INFO',
        'INCIDENT_UPDATED_LOCAL',
        'FIELD_INCIDENT',
        updated.id,
        'PENDING',
        `Updated incident ${updated.id} (base v${baseVersion} → v${updated.version}).`,
        clientUuid,
        checksum
      )
      await reloadLocalStores()
      if (networkMode === 'ONLINE' && autoSyncEnabled) {
        setTimeout(() => syncNow(false), 120)
      }
      return updated
    },
    [appendLocalAudit, autoSyncEnabled, fieldIncidents, networkMode, reloadLocalStores, syncNow]
  )

  const attachIncidentEvidence = useCallback(
    async (
      incidentId: string,
      file: File,
      caption: string,
      gps?: { lat: number | null; lon: number | null }
    ): Promise<EvidenceRecord> => {
      const buf = await file.arrayBuffer()
      const sha256Hash = await sha256Hex(buf)
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error ?? new Error('Failed to read evidence file.'))
        reader.readAsDataURL(file)
      })
      const now = new Date().toISOString()
      const clientUuid = generateUuid('evd')
      const record: EvidenceRecord = {
        id: clientUuid,
        clientUuid,
        incidentId,
        filename: file.name,
        mimeType: file.type || 'image/jpeg',
        sizeBytes: file.size,
        sha256Hash,
        dataUrl,
        caption: caption.trim(),
        capturedAt: now,
        gpsLat: gps?.lat ?? null,
        gpsLon: gps?.lon ?? null,
        deviceId,
        uploadedBy: settings.activeUser.name,
        syncStatus: 'PENDING',
      }

      await idbPut('evidence', record)
      await idbPut('syncQueue', {
        clientUuid,
        entityType: 'EVIDENCE',
        entityId: record.id,
        label: `Photo: ${record.filename} (${incidentId})`,
        payload: {
          incidentId,
          filename: record.filename,
          mimeType: record.mimeType,
          dataUrl,
          sha256Hash,
          caption: record.caption,
          capturedAt: now,
          gpsLat: record.gpsLat,
          gpsLon: record.gpsLon,
          uploadedBy: record.uploadedBy,
        },
        checksumSha256: sha256Hash,
        deviceRecordedAt: now,
        status: 'PENDING',
        attempts: 0,
      } as SyncQueueItem)

      const inc = fieldIncidents.find((i) => i.id === incidentId)
      if (inc) {
        await idbPut('incidents', { ...inc, evidenceCount: (inc.evidenceCount ?? 0) + 1 })
      }
      await appendLocalAudit(
        'INFO',
        'EVIDENCE_STORED_LOCAL',
        'EVIDENCE',
        record.id,
        'PENDING',
        `Attached ${record.filename} (${Math.round(record.sizeBytes / 1024)} KB) to ${incidentId}.`,
        clientUuid,
        sha256Hash
      )
      await reloadLocalStores()
      if (networkMode === 'ONLINE' && autoSyncEnabled) {
        setTimeout(() => syncNow(false), 120)
      }
      return record
    },
    [appendLocalAudit, autoSyncEnabled, deviceId, fieldIncidents, networkMode, reloadLocalStores, settings.activeUser.name, syncNow]
  )

  const updateUnitStatus = useCallback(
    async (unitId: string, patch: Partial<FieldUnitStatusRecord>): Promise<FieldUnitStatusRecord | null> => {
      const current = unitStatuses.find((u) => u.unitId === unitId)
      if (!current) return null
      const now = new Date().toISOString()
      const clientUuid = generateUuid('unit')
      const baseVersion = current.version
      const updated: FieldUnitStatusRecord = {
        ...current,
        ...patch,
        unitId: current.unitId,
        version: baseVersion + 1,
        updatedBy: settings.activeUser.name,
        deviceId,
        clientUuid,
        syncStatus: 'PENDING',
        updatedAt: now,
      }
      const checksum = await sha256Hex(canonicalJson(updated as any))
      await idbPut('units', updated)
      await idbPut('syncQueue', {
        clientUuid,
        entityType: 'UNIT_STATUS',
        entityId: unitId,
        label: `Unit ${unitId}: ${updated.status}`,
        payload: updated as any,
        baseVersion,
        checksumSha256: checksum,
        deviceRecordedAt: now,
        status: 'PENDING',
        attempts: 0,
      } as SyncQueueItem)
      await appendLocalAudit(
        'INFO',
        'UNIT_UPDATED_LOCAL',
        'UNIT_STATUS',
        unitId,
        'PENDING',
        `Unit ${unitId} set to ${updated.status} (water ${updated.waterRemainingL} L).`,
        clientUuid,
        checksum
      )
      await reloadLocalStores()
      if (networkMode === 'ONLINE' && autoSyncEnabled) {
        setTimeout(() => syncNow(false), 120)
      }
      return updated
    },
    [appendLocalAudit, autoSyncEnabled, deviceId, networkMode, reloadLocalStores, settings.activeUser.name, syncNow, unitStatuses]
  )

  const runIncidentAiAssessment = useCallback(
    async (params: {
      incidentId?: string
      incidentName: string
      fuelDensity: number
      moisture: number
      slopeDeg: number
      windTowardTargetMs: number
      distanceM?: number
    }): Promise<OfflineAiPredictionLog> => {
      if (networkMode === 'ONLINE') {
        const res = await assessIncidentOnline(baseUrl, params)
        if (res.ok && res.data) {
          const log: OfflineAiPredictionLog = {
            id: generateUuid('pred'),
            incidentId: params.incidentId,
            incidentName: params.incidentName,
            mode: 'ONLINE_BACKEND_ML',
            ignitionProbability: Number(res.data.ignitionProbability ?? 0),
            riskLevel: res.data.riskLevel ?? 'MODERATE',
            modelName: res.data.modelName ?? 'backend_ml',
            inputs: {
              fuelDensity: params.fuelDensity,
              moisture: params.moisture,
              slopeDeg: params.slopeDeg,
              windTowardTargetMs: params.windTowardTargetMs,
              distanceM: params.distanceM ?? 100,
            },
            recommendations: res.data.recommendations ?? [],
            limitations: res.data.limitations ?? [],
            timestamp: res.data.assessedAt ?? new Date().toISOString(),
          }
          await idbPut('aiPredictions', log)
          setAiPredictions((prev) => [log, ...prev])
          return log
        }
      }

      // Honest offline execution using exported calibrated logistic model weights
      const off = predictOfflineSpread(params)
      const log: OfflineAiPredictionLog = {
        id: generateUuid('pred'),
        incidentId: params.incidentId,
        incidentName: params.incidentName,
        mode: 'OFFLINE_LOCAL_ML',
        ignitionProbability: off.ignitionProbability,
        riskLevel: off.riskLevel,
        modelName: off.modelName,
        inputs: {
          fuelDensity: params.fuelDensity,
          moisture: params.moisture,
          slopeDeg: params.slopeDeg,
          windTowardTargetMs: params.windTowardTargetMs,
          distanceM: params.distanceM ?? 100,
        },
        recommendations: off.recommendations,
        limitations: off.limitations,
        timestamp: off.timestamp,
      }
      await idbPut('aiPredictions', log)
      setAiPredictions((prev) => [log, ...prev])
      return log
    },
    [baseUrl, networkMode]
  )

  const retryQueueItem = useCallback(
    async (clientUuid: string) => {
      const target = syncQueue.find((q) => q.clientUuid === clientUuid)
      if (!target) return
      await idbPut('syncQueue', { ...target, status: 'PENDING', nextRetryAt: null })
      await reloadLocalStores()
      await syncNow(true)
    },
    [reloadLocalStores, syncNow, syncQueue]
  )

  const resolveConflict = useCallback(
    async (
      conflictId: string,
      strategy: 'KEEP_SERVER' | 'ACCEPT_CLIENT' | 'MERGE',
      mergedPayload?: Record<string, any>
    ) => {
      if (networkMode !== 'ONLINE') {
        return { ok: false, error: 'Conflict resolution requires connectivity to the central control-room server.' }
      }
      const res = await resolveServerConflict(
        baseUrl,
        conflictId,
        {
          strategy,
          mergedPayload,
          resolvedBy: settings.activeUser.name,
          role: settings.activeUser.role,
        },
        authSession.sessionToken,
        deviceToken
      )
      if (!res.ok) return { ok: false, error: res.error ?? 'Failed to resolve conflict.' }

      // Update local queue & conflict records
      const cnf = conflicts.find((c) => c.id === conflictId)
      if (cnf) {
        const qItem = syncQueue.find((q) => q.clientUuid === cnf.clientUuid || q.conflictId === conflictId)
        if (qItem) {
          await idbPut('syncQueue', { ...qItem, status: 'SYNCED', lastError: null, syncedAt: new Date().toISOString() })
        }
        await idbPut('conflicts', { ...cnf, status: 'RESOLVED', resolutionStrategy: strategy, resolvedBy: settings.activeUser.name, resolvedAt: new Date().toISOString() })
      }
      await reloadLocalStores()
      await refreshControlRoom()
      return { ok: true }
    },
    [authSession.sessionToken, baseUrl, conflicts, deviceToken, networkMode, refreshControlRoom, reloadLocalStores, settings.activeUser, syncQueue]
  )

  const cacheOperationalSnapshot = useCallback(async (): Promise<CachedMapSnapshot> => {
    const snap: CachedMapSnapshot = {
      id: `map-nilgiris-64x64`,
      name: 'Nilgiris 64×64 Terrain + Protocols + Field Snapshot',
      gridSize: GRID_SIZE,
      cellCount: TOTAL_CELLS,
      bounds: SECTOR_BOUNDS,
      cachedAt: new Date().toISOString(),
      source: networkMode === 'ONLINE' ? 'Synced Central Control Room + Local 64×64 Grid' : 'Local Offline Bundle Snapshot',
      sizeKB: 158.1,
    }
    await idbPut('cachedMaps', snap)
    await idbPutMany('protocols', protocols)
    if (networkMode === 'ONLINE') {
      await refreshControlRoom()
    }
    await reloadLocalStores()
    return snap
  }, [networkMode, protocols, refreshControlRoom, reloadLocalStores])

  const authenticateOperator = useCallback(
    async (badgeId: string, passcode = '') => {
      if (networkMode !== 'ONLINE') {
        return { ok: false, error: 'Backend unreachable. Connect online to issue a signed bearer session token.' }
      }
      const res = await createAuthSessionApi(baseUrl, { badgeId, deviceId, passcode })
      if (!res.ok || !res.data) {
        return { ok: false, error: res.error ?? 'Authentication failed.' }
      }
      const sess: AuthSessionState = {
        authenticated: true,
        sessionToken: res.data.sessionToken,
        expiresAt: res.data.expiresAt,
        badgeId: res.data.operator.badgeId,
        operatorName: res.data.operator.name,
        role: res.data.operator.role,
      }
      setAuthSession(sess)
      await idbSetMeta('authSession', sess)
      await appendLocalAudit('AUDIT', 'AUTH_SESSION', 'SESSION', badgeId, 'AUTHENTICATED', `Signed session acquired for ${res.data.operator.name}.`)
      return { ok: true }
    },
    [appendLocalAudit, baseUrl, deviceId, networkMode]
  )

  const logoutOperator = useCallback(() => {
    const cleared: AuthSessionState = {
      authenticated: false,
      sessionToken: null,
      expiresAt: null,
      badgeId: null,
      operatorName: null,
      role: null,
    }
    setAuthSession(cleared)
    idbSetMeta('authSession', cleared).catch(() => {})
  }, [])

  return (
    <HybridContext.Provider
      value={{
        ready,
        browserOnline,
        backendReachable,
        backendLatencyMs,
        networkMode,
        wsConnected,
        deviceId,
        deviceLabel,
        deviceRegistered,
        authSession,
        autoSyncEnabled,
        setAutoSyncEnabled,
        syncQueue,
        pendingCount,
        syncingCount,
        syncedCount,
        failedCount,
        conflictCount,
        syncProgress,
        lastSuccessfulSyncAt,
        lastSyncSummary,
        lastSyncError,
        serverSyncStatus,
        syncNow,
        retryQueueItem,
        probeNow,
        fieldIncidents,
        evidenceRecords,
        unitStatuses,
        conflicts,
        protocols,
        cachedMaps,
        aiPredictions,
        auditLogs,
        connectedDevices,
        hybridAiStatus,
        reportFieldIncident,
        updateFieldIncident,
        attachIncidentEvidence,
        updateUnitStatus,
        runIncidentAiAssessment,
        resolveConflict,
        cacheOperationalSnapshot,
        authenticateOperator,
        logoutOperator,
        refreshControlRoom,
        setDeviceLabel,
      }}
    >
      {children}
    </HybridContext.Provider>
  )
}

export function useHybrid() {
  const ctx = useContext(HybridContext)
  if (!ctx) throw new Error('useHybrid must be used inside HybridProvider')
  return ctx
}

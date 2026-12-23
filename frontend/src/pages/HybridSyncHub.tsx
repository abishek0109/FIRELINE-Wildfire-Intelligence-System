import React, { useRef, useState } from 'react'
import {
  AlertTriangle,
  Bot,
  Camera,
  CheckCircle2,
  Clock,
  Cpu,
  Crosshair,
  Database,
  Download,
  FileWarning,
  GitMerge,
  HardDrive,
  Laptop,
  Lock,
  MapPin,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Truck,
  Upload,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react'
import { useFireline } from '../store/FirelineContext'
import { useHybrid } from '../store/HybridContext'
import { FieldIncidentRecord, FieldUnitStatusRecord, HybridSyncStatus } from '../services/localDb'
import { getOfflineModelInfo } from '../services/offlineMl'
import { cellToLatLon } from '../engine/landscape'
import {
  ActionButton,
  DataHonestyBanner,
  MetricCard,
  PageHeader,
  Panel,
} from '../components/ui/Primitives'

type HubTab = 'sync' | 'field' | 'teams' | 'protocols' | 'control' | 'ai'

function SyncBadge({ status }: { status?: HybridSyncStatus }) {
  const s = status ?? 'PENDING'
  const styles: Record<HybridSyncStatus, string> = {
    PENDING: 'bg-[#FEF5E6] text-[#9A6008] border-[#F4DFB4]',
    SYNCING: 'bg-[#EBF3FD] text-[#1D4ED8] border-[#CFE0FA]',
    SYNCED: 'bg-[#E6F4EE] text-[#166534] border-[#C6E6D6]',
    FAILED: 'bg-[#FEECEC] text-[#B91C1C] border-[#F8CECE]',
    CONFLICT: 'bg-[#FDF2F8] text-[#9D174D] border-[#FBCFE8]',
  }
  const label: Record<HybridSyncStatus, string> = {
    PENDING: 'Pending',
    SYNCING: 'Syncing',
    SYNCED: 'Synced',
    FAILED: 'Failed',
    CONFLICT: 'Conflict detected',
  }
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold ${styles[s]}`}>
      {label[s]}
    </span>
  )
}

export function HybridSyncHub() {
  const { settings, updateSettings } = useFireline()
  const {
    networkMode,
    browserOnline,
    backendReachable,
    backendLatencyMs,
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
  } = useHybrid()

  const [tab, setTab] = useState<HubTab>('sync')
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null)

  // Auth form state
  const [passcode, setPasscode] = useState('')
  const [labelDraft, setLabelDraft] = useState(deviceLabel)

  // Field Incident form state
  const [incName, setIncName] = useState('')
  const [incSector, setIncSector] = useState('Sector B-3 · Nilgiris')
  const [incRisk, setIncRisk] = useState<FieldIncidentRecord['riskLevel']>('HIGH')
  const [incStatus, setIncStatus] = useState<FieldIncidentRecord['status']>('ACTIVE')
  const [incArea, setIncArea] = useState('4.5')
  const [incRow, setIncRow] = useState('31')
  const [incCol, setIncCol] = useState('31')
  const [incNotes, setIncNotes] = useState('')
  const [incDetection, setIncDetection] = useState('Ground Patrol Visual Sighting')
  const [gpsState, setGpsState] = useState<{
    lat: number | null
    lon: number | null
    accuracy: number | null
    source: FieldIncidentRecord['gpsSource']
    message: string
  }>({
    lat: null,
    lon: null,
    accuracy: null,
    source: 'UNAVAILABLE',
    message: 'No GPS fix captured yet. Click "Capture GPS" or enter a manual grid cell.',
  })
  const [runAiOnSave, setRunAiOnSave] = useState(true)
  const [selectedEvidenceIncId, setSelectedEvidenceIncId] = useState<string>('')
  const [evCaption, setEvCaption] = useState('')
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  // AI form state
  const [aiFuel, setAiFuel] = useState('0.75')
  const [aiMoisture, setAiMoisture] = useState('0.16')
  const [aiSlope, setAiSlope] = useState('14')
  const [aiWindMs, setAiWindMs] = useState('7.5')
  const [aiIncidentLabel, setAiIncidentLabel] = useState('Ridge Front Field Check')

  const modelInfo = getOfflineModelInfo()
  const openConflicts = conflicts.filter((c) => c.status === 'OPEN')

  const captureGps = () => {
    if (!navigator.geolocation) {
      setGpsState({
        lat: null,
        lon: null,
        accuracy: null,
        source: 'UNAVAILABLE',
        message: 'Geolocation API is not supported by this browser/device. Use manual grid entry instead.',
      })
      return
    }
    setGpsState((prev) => ({ ...prev, message: 'Requesting device GPS fix...' }))
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsState({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lon: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy),
          source: 'DEVICE_GPS',
          message: `Real device GPS fix acquired (±${Math.round(pos.coords.accuracy)} m).`,
        })
      },
      (err) => {
        setGpsState({
          lat: null,
          lon: null,
          accuracy: null,
          source: 'UNAVAILABLE',
          message: `GPS unavailable (${err.message}). No fake coordinates generated — select manual grid cell if needed.`,
        })
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 10000 }
    )
  }

  const handleCreateIncident = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!incName.trim()) {
      setFeedback({ type: 'warn', text: 'Please enter an incident title before saving.' })
      return
    }
    const r = Math.max(0, Math.min(63, Number(incRow) || 31))
    const c = Math.max(0, Math.min(63, Number(incCol) || 31))
    const [manualLat, manualLon] = cellToLatLon(r, c)
    const hasDeviceGps = gpsState.source === 'DEVICE_GPS' && gpsState.lat !== null && gpsState.lon !== null

    const saved = await reportFieldIncident({
      name: incName.trim(),
      sector: incSector,
      status: incStatus,
      riskLevel: incRisk,
      lat: hasDeviceGps ? gpsState.lat : null,
      lon: hasDeviceGps ? gpsState.lon : null,
      gpsAccuracyM: hasDeviceGps ? gpsState.accuracy : null,
      gpsSource: hasDeviceGps ? 'DEVICE_GPS' : 'MANUAL_GRID',
      gridRow: r,
      gridCol: c,
      detectionSource: incDetection,
      activeAreaHa: Math.max(0, Number(incArea) || 0),
      notes: hasDeviceGps
        ? incNotes
        : `${incNotes ? `${incNotes} | ` : ''}Manual grid (${r},${c}) ≈ ${manualLat.toFixed(4)}°N, ${manualLon.toFixed(4)}°E (not device GPS).`,
      runAiOnSave,
      fuelDensity: Number(aiFuel) || 0.65,
      moisturePct: (Number(aiMoisture) || 0.22) * 100,
      slopeDeg: Number(aiSlope) || 10,
      windSpeedKmh: (Number(aiWindMs) || 5) * 3.6,
    })
    setSelectedEvidenceIncId(saved.id)
    setIncName('')
    setIncNotes('')
    setFeedback({
      type: 'ok',
      text: `Incident ${saved.id} saved persistently in IndexedDB (${networkMode === 'ONLINE' && autoSyncEnabled ? 'syncing automatically' : 'queued offline for sync'}).`,
    })
  }

  const handleAttachPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const targetId = selectedEvidenceIncId || fieldIncidents[0]?.id
    if (!targetId) {
      setFeedback({ type: 'warn', text: 'Create or select a field incident first before attaching evidence.' })
      return
    }
    try {
      const ev = await attachIncidentEvidence(targetId, file, evCaption || `Field photo attached (${file.name})`, {
        lat: gpsState.lat,
        lon: gpsState.lon,
      })
      setEvCaption('')
      setFeedback({
        type: 'ok',
        text: `Evidence "${ev.filename}" (${Math.round(ev.sizeBytes / 1024)} KB, SHA-256 ${ev.sha256Hash.slice(0, 10)}…) saved locally for ${targetId}.`,
      })
    } catch (err) {
      setFeedback({ type: 'err', text: `Failed to store evidence: ${err instanceof Error ? err.message : 'Unknown error'}` })
    }
  }

  const handleSyncClick = async (forceFailed = false) => {
    setFeedback(null)
    const res = await syncNow(forceFailed)
    if (!res) {
      setFeedback({ type: 'warn', text: 'Sync paused — device is offline or backend is unreachable. Records remain safely stored locally.' })
      return
    }
    setFeedback({
      type: res.failed > 0 ? 'err' : res.conflicts > 0 ? 'warn' : 'ok',
      text: `Sync finished: ${res.synced} synced, ${res.duplicates} duplicate(s) skipped, ${res.conflicts} conflict(s), ${res.failed} failed.`,
    })
  }

  const handleAuth = async () => {
    const res = await authenticateOperator(settings.activeUser.badgeId, passcode)
    if (res.ok) {
      setPasscode('')
      setFeedback({ type: 'ok', text: `Authenticated operator ${settings.activeUser.name} (${settings.activeUser.badgeId}) with 24h bearer session token.` })
    } else {
      setFeedback({ type: 'err', text: res.error ?? 'Authentication failed.' })
    }
  }

  const handleRunAi = async () => {
    const res = await runIncidentAiAssessment({
      incidentName: aiIncidentLabel || 'Field Assessment',
      fuelDensity: Number(aiFuel) || 0.65,
      moisture: Number(aiMoisture) || 0.22,
      slopeDeg: Number(aiSlope) || 10,
      windTowardTargetMs: Number(aiWindMs) || 5,
    })
    setFeedback({
      type: 'ok',
      text: `${res.mode} assessment complete: ${(res.ignitionProbability * 100).toFixed(1)}% spread probability (${res.riskLevel}).`,
    })
  }

  const tabs: Array<{ id: HubTab; label: string; badge?: number }> = [
    { id: 'sync', label: 'Connectivity & Sync', badge: pendingCount + failedCount + conflictCount },
    { id: 'field', label: 'Field Incidents & Photos', badge: fieldIncidents.length },
    { id: 'teams', label: 'Teams & Equipment' },
    { id: 'protocols', label: 'Protocols & Maps' },
    { id: 'control', label: 'Control Room & Conflicts', badge: openConflicts.length },
    { id: 'ai', label: 'Hybrid AI Mode' },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="HYBRID OPERATIONS / FIELD ↔ CONTROL ROOM"
        title="Offline–Online Sync Hub"
        subtitle="Persistent IndexedDB field operations, real connectivity detection, idempotent batch sync, conflict resolution & dual-mode ML."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-wider ${
                networkMode === 'ONLINE'
                  ? 'border-[#C6E6D6] bg-[#E6F4EE] text-[#166534]'
                  : networkMode === 'DEGRADED'
                    ? 'border-[#F4DFB4] bg-[#FEF5E6] text-[#9A6008]'
                    : 'border-[#F8CECE] bg-[#FEECEC] text-[#B91C1C]'
              }`}
            >
              {networkMode === 'ONLINE' ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              {networkMode}
              {backendLatencyMs !== null && networkMode === 'ONLINE' ? ` · ${backendLatencyMs}ms` : ''}
            </span>
            <ActionButton variant="secondary" onClick={probeNow}>
              <RefreshCw className="h-3.5 w-3.5" /> Check Link
            </ActionButton>
            <ActionButton
              variant="primary"
              onClick={() => handleSyncClick(true)}
              disabled={syncProgress.active || networkMode !== 'ONLINE'}
            >
              <Upload className={`h-3.5 w-3.5 ${syncProgress.active ? 'animate-pulse' : ''}`} />
              {syncProgress.active ? `Syncing ${syncProgress.pct}%` : 'Sync Now'}
            </ActionButton>
          </div>
        }
      />

      <DataHonestyBanner
        compact
        text="REAL PERSISTENCE & ZERO FAKE TELEMETRY — All field records, photographs (SHA-256 hashed), unit updates, and AI predictions are stored in IndexedDB and synchronized idempotently with FastAPI/SQLite. GPS reports device hardware coordinates only and explicitly marks unavailability when denied or offline."
      />

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs ${
            feedback.type === 'ok'
              ? 'border-[#C6E6D6] bg-[#E6F4EE] text-[#166534]'
              : feedback.type === 'warn'
                ? 'border-[#F4DFB4] bg-[#FEF5E6] text-[#9A6008]'
                : 'border-[#F8CECE] bg-[#FEECEC] text-[#B91C1C]'
          }`}
        >
          <span>{feedback.text}</span>
          <button onClick={() => setFeedback(null)} className="ml-3 text-[11px] font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <MetricCard
          label="Connection mode"
          value={networkMode}
          sublabel={`Browser: ${browserOnline ? 'Online' : 'Offline'} · WS: ${wsConnected ? 'Live' : 'Off'}`}
          icon={networkMode === 'ONLINE' ? <Wifi className="h-5 w-5" /> : <WifiOff className="h-5 w-5" />}
          accent={networkMode === 'ONLINE' ? 'emerald' : 'orange'}
        />
        <MetricCard
          label="Pending sync"
          value={pendingCount + syncingCount}
          sublabel={`${syncingCount} syncing in flight`}
          icon={<Clock className="h-5 w-5" />}
          accent={pendingCount > 0 ? 'orange' : 'emerald'}
        />
        <MetricCard
          label="Synced records"
          value={syncedCount}
          sublabel={lastSuccessfulSyncAt ? `Last: ${new Date(lastSuccessfulSyncAt).toLocaleTimeString('en-IN', { hour12: false })}` : 'No sync yet'}
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="emerald"
        />
        <MetricCard
          label="Failed syncs"
          value={failedCount}
          sublabel={failedCount > 0 ? 'Preserved locally · retryable' : 'Zero errors'}
          icon={<XCircle className="h-5 w-5" />}
          accent={failedCount > 0 ? 'red' : 'default'}
        />
        <MetricCard
          label="Conflicts detected"
          value={openConflicts.length}
          sublabel={`${deviceRegistered ? 'Device registered' : 'Local-only ID'}`}
          icon={<GitMerge className="h-5 w-5" />}
          accent={openConflicts.length > 0 ? 'red' : 'cyan'}
        />
      </div>

      {/* Sync Progress Bar */}
      {(syncProgress.active || lastSyncSummary) && (
        <div className="rounded-xl border border-[#DCE3DF] bg-white px-4 py-3 text-xs shadow-card">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="font-semibold text-[#14231D]">
              {syncProgress.active
                ? `Synchronizing: ${syncProgress.currentLabel}`
                : 'Last synchronization cycle'}
            </span>
            <span className="font-mono text-[11px] text-[#5F6E67]">
              {syncProgress.active
                ? `${syncProgress.processed}/${syncProgress.total} (${syncProgress.pct}%)`
                : lastSyncSummary
                  ? `${lastSyncSummary.synced} synced · ${lastSyncSummary.duplicates} dedup · ${lastSyncSummary.conflicts} conflict · ${lastSyncSummary.failed} failed`
                  : ''}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#E8EEEA]">
            <div
              className={`h-full transition-all duration-300 ${
                lastSyncSummary && lastSyncSummary.failed > 0 && !syncProgress.active ? 'bg-[#DC2626]' : 'bg-[#1F6B4E]'
              }`}
              style={{ width: `${syncProgress.active ? syncProgress.pct : 100}%` }}
            />
          </div>
          {lastSyncError && (
            <p className="mt-2 flex items-center gap-1.5 text-[11px] text-[#B91C1C]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {lastSyncError}
            </p>
          )}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#E2E8E4] pb-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              tab === t.id
                ? 'bg-[#102B24] text-white'
                : 'bg-white text-[#3B4E46] border border-[#E2E8E4] hover:bg-[#EFF3F0]'
            }`}
          >
            {t.label}
            {typeof t.badge === 'number' && t.badge > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  tab === t.id ? 'bg-[#2B7A5A] text-white' : 'bg-[#E6ECE8] text-[#1D322A]'
                }`}
              >
                {t.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* TAB 1: CONNECTIVITY & SYNC QUEUE */}
      {tab === 'sync' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <Panel title="Device Identity & Connectivity Controls" subtitle="Controls how this field terminal connects and authenticates">
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E6ECE8] bg-[#F8FAF8] p-3">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-[#6B7972]">Device ID</div>
                    <div className="mt-0.5 font-mono font-bold text-[#14231D]">{deviceId}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-[#6B7972]">Backend Endpoint</div>
                    <div className="mt-0.5 font-mono text-[11px] text-[#1F6B4E]">
                      {backendReachable ? `Reachable (${backendLatencyMs}ms)` : 'Unreachable'}
                    </div>
                  </div>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={labelDraft}
                    onChange={(e) => setLabelDraft(e.target.value)}
                    placeholder="Device label"
                    className="flex-1 rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-3 py-1.5 text-xs outline-none focus:border-[#1F6B4E] focus:bg-white"
                  />
                  <ActionButton size="xs" variant="secondary" onClick={() => setDeviceLabel(labelDraft)}>
                    Save Label
                  </ActionButton>
                </div>

                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#E6ECE8] bg-white p-3">
                  <div>
                    <div className="font-semibold text-[#14231D]">Force Offline Mode (Dead-Zone Simulation)</div>
                    <div className="text-[11px] text-[#66736D]">Queue all operations locally in IndexedDB until toggled off.</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.offlineModeForced}
                    onChange={(e) => updateSettings({ offlineModeForced: e.target.checked })}
                    className="h-4 w-4 accent-[#1F6B4E]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#E6ECE8] bg-white p-3">
                  <div>
                    <div className="font-semibold text-[#14231D]">Automatic Sync When Connectivity Returns</div>
                    <div className="text-[11px] text-[#66736D]">Automatically pushes pending queue with exponential backoff retries.</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoSyncEnabled}
                    onChange={(e) => setAutoSyncEnabled(e.target.checked)}
                    className="h-4 w-4 accent-[#1F6B4E]"
                  />
                </label>
              </div>
            </Panel>

            <Panel title="Operator Session Authentication" subtitle="Issues CSPRNG bearer token stored hashed (SHA-256) on backend">
              <div className="space-y-3 text-xs">
                <div className="rounded-xl border border-[#E6ECE8] bg-[#F8FAF8] p-3 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Lock className={`h-4 w-4 ${authSession.authenticated ? 'text-[#166534]' : 'text-[#9A6008]'}`} />
                    <div>
                      <div className="font-semibold text-[#14231D]">
                        {authSession.authenticated ? `Authenticated: ${authSession.operatorName}` : 'No Signed Session Token'}
                      </div>
                      <div className="text-[11px] text-[#66736D]">
                        {authSession.authenticated
                          ? `${authSession.badgeId} · ${authSession.role} · Expires ${authSession.expiresAt ? new Date(authSession.expiresAt).toLocaleTimeString('en-IN', { hour12: false }) : '24h'}`
                          : `Active profile: ${settings.activeUser.name} (${settings.activeUser.badgeId})`}
                      </div>
                    </div>
                  </div>
                  {authSession.authenticated && (
                    <ActionButton size="xs" variant="secondary" onClick={logoutOperator}>
                      Sign Out
                    </ActionButton>
                  )}
                </div>

                {!authSession.authenticated && (
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      placeholder="Passcode (blank if local LAN unset)"
                      className="flex-1 rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-3 py-1.5 text-xs outline-none focus:border-[#1F6B4E] focus:bg-white"
                    />
                    <ActionButton variant="primary" onClick={handleAuth} disabled={networkMode !== 'ONLINE'}>
                      Sign In
                    </ActionButton>
                  </div>
                )}

                {serverSyncStatus && (
                  <div className="grid grid-cols-3 gap-2 pt-1 text-center font-mono text-[11px]">
                    <div className="rounded-lg border border-[#E6ECE8] bg-white p-2">
                      <div className="text-[9px] text-[#6B7972]">SERVER INCIDENTS</div>
                      <div className="font-bold text-[#14231D]">{serverSyncStatus.fieldIncidents}</div>
                    </div>
                    <div className="rounded-lg border border-[#E6ECE8] bg-white p-2">
                      <div className="text-[9px] text-[#6B7972]">EVIDENCE FILES</div>
                      <div className="font-bold text-[#14231D]">{serverSyncStatus.evidenceFiles}</div>
                    </div>
                    <div className="rounded-lg border border-[#E6ECE8] bg-white p-2">
                      <div className="text-[9px] text-[#6B7972]">TOTAL DEVICES</div>
                      <div className="font-bold text-[#14231D]">{serverSyncStatus.registeredDevices}</div>
                    </div>
                  </div>
                )}
              </div>
            </Panel>
          </div>

          <Panel
            title="Persistent Synchronization Queue (IndexedDB)"
            subtitle="All unsent records survive reloads & app restarts — failed records are never discarded"
            action={
              <ActionButton size="xs" variant="secondary" onClick={() => handleSyncClick(true)} disabled={networkMode !== 'ONLINE'}>
                <RotateCcw className="h-3 w-3" /> Retry All Failed
              </ActionButton>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E6ECE8] text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                    <th className="py-2 pr-3">Record</th>
                    <th className="py-2 px-3">Type</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-3">Attempts</th>
                    <th className="py-2 px-3">Recorded</th>
                    <th className="py-2 px-3">Error / Notes</th>
                    <th className="py-2 pl-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFF2EF] text-[11px]">
                  {syncQueue.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-[#66736D]">
                        Sync queue is empty. Create a field incident, attach a photo, or update a team status to test offline queueing.
                      </td>
                    </tr>
                  ) : (
                    syncQueue.slice(0, 40).map((item) => (
                      <tr key={item.clientUuid} className="hover:bg-[#F8FAF8]">
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-[#14231D]">{item.label}</div>
                          <div className="font-mono text-[9px] text-[#7A8781]">{item.clientUuid.slice(0, 18)}…</div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[10px] text-[#45564F]">{item.entityType}</td>
                        <td className="py-2.5 px-3"><SyncBadge status={item.status} /></td>
                        <td className="py-2.5 px-3 font-mono">{item.attempts}</td>
                        <td className="py-2.5 px-3 font-mono text-[10px] text-[#5F6E67]">
                          {new Date(item.deviceRecordedAt).toLocaleTimeString('en-IN', { hour12: false })}
                        </td>
                        <td className="py-2.5 px-3 max-w-[240px] truncate text-[#B91C1C]">
                          {item.lastError || <span className="text-[#6B7972]">—</span>}
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          {item.status === 'FAILED' && (
                            <ActionButton size="xs" variant="secondary" onClick={() => retryQueueItem(item.clientUuid)} disabled={networkMode !== 'ONLINE'}>
                              Retry
                            </ActionButton>
                          )}
                          {item.status === 'CONFLICT' && (
                            <ActionButton size="xs" variant="secondary" onClick={() => setTab('control')}>
                              Resolve
                            </ActionButton>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}

      {/* TAB 2: FIELD INCIDENT REPORTING & EVIDENCE */}
      {tab === 'field' && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
          <div className="space-y-5 xl:col-span-2">
            <Panel title="Report Field Incident (Offline-First)" subtitle="Saves immediately to IndexedDB & runs local ML if enabled">
              <form onSubmit={handleCreateIncident} className="space-y-3 text-xs">
                <div>
                  <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">Incident Title *</label>
                  <input
                    type="text"
                    required
                    value={incName}
                    onChange={(e) => setIncName(e.target.value)}
                    placeholder="e.g., Shola Ridge Spot Fire"
                    className="w-full rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-3 py-1.5 outline-none focus:border-[#1F6B4E] focus:bg-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">Sector</label>
                    <input
                      type="text"
                      value={incSector}
                      onChange={(e) => setIncSector(e.target.value)}
                      className="w-full rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-3 py-1.5 outline-none focus:border-[#1F6B4E] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">Est. Area (ha)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={incArea}
                      onChange={(e) => setIncArea(e.target.value)}
                      className="w-full rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-3 py-1.5 font-mono outline-none focus:border-[#1F6B4E] focus:bg-white"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">Severity / Risk</label>
                    <select
                      value={incRisk}
                      onChange={(e) => setIncRisk(e.target.value as FieldIncidentRecord['riskLevel'])}
                      className="w-full rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-2.5 py-1.5 outline-none"
                    >
                      <option value="LOW">LOW</option>
                      <option value="MODERATE">MODERATE</option>
                      <option value="HIGH">HIGH</option>
                      <option value="CRITICAL">CRITICAL</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">Status</label>
                    <select
                      value={incStatus}
                      onChange={(e) => setIncStatus(e.target.value as FieldIncidentRecord['status'])}
                      className="w-full rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-2.5 py-1.5 outline-none"
                    >
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="CONTAINING">CONTAINING</option>
                      <option value="MONITORING">MONITORING</option>
                      <option value="CONTAINED">CONTAINED</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">Detection Source</label>
                  <input
                    type="text"
                    value={incDetection}
                    onChange={(e) => setIncDetection(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-3 py-1.5 outline-none"
                  />
                </div>

                {/* Real GPS Capture */}
                <div className="rounded-xl border border-[#E6ECE8] bg-[#F8FAF8] p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#14231D] flex items-center gap-1.5">
                      <Crosshair className="h-3.5 w-3.5 text-[#1F6B4E]" /> Device GPS Location
                    </span>
                    <ActionButton type="button" size="xs" variant="secondary" onClick={captureGps}>
                      Capture GPS
                    </ActionButton>
                  </div>
                  <p className="text-[11px] text-[#5F6E67]">{gpsState.message}</p>
                  {gpsState.source === 'DEVICE_GPS' && gpsState.lat !== null && (
                    <div className="font-mono text-[11px] font-semibold text-[#166534]">
                      {gpsState.lat.toFixed(6)}° N, {gpsState.lon?.toFixed(6)}° E (±{gpsState.accuracy}m)
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <label className="text-[10px] text-[#6B7972]">Manual Grid Row (0-63)</label>
                      <input type="number" min="0" max="63" value={incRow} onChange={(e) => setIncRow(e.target.value)} className="w-full rounded border border-[#D4DCD7] bg-white px-2 py-1 font-mono text-[11px]" />
                    </div>
                    <div>
                      <label className="text-[10px] text-[#6B7972]">Manual Grid Col (0-63)</label>
                      <input type="number" min="0" max="63" value={incCol} onChange={(e) => setIncCol(e.target.value)} className="w-full rounded border border-[#D4DCD7] bg-white px-2 py-1 font-mono text-[11px]" />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">Field Notes</label>
                  <textarea
                    rows={2}
                    value={incNotes}
                    onChange={(e) => setIncNotes(e.target.value)}
                    placeholder="Flame height, wind direction, fuel type, road blockage..."
                    className="w-full rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-3 py-1.5 outline-none focus:border-[#1F6B4E] focus:bg-white"
                  />
                </div>

                <label className="flex items-center gap-2 text-[11px] text-[#3B4E46]">
                  <input type="checkbox" checked={runAiOnSave} onChange={(e) => setRunAiOnSave(e.target.checked)} className="accent-[#1F6B4E]" />
                  Compute offline calibrated ML spread-risk score on save
                </label>

                <ActionButton type="submit" variant="primary" className="w-full justify-center">
                  Save Incident {networkMode === 'ONLINE' ? '& Sync' : 'Offline (Queue)'}
                </ActionButton>
              </form>
            </Panel>

            <Panel title="Attach Photograph / Evidence" subtitle="Stored locally with SHA-256 checksum & synced when online">
              <div className="space-y-3 text-xs">
                <div>
                  <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">Target Incident</label>
                  <select
                    value={selectedEvidenceIncId || fieldIncidents[0]?.id || ''}
                    onChange={(e) => setSelectedEvidenceIncId(e.target.value)}
                    className="w-full rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-2.5 py-1.5 outline-none"
                  >
                    {fieldIncidents.length === 0 && <option value="">No field incidents yet</option>}
                    {fieldIncidents.map((i) => (
                      <option key={i.id} value={i.id}>{i.id} · {i.name}</option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  value={evCaption}
                  onChange={(e) => setEvCaption(e.target.value)}
                  placeholder="Caption (e.g., East ridge smoke plume)"
                  className="w-full rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-3 py-1.5 outline-none"
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,.pdf,.txt"
                  className="hidden"
                  onChange={handleAttachPhoto}
                />
                <ActionButton
                  variant="secondary"
                  className="w-full justify-center"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={fieldIncidents.length === 0}
                >
                  <Camera className="h-3.5 w-3.5" /> Select Photo / Evidence File
                </ActionButton>
              </div>
            </Panel>
          </div>

          <div className="space-y-5 xl:col-span-3">
            <Panel title="Field Incident Registry (Local + Synced)" subtitle={`${fieldIncidents.length} recorded incident(s)`}>
              <div className="space-y-3">
                {fieldIncidents.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[#66736D]">
                    No field incidents reported yet. Use the form to log an incident offline or online.
                  </div>
                ) : (
                  fieldIncidents.map((inc) => (
                    <div key={inc.id} className="rounded-xl border border-[#E4E9E5] bg-[#FAFBF9] p-3.5 text-xs space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-[#1F6B4E]">{inc.id}</span>
                          <span className="font-semibold text-[#14231D]">{inc.name}</span>
                          <SyncBadge status={inc.syncStatus} />
                          <span className="rounded bg-[#EEF2F0] px-1.5 py-0.5 font-mono text-[10px] text-[#45564F]">v{inc.version}</span>
                        </div>
                        <ActionButton
                          size="xs"
                          variant="secondary"
                          onClick={() =>
                            updateFieldIncident(inc.id, {
                              status: inc.status === 'ACTIVE' ? 'CONTAINING' : 'ACTIVE',
                            })
                          }
                        >
                          Toggle Status
                        </ActionButton>
                      </div>
                      <div className="flex flex-wrap gap-3 text-[11px] text-[#5F6E67]">
                        <span><MapPin className="inline h-3 w-3 mr-0.5" />{inc.gpsSource === 'DEVICE_GPS' && inc.lat !== null ? `${inc.lat.toFixed(5)}°, ${inc.lon?.toFixed(5)}° (GPS)` : `Grid (${inc.gridRow},${inc.gridCol}) · ${inc.gpsSource}`}</span>
                        <span>Area: {inc.activeAreaHa} ha</span>
                        <span>Risk: <strong>{inc.riskLevel}</strong></span>
                        <span>Status: <strong>{inc.status}</strong></span>
                        {inc.aiRiskScore !== null && inc.aiRiskScore !== undefined && (
                          <span className="text-[#1F6B4E] font-mono">AI: {(inc.aiRiskScore * 100).toFixed(1)}% ({inc.aiSource})</span>
                        )}
                      </div>
                      {inc.notes && <p className="text-[11px] text-[#3B4E46]">{inc.notes}</p>}
                      <div className="flex flex-wrap gap-3 font-mono text-[10px] text-[#7A8781]">
                        <span>By: {inc.reporterName}</span>
                        <span>Device: {inc.deviceId}</span>
                        {inc.checksumSha256 && <span>SHA-256: {inc.checksumSha256.slice(0, 12)}…</span>}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Panel>

            <Panel title="Stored Evidence & Field Photos" subtitle={`${evidenceRecords.length} file(s) persisted locally`}>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {evidenceRecords.length === 0 ? (
                  <p className="col-span-full py-6 text-center text-xs text-[#66736D]">No photos or evidence attached yet.</p>
                ) : (
                  evidenceRecords.map((ev) => (
                    <div key={ev.id} className="rounded-xl border border-[#E6ECE8] bg-white p-2.5 text-xs space-y-2">
                      {ev.mimeType.startsWith('image/') && ev.dataUrl ? (
                        <img src={ev.dataUrl} alt={ev.filename} className="h-32 w-full rounded-lg object-cover border border-[#E6ECE8]" />
                      ) : (
                        <div className="flex h-20 items-center justify-center rounded-lg bg-[#F3F6F4] text-[#5E6D66]">
                          <FileWarning className="h-6 w-6 mr-2" /> {ev.filename}
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#14231D] truncate">{ev.filename}</span>
                        <SyncBadge status={ev.syncStatus} />
                      </div>
                      <p className="text-[11px] text-[#5F6E67]">{ev.caption || 'No caption'} · {ev.incidentId}</p>
                      <div className="font-mono text-[9px] text-[#7A8781]">
                        {Math.round(ev.sizeBytes / 1024)} KB · SHA-256 {ev.sha256Hash.slice(0, 14)}…
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Panel>
          </div>
        </div>
      )}

      {/* TAB 3: FIELD TEAMS & EQUIPMENT TRACKING */}
      {tab === 'teams' && (
        <Panel title="Firefighter & Field-Team Status Tracking" subtitle="Updates persist offline in IndexedDB with version tracking & auto-sync">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {unitStatuses.map((u) => (
              <div key={u.unitId} className="rounded-xl border border-[#E4E9E5] bg-[#FAFBF9] p-4 space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-[#1F6B4E]">{u.unitId}</span>
                      <span className="font-semibold text-[#14231D]">{u.name}</span>
                    </div>
                    <div className="text-[10px] text-[#6B7972]">{u.unitType} · v{u.version} · {u.personnelCount} personnel</div>
                  </div>
                  <SyncBadge status={u.syncStatus ?? 'SYNCED'} />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-[#6B7972]">Status</label>
                    <select
                      value={u.status}
                      onChange={(e) => updateUnitStatus(u.unitId, { status: e.target.value as FieldUnitStatusRecord['status'] })}
                      className="mt-0.5 w-full rounded-lg border border-[#D4DCD7] bg-white px-2 py-1 text-[11px]"
                    >
                      <option value="AVAILABLE">AVAILABLE</option>
                      <option value="EN_ROUTE">EN_ROUTE</option>
                      <option value="DEPLOYED">DEPLOYED</option>
                      <option value="STANDBY">STANDBY</option>
                      <option value="MAINTENANCE">MAINTENANCE</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] text-[#6B7972]">Water (L) / {u.waterCapacityL}L</label>
                    <input
                      type="number"
                      min="0"
                      max={Math.max(u.waterCapacityL, 20000)}
                      defaultValue={u.waterRemainingL}
                      onBlur={(e) => {
                        const val = Number(e.target.value)
                        if (!Number.isNaN(val) && val !== u.waterRemainingL) {
                          updateUnitStatus(u.unitId, { waterRemainingL: Math.max(0, val) })
                        }
                      }}
                      className="mt-0.5 w-full rounded-lg border border-[#D4DCD7] bg-white px-2 py-1 font-mono text-[11px]"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-[#4B5E56]">{u.equipmentNotes}</p>
                <div className="flex justify-between font-mono text-[10px] text-[#7A8781]">
                  <span>Updated by {u.updatedBy}</span>
                  <span>{new Date(u.updatedAt).toLocaleTimeString('en-IN', { hour12: false })}</span>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {/* TAB 4: PROTOCOLS & CACHED RISK MAPS */}
      {tab === 'protocols' && (
        <div className="space-y-5">
          <Panel
            title="Cached Offline Maps & Operational Bundles"
            subtitle="Guaranteed available inside forest dead-zones with zero network"
            action={
              <ActionButton size="xs" variant="primary" onClick={cacheOperationalSnapshot}>
                <Download className="h-3 w-3" /> Refresh Offline Cache
              </ActionButton>
            }
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {cachedMaps.map((m) => (
                <div key={m.id} className="rounded-xl border border-[#DCE3DF] bg-[#F8FAF8] p-3.5 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#14231D] flex items-center gap-1.5">
                      <HardDrive className="h-4 w-4 text-[#1F6B4E]" /> {m.name}
                    </span>
                    <span className="rounded-full bg-[#E6F4EE] px-2 py-0.5 font-mono text-[10px] font-bold text-[#166534]">CACHED</span>
                  </div>
                  <div className="text-[11px] text-[#5F6E67]">
                    {m.gridSize}×{m.gridSize} grid ({m.cellCount.toLocaleString()} cells) · {m.sizeKB} KB · {m.source}
                  </div>
                  <div className="font-mono text-[10px] text-[#7A8781]">
                    Cached at: {new Date(m.cachedAt).toLocaleString('en-IN', { hour12: false })}
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Emergency Operational Protocols (Offline Available)" subtitle="ICS, LCES & deterministic safety guardrails cached in IndexedDB">
            <div className="space-y-3">
              {protocols.map((p) => (
                <div key={p.id} className="rounded-xl border border-[#E4E9E5] bg-white p-4 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-[#1F6B4E]" />
                      <span className="font-mono font-bold text-[#1F6B4E]">{p.code}</span>
                      <span className="font-semibold text-[#14231D]">{p.title}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {p.safetyRuleId && (
                        <span className="rounded bg-[#EBF3FD] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#1D4ED8]">{p.safetyRuleId}</span>
                      )}
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${p.severity === 'CRITICAL' ? 'bg-[#FEECEC] text-[#B91C1C]' : 'bg-[#FEF3E6] text-[#B45309]'}`}>
                        {p.severity}
                      </span>
                    </div>
                  </div>
                  <p className="text-[#4B5E56]">{p.summary}</p>
                  <ol className="list-decimal space-y-1 pl-5 text-[11px] text-[#2F423B]">
                    {p.steps.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      )}

      {/* TAB 5: CONTROL ROOM, CONFLICTS & AUDIT */}
      {tab === 'control' && (
        <div className="space-y-5">
          <Panel
            title="Conflict Resolution Console"
            subtitle="Detects concurrent offline edits using version numbers & timestamps — never silently drops data"
            action={
              <ActionButton size="xs" variant="secondary" onClick={refreshControlRoom} disabled={networkMode !== 'ONLINE'}>
                <RefreshCw className="h-3 w-3" /> Refresh
              </ActionButton>
            }
          >
            {conflicts.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#66736D]">No synchronization conflicts recorded.</p>
            ) : (
              <div className="space-y-3">
                {conflicts.map((c) => (
                  <div key={c.id} className="rounded-xl border border-[#FBCFE8] bg-[#FDF2F8]/60 p-4 text-xs space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-bold text-[#9D174D]">{c.id}</span> · {c.entityType} <strong>{c.entityId}</strong>
                        <p className="text-[11px] text-[#6B4E5D]">{c.reason}</p>
                      </div>
                      <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${c.status === 'OPEN' ? 'bg-[#FEECEC] text-[#B91C1C]' : 'bg-[#E6F4EE] text-[#166534]'}`}>
                        {c.status} {c.resolutionStrategy ? `(${c.resolutionStrategy})` : ''}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                      <pre className="max-h-32 overflow-auto rounded-lg border border-[#E6ECE8] bg-white p-2 font-mono text-[10px] text-[#243931]">
                        {`SERVER (v${c.serverVersion}):\n${JSON.stringify(c.serverPayload, null, 2)}`}
                      </pre>
                      <pre className="max-h-32 overflow-auto rounded-lg border border-[#E6ECE8] bg-white p-2 font-mono text-[10px] text-[#243931]">
                        {`CLIENT (base v${c.baseVersion ?? '?'}):\n${JSON.stringify(c.clientPayload, null, 2)}`}
                      </pre>
                    </div>
                    {c.status === 'OPEN' && (
                      <div className="flex flex-wrap gap-2">
                        <ActionButton size="xs" variant="secondary" onClick={() => resolveConflict(c.id, 'KEEP_SERVER')} disabled={networkMode !== 'ONLINE'}>
                          Keep Server
                        </ActionButton>
                        <ActionButton size="xs" variant="secondary" onClick={() => resolveConflict(c.id, 'ACCEPT_CLIENT')} disabled={networkMode !== 'ONLINE'}>
                          Accept Client
                        </ActionButton>
                        <ActionButton
                          size="xs"
                          variant="primary"
                          disabled={networkMode !== 'ONLINE'}
                          onClick={() =>
                            resolveConflict(c.id, 'MERGE', {
                              ...c.serverPayload,
                              ...c.clientPayload,
                              notes: `${c.serverPayload.notes ?? ''} [MERGED: ${c.clientPayload.notes ?? ''}]`.trim(),
                            })
                          }
                        >
                          <GitMerge className="h-3 w-3" /> Merge Both
                        </ActionButton>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="Connected Field Devices (Control Room View)" subtitle="Tracks multi-device sync health across one central FIRELINE backend">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E6ECE8] text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                    <th className="py-2 pr-3">Device</th>
                    <th className="py-2 px-3">Operator</th>
                    <th className="py-2 px-3">Link</th>
                    <th className="py-2 px-3">Pending</th>
                    <th className="py-2 px-3">Synced / Failed</th>
                    <th className="py-2 pl-3">Last Sync</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFF2EF] text-[11px]">
                  {connectedDevices.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-[#66736D]">
                        {networkMode === 'ONLINE' ? 'No field devices registered yet.' : 'Connect online to inspect all registered field devices.'}
                      </td>
                    </tr>
                  ) : (
                    connectedDevices.map((d) => (
                      <tr key={d.deviceId} className="hover:bg-[#F8FAF8]">
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-[#14231D] flex items-center gap-1.5">
                            <Laptop className="h-3.5 w-3.5 text-[#1F6B4E]" /> {d.label}
                          </div>
                          <div className="font-mono text-[9px] text-[#7A8781]">{d.deviceId}</div>
                        </td>
                        <td className="py-2.5 px-3">{d.operatorName} ({d.operatorRole ?? 'Field'})</td>
                        <td className="py-2.5 px-3">
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${d.online ? 'bg-[#E6F4EE] text-[#166534]' : 'bg-[#EEF2F0] text-[#5E6D66]'}`}>
                            {d.online ? 'ONLINE' : 'OFFLINE'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono">{d.pendingCount}</td>
                        <td className="py-2.5 px-3 font-mono">
                          <span className="text-[#166534]">{d.syncTotal}</span> / <span className="text-[#B91C1C]">{d.syncFailed}</span>
                        </td>
                        <td className="py-2.5 pl-3 font-mono text-[10px] text-[#5F6E67]">
                          {d.lastSyncAt ? new Date(d.lastSyncAt).toLocaleTimeString('en-IN', { hour12: false }) : 'Never'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel title="Unified Audit Log (Integrity & Sync Events)" subtitle={`${auditLogs.length} latest entries`}>
            <div className="max-h-72 overflow-y-auto divide-y divide-[#EFF2EF] text-[11px]">
              {auditLogs.map((log) => (
                <div key={log.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <span className="font-mono text-[10px] font-bold text-[#1F6B4E]">{log.action}</span>{' '}
                    <span className="text-[#14231D]">{log.details}</span>
                    <div className="font-mono text-[9px] text-[#7A8781]">
                      {log.actor} · {log.deviceId} {log.checksumSha256 ? `· sha256:${log.checksumSha256.slice(0, 10)}…` : ''}
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-[#6B7972]">
                    {new Date(log.timestamp).toLocaleTimeString('en-IN', { hour12: false })}
                  </span>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      )}

      {/* TAB 6: HYBRID AI MODE */}
      {tab === 'ai' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <Panel title="Offline Local ML Engine" subtitle="Runs directly in browser with zero internet">
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between rounded-lg border border-[#C6E6D6] bg-[#E6F4EE] px-3 py-2 text-[#166534]">
                  <span className="font-semibold flex items-center gap-1.5"><Cpu className="h-4 w-4" /> READY OFFLINE</span>
                  <span className="font-mono text-[10px]">{modelInfo.modelName} v{modelInfo.version}</span>
                </div>
                <p className="text-[11px] text-[#4B5E56]">
                  Uses exact exported parameters from <code>spread_transition_model.joblib</code> (verified 0.00e+00 numerical error vs scikit-learn).
                  Threshold: <strong>{modelInfo.optimalThreshold}</strong> · Features: {modelInfo.featureCount}.
                </p>
                <p className="text-[11px] text-[#9A6008]">
                  Unavailable offline: Blackout Bayesian fusion, Hungarian+Dijkstra optimiser, and Adaption Labs cloud LLM adaptation.
                </p>
              </div>
            </Panel>

            <Panel title="Online Backend AI & Adaption Labs" subtitle="Full server-side intelligence when linked">
              <div className="space-y-2 text-xs">
                <div className={`flex items-center justify-between rounded-lg border px-3 py-2 ${networkMode === 'ONLINE' ? 'border-[#C6E6D6] bg-[#E6F4EE] text-[#166534]' : 'border-[#F4DFB4] bg-[#FEF5E6] text-[#9A6008]'}`}>
                  <span className="font-semibold flex items-center gap-1.5"><Bot className="h-4 w-4" /> {networkMode === 'ONLINE' ? 'CONNECTED' : 'OFFLINE DEGRADED'}</span>
                  <span className="font-mono text-[10px]">{hybridAiStatus?.selectedModel ?? 'Local fallback active'}</span>
                </div>
                <p className="text-[11px] text-[#4B5E56]">
                  When online, FIRELINE unlocks backend scikit-learn ML, Blackout causal assimilation, SciPy Hungarian+Dijkstra optimisation, 7-agent coordination, and Adaption AI dataset/AutoScientist workflows.
                </p>
              </div>
            </Panel>
          </div>

          <Panel title="Run Live Spread-Risk Prediction (Hybrid)" subtitle={`Currently executing via: ${networkMode === 'ONLINE' ? 'ONLINE_BACKEND_ML' : 'OFFLINE_LOCAL_ML'}`}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-5 text-xs">
              <div>
                <label className="text-[10px] text-[#6B7972]">Label</label>
                <input value={aiIncidentLabel} onChange={(e) => setAiIncidentLabel(e.target.value)} className="mt-1 w-full rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-2.5 py-1.5" />
              </div>
              <div>
                <label className="text-[10px] text-[#6B7972]">Fuel Density (0-1)</label>
                <input type="number" step="0.05" min="0" max="1" value={aiFuel} onChange={(e) => setAiFuel(e.target.value)} className="mt-1 w-full rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-2.5 py-1.5 font-mono" />
              </div>
              <div>
                <label className="text-[10px] text-[#6B7972]">Moisture (0-1)</label>
                <input type="number" step="0.02" min="0" max="1" value={aiMoisture} onChange={(e) => setAiMoisture(e.target.value)} className="mt-1 w-full rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-2.5 py-1.5 font-mono" />
              </div>
              <div>
                <label className="text-[10px] text-[#6B7972]">Slope (°)</label>
                <input type="number" step="1" value={aiSlope} onChange={(e) => setAiSlope(e.target.value)} className="mt-1 w-full rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-2.5 py-1.5 font-mono" />
              </div>
              <div>
                <label className="text-[10px] text-[#6B7972]">Wind Toward (m/s)</label>
                <input type="number" step="0.5" value={aiWindMs} onChange={(e) => setAiWindMs(e.target.value)} className="mt-1 w-full rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-2.5 py-1.5 font-mono" />
              </div>
            </div>
            <div className="mt-3">
              <ActionButton variant="primary" onClick={handleRunAi}>
                <Cpu className="h-3.5 w-3.5" /> Run {networkMode === 'ONLINE' ? 'Online Backend' : 'Offline Local'} ML Assessment
              </ActionButton>
            </div>

            {aiPredictions.length > 0 && (
              <div className="mt-4 space-y-2.5">
                {aiPredictions.slice(0, 6).map((p) => (
                  <div key={p.id} className="rounded-xl border border-[#E6ECE8] bg-[#FAFBF9] p-3 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#14231D]">{p.incidentName}</span>
                      <div className="flex items-center gap-2">
                        <span className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${p.mode === 'ONLINE_BACKEND_ML' ? 'bg-[#E6F4EE] text-[#166534]' : 'bg-[#EBF3FD] text-[#1D4ED8]'}`}>
                          {p.mode}
                        </span>
                        <span className="font-mono font-bold text-[#14231D]">{(p.ignitionProbability * 100).toFixed(1)}% ({p.riskLevel})</span>
                      </div>
                    </div>
                    <p className="text-[11px] text-[#4B5E56]">{p.recommendations[0]}</p>
                    <p className="text-[10px] text-[#7A8781]">{p.limitations[0]}</p>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
      )}
    </div>
  )
}

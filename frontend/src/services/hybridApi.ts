import {
  EvidenceRecord,
  FieldIncidentRecord,
  FieldUnitStatusRecord,
  LocalAuditEntry,
  SyncConflictRecord,
} from './localDb'
import { EmergencyProtocol } from '../data/emergencyProtocols'
import { fetchJsonDetailed } from './api'

export interface RegisteredDeviceInfo {
  deviceId: string
  label: string
  deviceType: string
  operatorName: string
  operatorBadgeId?: string | null
  operatorRole?: string | null
  appVersion: string
  registeredAt: string
  lastSeenAt: string
  lastSyncAt?: string | null
  lastSyncStatus: string
  pendingCount: number
  syncTotal: number
  syncFailed: number
  online: boolean
}

export interface SyncBatchResponse {
  deviceId: string
  status: 'SYNCED' | 'PARTIAL' | 'CONFLICT' | 'FAILED'
  summary: {
    total: number
    synced: number
    duplicates: number
    conflicts: number
    failed: number
  }
  results: Array<{
    clientUuid: string
    entityType: string
    entityId?: string
    status: 'SYNCED' | 'CONFLICT' | 'FAILED'
    duplicate: boolean
    outcome: string
    serverVersion?: number
    serverRecord?: Record<string, any>
    conflictId?: string
    error?: string
    message?: string
    serverReceivedAt?: string
  }>
  serverTime: string
}

function authHeaders(sessionToken?: string | null, deviceToken?: string | null): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' }
  if (sessionToken) h.Authorization = `Bearer ${sessionToken}`
  if (deviceToken) h['X-Device-Token'] = deviceToken
  return h
}

export async function probeBackendWithLatency(
  baseUrl: string
): Promise<{ reachable: boolean; latencyMs: number | null; status: string; mode?: string }> {
  const start = performance.now()
  const res = await fetchJsonDetailed<{ status: string; mode?: string }>(`${baseUrl}/api/health`, {}, 2500)
  const latencyMs = Math.round(performance.now() - start)
  if (!res.ok) {
    return { reachable: false, latencyMs: null, status: res.error ?? 'Unreachable' }
  }
  return {
    reachable: true,
    latencyMs,
    status: res.data?.status ?? 'ok',
    mode: res.data?.mode,
  }
}

export async function registerDeviceApi(
  baseUrl: string,
  payload: {
    deviceId: string
    label: string
    deviceType?: string
    operatorName: string
    operatorBadgeId?: string
    operatorRole: string
  }
) {
  return fetchJsonDetailed<{ deviceId: string; label: string; deviceToken: string; serverTime: string }>(
    `${baseUrl}/api/devices/register`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, deviceType: payload.deviceType ?? 'FIELD_WEB', appVersion: '5.0.0' }),
    }
  )
}

export async function createAuthSessionApi(
  baseUrl: string,
  payload: { badgeId: string; deviceId: string; passcode?: string }
) {
  return fetchJsonDetailed<{
    sessionToken: string
    expiresAt: string
    operator: { badgeId: string; name: string; role: string; canApprove: boolean; station: string }
    deviceId: string
  }>(`${baseUrl}/api/auth/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function sendDeviceHeartbeat(
  baseUrl: string,
  deviceId: string,
  payload: { pendingCount: number; syncStatus: string; operatorName?: string }
) {
  return fetchJsonDetailed(`${baseUrl}/api/devices/${encodeURIComponent(deviceId)}/heartbeat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function postSyncBatch(
  baseUrl: string,
  payload: {
    deviceId: string
    operatorName: string
    operatorRole: string
    items: Array<{
      clientUuid: string
      entityType: string
      entityId?: string
      payload: Record<string, any>
      deviceRecordedAt: string
      baseVersion?: number | null
      checksumSha256?: string
    }>
  },
  sessionToken?: string | null,
  deviceToken?: string | null
) {
  return fetchJsonDetailed<SyncBatchResponse>(
    `${baseUrl}/api/sync/batch`,
    {
      method: 'POST',
      headers: authHeaders(sessionToken, deviceToken),
      body: JSON.stringify(payload),
    },
    20000
  )
}

export async function fetchServerSyncStatus(baseUrl: string) {
  return fetchJsonDetailed<Record<string, any>>(`${baseUrl}/api/sync/status`)
}

export async function fetchRegisteredDevices(baseUrl: string) {
  return fetchJsonDetailed<{ items: RegisteredDeviceInfo[]; count: number }>(`${baseUrl}/api/devices`)
}

export async function fetchServerFieldIncidents(baseUrl: string) {
  return fetchJsonDetailed<{ items: FieldIncidentRecord[]; count: number }>(`${baseUrl}/api/field/incidents`)
}

export async function fetchServerIncidentEvidence(baseUrl: string, incidentId: string) {
  return fetchJsonDetailed<{ items: EvidenceRecord[] }>(
    `${baseUrl}/api/field/incidents/${encodeURIComponent(incidentId)}/evidence`
  )
}

export async function fetchServerFieldUnits(baseUrl: string) {
  return fetchJsonDetailed<{ items: FieldUnitStatusRecord[]; count: number }>(`${baseUrl}/api/field/units`)
}

export async function fetchServerConflicts(baseUrl: string) {
  return fetchJsonDetailed<{ items: SyncConflictRecord[] }>(`${baseUrl}/api/sync/conflicts`)
}

export async function resolveServerConflict(
  baseUrl: string,
  conflictId: string,
  payload: {
    strategy: 'KEEP_SERVER' | 'ACCEPT_CLIENT' | 'MERGE'
    mergedPayload?: Record<string, any>
    resolvedBy: string
    role: string
  },
  sessionToken?: string | null,
  deviceToken?: string | null
) {
  return fetchJsonDetailed<Record<string, any>>(
    `${baseUrl}/api/sync/conflicts/${encodeURIComponent(conflictId)}/resolve`,
    {
      method: 'POST',
      headers: authHeaders(sessionToken, deviceToken),
      body: JSON.stringify(payload),
    }
  )
}

export async function fetchServerProtocols(baseUrl: string) {
  return fetchJsonDetailed<{ items: EmergencyProtocol[] }>(`${baseUrl}/api/protocols`)
}

export async function fetchServerAuditLogs(baseUrl: string, limit = 80) {
  return fetchJsonDetailed<{ items: LocalAuditEntry[] }>(`${baseUrl}/api/audit/logs?limit=${limit}`)
}

export async function assessIncidentOnline(
  baseUrl: string,
  payload: {
    fuelDensity: number
    moisture: number
    slopeDeg: number
    windTowardTargetMs: number
    distanceM?: number
    incidentName?: string
    sector?: string
  }
) {
  return fetchJsonDetailed<Record<string, any>>(`${baseUrl}/api/ai/assess-incident`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function fetchHybridAiStatus(baseUrl: string) {
  return fetchJsonDetailed<Record<string, any>>(`${baseUrl}/api/ai/hybrid-status`)
}

export function buildWsUrl(apiBaseUrl: string): string {
  const cleaned = apiBaseUrl.replace(/\/+$/, '')
  if (cleaned.startsWith('https://')) return cleaned.replace('https://', 'wss://') + '/ws/events'
  return cleaned.replace('http://', 'ws://') + '/ws/events'
}

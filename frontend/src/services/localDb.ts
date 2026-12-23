/**
 * Persistent Offline-First Local Database powered by IndexedDB.
 * Stores field incidents, evidence/photos (dataUrl + SHA-256), unit statuses,
 * sync queue items, conflicts, cached protocols, cached map snapshots,
 * offline AI predictions, device identity, and audit logs.
 */

export type HybridSyncStatus = 'PENDING' | 'SYNCING' | 'SYNCED' | 'FAILED' | 'CONFLICT'

export interface FieldIncidentRecord {
  id: string
  clientUuid: string
  name: string
  sector: string
  status: 'ACTIVE' | 'CONTAINING' | 'MONITORING' | 'CONTAINED'
  riskLevel: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL'
  lat: number | null
  lon: number | null
  gpsAccuracyM: number | null
  gpsSource: 'DEVICE_GPS' | 'MANUAL_GRID' | 'UNAVAILABLE'
  gridRow: number
  gridCol: number
  detectionSource: string
  activeAreaHa: number
  notes: string
  reporterName: string
  deviceId: string
  version: number
  checksumSha256?: string
  syncStatus: HybridSyncStatus
  aiRiskScore?: number | null
  aiSource?: string | null
  evidenceCount?: number
  createdAt: string
  updatedAt: string
  serverReceivedAt?: string
}

export interface EvidenceRecord {
  id: string
  clientUuid: string
  incidentId: string
  filename: string
  mimeType: string
  sizeBytes: number
  sha256Hash: string
  dataUrl?: string
  url?: string
  caption: string
  capturedAt: string
  gpsLat: number | null
  gpsLon: number | null
  deviceId: string
  uploadedBy: string
  syncStatus: HybridSyncStatus
  serverReceivedAt?: string
}

export interface FieldUnitStatusRecord {
  unitId: string
  name: string
  unitType: string
  status: 'AVAILABLE' | 'EN_ROUTE' | 'DEPLOYED' | 'STANDBY' | 'MAINTENANCE'
  personnelCount: number
  waterRemainingL: number
  waterCapacityL: number
  assignedIncidentId: string | null
  lat: number | null
  lon: number | null
  equipmentNotes: string
  version: number
  updatedBy: string
  deviceId: string
  clientUuid?: string
  syncStatus?: HybridSyncStatus
  updatedAt: string
  serverReceivedAt?: string
}

export interface SyncQueueItem {
  clientUuid: string
  entityType: 'FIELD_INCIDENT' | 'UNIT_STATUS' | 'EVIDENCE' | 'OBSERVATION'
  entityId: string
  label: string
  payload: Record<string, any>
  baseVersion?: number | null
  checksumSha256?: string
  deviceRecordedAt: string
  status: HybridSyncStatus
  attempts: number
  lastError?: string | null
  nextRetryAt?: string | null
  conflictId?: string | null
  syncedAt?: string | null
}

export interface SyncConflictRecord {
  id: string
  entityType: string
  entityId: string
  clientUuid: string
  deviceId: string
  baseVersion?: number | null
  serverVersion?: number | null
  clientTimestamp: string
  serverTimestamp: string
  clientPayload: Record<string, any>
  serverPayload: Record<string, any>
  reason: string
  status: 'OPEN' | 'RESOLVED'
  resolutionStrategy?: string | null
  resolvedBy?: string | null
  resolvedAt?: string | null
  createdAt: string
}

export interface LocalAuditEntry {
  id: string
  level: 'INFO' | 'WARN' | 'ERROR' | 'AUDIT'
  actor: string
  role: string
  deviceId: string
  action: string
  entityType: string
  entityId: string
  clientUuid?: string | null
  status: string
  details: string
  checksumSha256?: string | null
  timestamp: string
}

export interface OfflineAiPredictionLog {
  id: string
  incidentId?: string
  incidentName: string
  mode: 'OFFLINE_LOCAL_ML' | 'ONLINE_BACKEND_ML'
  ignitionProbability: number
  riskLevel: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL'
  modelName: string
  inputs: Record<string, number>
  recommendations: string[]
  limitations: string[]
  timestamp: string
}

export interface CachedMapSnapshot {
  id: string
  name: string
  gridSize: number
  cellCount: number
  bounds: [[number, number], [number, number]]
  cachedAt: string
  source: string
  sizeKB: number
}

const DB_NAME = 'fireline_hybrid_db'
const DB_VERSION = 1

const STORES = [
  { name: 'incidents', keyPath: 'id' },
  { name: 'evidence', keyPath: 'id' },
  { name: 'units', keyPath: 'unitId' },
  { name: 'syncQueue', keyPath: 'clientUuid' },
  { name: 'conflicts', keyPath: 'id' },
  { name: 'protocols', keyPath: 'id' },
  { name: 'cachedMaps', keyPath: 'id' },
  { name: 'aiPredictions', keyPath: 'id' },
  { name: 'auditLogs', keyPath: 'id' },
  { name: 'meta', keyPath: 'key' },
] as const

export type StoreName = (typeof STORES)[number]['name']

let dbPromise: Promise<IDBDatabase> | null = null

export function openLocalDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable in this browser environment.'))
      return
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      for (const s of STORES) {
        if (!db.objectStoreNames.contains(s.name)) {
          db.createObjectStore(s.name, { keyPath: s.keyPath })
        }
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'))
  })
  return dbPromise
}

export async function idbGetAll<T>(storeName: StoreName): Promise<T[]> {
  const db = await openLocalDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly')
    const req = tx.objectStore(storeName).getAll()
    req.onsuccess = () => resolve((req.result as T[]) ?? [])
    req.onerror = () => reject(req.error)
  })
}

export async function idbPut<T>(storeName: StoreName, value: T): Promise<void> {
  const db = await openLocalDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite')
    tx.objectStore(storeName).put(value)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

export async function idbPutMany<T>(storeName: StoreName, values: T[]): Promise<void> {
  if (values.length === 0) return
  const db = await openLocalDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite')
    const store = tx.objectStore(storeName)
    for (const v of values) store.put(v)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

export async function idbDelete(storeName: StoreName, key: string): Promise<void> {
  const db = await openLocalDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite')
    tx.objectStore(storeName).delete(key)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

export async function idbGetMeta<T>(key: string): Promise<T | null> {
  const db = await openLocalDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('meta', 'readonly')
    const req = tx.objectStore('meta').get(key)
    req.onsuccess = () => resolve(req.result ? (req.result.value as T) : null)
    req.onerror = () => reject(req.error)
  })
}

export async function idbSetMeta<T>(key: string, value: T): Promise<void> {
  await idbPut('meta', { key, value, updatedAt: new Date().toISOString() })
}

export async function idbClearAllHybrid(): Promise<void> {
  const db = await openLocalDb()
  await Promise.all(
    STORES.map(
      (s) =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction(s.name, 'readwrite')
          tx.objectStore(s.name).clear()
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error)
        })
    )
  )
}

export function generateUuid(prefix = 'fl'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export async function sha256Hex(input: string | ArrayBuffer | Uint8Array): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    let bytes: Uint8Array
    if (typeof input === 'string') {
      bytes = new TextEncoder().encode(input)
    } else if (input instanceof Uint8Array) {
      bytes = input
    } else {
      bytes = new Uint8Array(input)
    }
    const copy = new ArrayBuffer(bytes.byteLength)
    new Uint8Array(copy).set(bytes)
    const digest = await crypto.subtle.digest('SHA-256', copy)
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  }
  // Minimal deterministic non-crypto fallback only if Web Crypto is unavailable (e.g., insecure HTTP)
  const str = typeof input === 'string' ? input : String((input as ArrayBuffer).byteLength ?? 0)
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return `fallback-${(h >>> 0).toString(16).padStart(8, '0')}`
}

export function canonicalJson(payload: Record<string, any>): string {
  const sortObj = (val: any): any => {
    if (Array.isArray(val)) return val.map(sortObj)
    if (val && typeof val === 'object') {
      const out: Record<string, any> = {}
      for (const k of Object.keys(val).sort()) {
        out[k] = sortObj(val[k])
      }
      return out
    }
    return val
  }
  return JSON.stringify(sortObj(payload))
}

export async function getOrCreateDeviceIdentity(): Promise<{
  deviceId: string
  label: string
}> {
  const existing = await idbGetMeta<{ deviceId: string; label: string }>('deviceIdentity')
  if (existing?.deviceId) return existing
  const suffix = generateUuid('dev').slice(-6).toUpperCase()
  const identity = {
    deviceId: `FIRELINE-DEV-${suffix}`,
    label: `Field Terminal ${suffix}`,
  }
  await idbSetMeta('deviceIdentity', identity)
  return identity
}

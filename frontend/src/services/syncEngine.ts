/**
 * Reliable Offline-Online Synchronization Engine for FIRELINE.
 *
 * Guarantees:
 * - Persists every queued item in IndexedDB before attempting network transmission.
 * - Recovers interrupted SYNCING items back to PENDING on application restart.
 * - Never discards records on sync failure; tracks attempts, error messages & retry backoff.
 * - Deduplicates via clientUuid (idempotent server API).
 * - Preserves conflicts explicitly instead of silently overwriting newer server data.
 * - Reports truthful progress, counts & timestamps.
 */

import {
  idbGetAll,
  idbPut,
  idbSetMeta,
  SyncQueueItem,
} from './localDb'
import { postSyncBatch } from './hybridApi'

export interface SyncProgress {
  active: boolean
  processed: number
  total: number
  pct: number
  currentLabel: string
}

export interface SyncRunSummary {
  ok: boolean
  synced: number
  duplicates: number
  conflicts: number
  failed: number
  skipped: number
  lastError: string | null
  finishedAt: string
}

const BACKOFF_BASE_MS = 3000
const BACKOFF_MAX_MS = 60000

export function computeNextRetryIso(attempts: number): string {
  const delay = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * Math.pow(2, Math.max(0, attempts - 1)))
  return new Date(Date.now() + delay).toISOString()
}

export async function recoverInterruptedSyncItems(): Promise<SyncQueueItem[]> {
  const items = await idbGetAll<SyncQueueItem>('syncQueue')
  const recovered: SyncQueueItem[] = []
  for (const item of items) {
    if (item.status === 'SYNCING') {
      const reset: SyncQueueItem = {
        ...item,
        status: 'PENDING',
        lastError: 'Previous sync was interrupted; queued automatically for retry.',
      }
      await idbPut('syncQueue', reset)
      recovered.push(reset)
    } else {
      recovered.push(item)
    }
  }
  return recovered.sort((a, b) => b.deviceRecordedAt.localeCompare(a.deviceRecordedAt))
}

export async function runSyncBatchCycle(opts: {
  baseUrl: string
  deviceId: string
  operatorName: string
  operatorRole: string
  sessionToken?: string | null
  deviceToken?: string | null
  forceAllFailed?: boolean
  onProgress?: (p: SyncProgress) => void
  onItemSynced?: (item: SyncQueueItem, serverRecord?: Record<string, any>) => Promise<void>
  onConflict?: (item: SyncQueueItem, conflictId: string, serverRecord?: Record<string, any>, message?: string) => Promise<void>
}): Promise<SyncRunSummary> {
  const all = await idbGetAll<SyncQueueItem>('syncQueue')
  const nowMs = Date.now()

  const candidates = all
    .filter((i) => {
      if (i.status === 'PENDING') return true
      if (i.status === 'FAILED') {
        if (opts.forceAllFailed) return true
        if (!i.nextRetryAt) return true
        return new Date(i.nextRetryAt).getTime() <= nowMs
      }
      return false
    })
    .sort((a, b) => a.deviceRecordedAt.localeCompare(b.deviceRecordedAt))

  if (candidates.length === 0) {
    return {
      ok: true,
      synced: 0,
      duplicates: 0,
      conflicts: 0,
      failed: 0,
      skipped: all.filter((i) => i.status === 'FAILED' || i.status === 'CONFLICT').length,
      lastError: null,
      finishedAt: new Date().toISOString(),
    }
  }

  let synced = 0
  let duplicates = 0
  let conflicts = 0
  let failed = 0
  let lastError: string | null = null

  // Mark items SYNCING in IndexedDB first so crash/restart recovery knows they were in flight
  for (const item of candidates) {
    await idbPut('syncQueue', { ...item, status: 'SYNCING' })
  }

  // Send in small chunks so interrupted connections preserve partial progress
  const CHUNK_SIZE = 5
  let processed = 0

  for (let start = 0; start < candidates.length; start += CHUNK_SIZE) {
    const chunk = candidates.slice(start, start + CHUNK_SIZE)
    opts.onProgress?.({
      active: true,
      processed,
      total: candidates.length,
      pct: Math.round((processed / candidates.length) * 100),
      currentLabel: chunk[0].label,
    })

    const res = await postSyncBatch(
      opts.baseUrl,
      {
        deviceId: opts.deviceId,
        operatorName: opts.operatorName,
        operatorRole: opts.operatorRole,
        items: chunk.map((c) => ({
          clientUuid: c.clientUuid,
          entityType: c.entityType,
          entityId: c.entityId,
          payload: c.payload,
          deviceRecordedAt: c.deviceRecordedAt,
          baseVersion: c.baseVersion,
          checksumSha256: c.checksumSha256,
        })),
      },
      opts.sessionToken,
      opts.deviceToken
    )

    if (!res.ok || !res.data) {
      lastError = res.error ?? 'Network unreachable during synchronization.'
      for (const item of chunk) {
        const nextAttempts = item.attempts + 1
        failed++
        await idbPut('syncQueue', {
          ...item,
          status: 'FAILED',
          attempts: nextAttempts,
          lastError,
          nextRetryAt: computeNextRetryIso(nextAttempts),
        })
      }
      processed += chunk.length
      continue
    }

    const resultMap = new Map(res.data.results.map((r) => [r.clientUuid, r]))
    for (const item of chunk) {
      const r = resultMap.get(item.clientUuid)
      if (!r) {
        const nextAttempts = item.attempts + 1
        failed++
        lastError = 'Missing server acknowledgement for queued item.'
        await idbPut('syncQueue', {
          ...item,
          status: 'FAILED',
          attempts: nextAttempts,
          lastError,
          nextRetryAt: computeNextRetryIso(nextAttempts),
        })
      } else if (r.status === 'SYNCED') {
        if (r.duplicate) duplicates++
        else synced++
        const updatedItem: SyncQueueItem = {
          ...item,
          status: 'SYNCED',
          attempts: item.attempts + 1,
          lastError: null,
          nextRetryAt: null,
          syncedAt: r.serverReceivedAt ?? new Date().toISOString(),
        }
        await idbPut('syncQueue', updatedItem)
        await opts.onItemSynced?.(updatedItem, r.serverRecord)
      } else if (r.status === 'CONFLICT') {
        conflicts++
        const conflictItem: SyncQueueItem = {
          ...item,
          status: 'CONFLICT',
          attempts: item.attempts + 1,
          conflictId: r.conflictId ?? null,
          lastError: r.message ?? 'Version conflict detected against central server.',
        }
        await idbPut('syncQueue', conflictItem)
        await opts.onConflict?.(conflictItem, r.conflictId ?? 'unknown', r.serverRecord, r.message)
      } else {
        failed++
        const nextAttempts = item.attempts + 1
        lastError = r.error ?? 'Server rejected record.'
        await idbPut('syncQueue', {
          ...item,
          status: 'FAILED',
          attempts: nextAttempts,
          lastError,
          nextRetryAt: computeNextRetryIso(nextAttempts),
        })
      }
    }

    processed += chunk.length
  }

  const finishedAt = new Date().toISOString()
  if (synced > 0 || duplicates > 0) {
    await idbSetMeta('lastSuccessfulSyncAt', finishedAt)
  }

  opts.onProgress?.({
    active: false,
    processed: candidates.length,
    total: candidates.length,
    pct: 100,
    currentLabel: '',
  })

  return {
    ok: failed === 0,
    synced,
    duplicates,
    conflicts,
    failed,
    skipped: 0,
    lastError,
    finishedAt,
  }
}

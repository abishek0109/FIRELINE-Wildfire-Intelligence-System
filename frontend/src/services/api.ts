import { DatasetRecord, PlanDecisionRecord, SystemEvent } from '../types/fireline'

export interface BackendHealth {
  reachable: boolean
  status: string
  mode?: string
  timestamp?: string
}

const DEFAULT_TIMEOUT = 2200

async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = DEFAULT_TIMEOUT): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

export async function checkBackendHealth(baseUrl: string): Promise<BackendHealth> {
  try {
    const res = await fetchWithTimeout(`${baseUrl}/api/health`)
    if (!res.ok) return { reachable: false, status: `HTTP ${res.status}` }
    const data = await res.json()
    return { reachable: true, status: data.status, mode: data.mode, timestamp: data.timestamp }
  } catch {
    return { reachable: false, status: 'Local offline mode' }
  }
}

export async function postPlanDecision(
  baseUrl: string,
  payload: {
    planId: string
    incidentId: string
    planVersion: number
    user: string
    role: string
    decision: 'APPROVE' | 'MODIFY' | 'REJECT'
    comments: string
  }
): Promise<{ ok: boolean; record?: PlanDecisionRecord }> {
  try {
    const res = await fetchWithTimeout(`${baseUrl}/api/plans/decisions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (!res.ok) return { ok: false }
    const record = await res.json()
    return { ok: true, record }
  } catch {
    return { ok: false }
  }
}

export async function postAlertAck(
  baseUrl: string,
  alertId: string,
  incidentId: string,
  user: string
): Promise<boolean> {
  try {
    const res = await fetchWithTimeout(`${baseUrl}/api/alerts/${alertId}/ack`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ incidentId, user }),
    })
    return res.ok
  } catch {
    return false
  }
}

export async function uploadDatasetToBackend(
  baseUrl: string,
  file: File
): Promise<{ ok: boolean; dataset?: DatasetRecord }> {
  try {
    const form = new FormData()
    form.append('file', file)
    const res = await fetchWithTimeout(`${baseUrl}/api/datasets/upload`, {
      method: 'POST',
      body: form,
    }, 6000)
    if (!res.ok) return { ok: false }
    const dataset = await res.json()
    return { ok: true, dataset }
  } catch {
    return { ok: false }
  }
}

export async function fetchBackendEvents(baseUrl: string): Promise<SystemEvent[] | null> {
  try {
    const res = await fetchWithTimeout(`${baseUrl}/api/events`)
    if (!res.ok) return null
    const data = await res.json()
    return Array.isArray(data.items) ? data.items : null
  } catch {
    return null
  }
}

export async function runBackendSimulation(
  baseUrl: string,
  params: {
    ignitionRow: number
    ignitionCol: number
    steps: number
    windSpeedKmh: number
    windDirDeg: number
    moisturePct: number
    suppressionStrength?: number
  }
): Promise<unknown | null> {
  try {
    const res = await fetchWithTimeout(`${baseUrl}/api/simulation/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    }, 4500)
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

import { DatasetRecord, PlanDecisionRecord, SystemEvent } from '../types/fireline'

export interface BackendHealth {
  reachable: boolean
  status: string
  mode?: string
  timestamp?: string
}

const DEFAULT_TIMEOUT = 2600

async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = DEFAULT_TIMEOUT): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchJson<T>(url: string, options: RequestInit = {}, timeoutMs = 4500): Promise<T | null> {
  try {
    const res = await fetchWithTimeout(url, options, timeoutMs)
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  }
}

export async function fetchJsonDetailed<T>(
  url: string,
  options: RequestInit = {},
  timeoutMs = 8000
): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
  try {
    const res = await fetchWithTimeout(url, options, timeoutMs)
    const body = await res.json().catch(() => null)
    if (!res.ok) {
      const msg =
        body?.detail?.message ??
        (typeof body?.detail === 'string' ? body.detail : `HTTP ${res.status}`)
      return { ok: false, status: res.status, error: msg }
    }
    return { ok: true, status: res.status, data: body as T }
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Backend unreachable (offline mode)',
    }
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
  const res = await fetchJsonDetailed<PlanDecisionRecord>(`${baseUrl}/api/plans/decisions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return res.ok ? { ok: true, record: res.data } : { ok: false }
}

export async function postAlertAck(
  baseUrl: string,
  alertId: string,
  incidentId: string,
  user: string
): Promise<boolean> {
  const res = await fetchJsonDetailed(`${baseUrl}/api/alerts/${alertId}/ack`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ incidentId, user }),
  })
  return res.ok
}

export async function uploadDatasetToBackend(
  baseUrl: string,
  file: File
): Promise<{ ok: boolean; dataset?: DatasetRecord }> {
  const form = new FormData()
  form.append('file', file)
  const res = await fetchJsonDetailed<DatasetRecord>(
    `${baseUrl}/api/datasets/upload`,
    { method: 'POST', body: form },
    6000
  )
  return res.ok ? { ok: true, dataset: res.data } : { ok: false }
}

export async function fetchBackendEvents(baseUrl: string): Promise<SystemEvent[] | null> {
  const data = await fetchJson<{ items?: SystemEvent[] }>(`${baseUrl}/api/events`)
  return Array.isArray(data?.items) ? data!.items : null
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
    useRealTerrain?: boolean
    useMlModel?: boolean
  }
): Promise<unknown | null> {
  return fetchJson(`${baseUrl}/api/simulation/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  })
}

export async function fetchDataQualityReport(baseUrl: string) {
  return fetchJson<Record<string, any>>(`${baseUrl}/api/data/quality-report`)
}

export async function fetchMlMetrics(baseUrl: string) {
  return fetchJson<Record<string, any>>(`${baseUrl}/api/ml/metrics`)
}

export async function fetchBlackoutSummary(baseUrl: string) {
  return fetchJson<Record<string, any>>(`${baseUrl}/api/blackout/summary`, {}, 10000)
}

export async function fetchAllAssessments(baseUrl: string) {
  return fetchJson<{ generatedAt: string; assessments: any[] }>(`${baseUrl}/api/assessments`, {}, 12000)
}

export async function fetchEnginesOverview(baseUrl: string) {
  return fetchJson<{ generatedAt: string; engines: any[]; flow: string[] }>(`${baseUrl}/api/engines`, {}, 12000)
}

export async function fetchBackendComparison(baseUrl: string, params: Record<string, any>) {
  return fetchJson<Record<string, any>>(
    `${baseUrl}/api/scenarios/compare`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params) },
    15000
  )
}

export async function fetchResourceAllocation(baseUrl: string, targetCells: number[][]) {
  return fetchJson<Record<string, any>>(
    `${baseUrl}/api/optimisation/allocate`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ targetCells }) },
    10000
  )
}

export async function fetchAdaptionStatus(baseUrl: string) {
  return fetchJsonDetailed<Record<string, any>>(`${baseUrl}/api/adaption/status`)
}

export async function fetchAdaptionCatalog(baseUrl: string) {
  return fetchJsonDetailed<{ items: any[] }>(`${baseUrl}/api/adaption/datasets/catalog`)
}

export async function fetchAdaptionJobs(baseUrl: string) {
  return fetchJsonDetailed<{ items: any[] }>(`${baseUrl}/api/adaption/jobs`)
}

export async function fetchModelRegistry(baseUrl: string) {
  return fetchJsonDetailed<{ items: any[] }>(`${baseUrl}/api/models`)
}

export async function validateAdaptionDataset(baseUrl: string, path: string) {
  return fetchJsonDetailed<Record<string, any>>(`${baseUrl}/api/adaption/datasets/validate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path, datasetKind: 'auto' }),
  })
}

export async function uploadAdaptionDataset(baseUrl: string, localDatasetId: string) {
  return fetchJsonDetailed<Record<string, any>>(`${baseUrl}/api/adaption/datasets/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ localDatasetId }),
  })
}

export async function approveRegistryModel(
  baseUrl: string,
  modelId: string,
  payload: { approvedBy: string; role: string; comments: string; promoteToActive: boolean }
) {
  return fetchJsonDetailed<Record<string, any>>(`${baseUrl}/api/models/${modelId}/approve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function fetchAdaptionRemoteDatasets(baseUrl: string) {
  return fetchJsonDetailed<{ items: any }>(`${baseUrl}/api/adaption/datasets/remote`)
}

export async function adaptAdaptionDataset(baseUrl: string, datasetId: string, goal: string) {
  return fetchJsonDetailed<Record<string, any>>(`${baseUrl}/api/adaption/datasets/adapt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ datasetId, goal }),
  }, 15000)
}

export async function fetchAdaptionDatasetEvaluation(baseUrl: string, datasetId: string) {
  return fetchJsonDetailed<Record<string, any>>(`${baseUrl}/api/adaption/datasets/${encodeURIComponent(datasetId)}/evaluation`)
}

export async function downloadAdaptionDataset(baseUrl: string, datasetId: string) {
  return fetchJsonDetailed<Record<string, any>>(`${baseUrl}/api/adaption/datasets/${encodeURIComponent(datasetId)}/download`, {
    method: 'POST',
  }, 30000)
}

export async function fetchAdaptionBaseModels(baseUrl: string) {
  return fetchJsonDetailed<{ models: any }>(`${baseUrl}/api/adaption/autoscientist/models`)
}

export async function recommendAdaptionHyperparams(baseUrl: string, datasetId: string, baseModel: string) {
  return fetchJsonDetailed<Record<string, any>>(`${baseUrl}/api/adaption/autoscientist/recommend-hyperparams`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ datasetId, baseModel }),
  })
}

export async function startAutoScientistExperiment(
  baseUrl: string,
  payload: {
    datasetId: string
    baseModel: string
    experimentName: string
    objective: string
    approvedByUser: boolean
  }
) {
  return fetchJsonDetailed<Record<string, any>>(`${baseUrl}/api/adaption/autoscientist/experiments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }, 15000)
}

export async function fetchAdaptionExperiments(baseUrl: string) {
  return fetchJsonDetailed<{ items: any }>(`${baseUrl}/api/adaption/autoscientist/experiments`)
}

export async function cancelAdaptionExperiment(baseUrl: string, experimentId: string) {
  return fetchJsonDetailed<Record<string, any>>(`${baseUrl}/api/adaption/autoscientist/experiments/${encodeURIComponent(experimentId)}/cancel`, {
    method: 'POST',
  })
}

export async function downloadAdaptionArtifact(baseUrl: string, experimentId: string) {
  return fetchJsonDetailed<Record<string, any>>(`${baseUrl}/api/adaption/autoscientist/experiments/${encodeURIComponent(experimentId)}/download`, {
    method: 'POST',
  }, 60000)
}

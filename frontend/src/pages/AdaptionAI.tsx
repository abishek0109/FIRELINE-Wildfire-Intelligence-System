import React, { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  CloudOff,
  Cpu,
  Database,
  Download,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Square,
  Upload,
  XCircle,
} from 'lucide-react'
import { useFireline } from '../store/FirelineContext'
import {
  adaptAdaptionDataset,
  approveRegistryModel,
  cancelAdaptionExperiment,
  downloadAdaptionArtifact,
  downloadAdaptionDataset,
  fetchAdaptionBaseModels,
  fetchAdaptionCatalog,
  fetchAdaptionDatasetEvaluation,
  fetchAdaptionExperiments,
  fetchAdaptionJobs,
  fetchAdaptionRemoteDatasets,
  fetchAdaptionStatus,
  fetchModelRegistry,
  recommendAdaptionHyperparams,
  startAutoScientistExperiment,
  uploadAdaptionDataset,
  validateAdaptionDataset,
} from '../services/api'
import {
  ActionButton,
  DataHonestyBanner,
  MetricCard,
  PageHeader,
  Panel,
} from '../components/ui/Primitives'

export function AdaptionAI() {
  const { settings, isOffline, addEvent } = useFireline()
  const baseUrl = settings.apiBaseUrl

  const [status, setStatus] = useState<any>(null)
  const [catalog, setCatalog] = useState<any[]>([])
  const [remoteDatasets, setRemoteDatasets] = useState<any[]>([])
  const [baseModels, setBaseModels] = useState<any[]>([])
  const [experiments, setExperiments] = useState<any[]>([])
  const [jobs, setJobs] = useState<any[]>([])
  const [models, setModels] = useState<any[]>([])
  const [validationRes, setValidationRes] = useState<any>(null)
  const [actionMsg, setActionMsg] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null)
  const [loading, setLoading] = useState(false)

  // AutoScientist form state
  const [selectedRemoteDsId, setSelectedRemoteDsId] = useState('')
  const [selectedBaseModel, setSelectedBaseModel] = useState('')
  const [experimentName, setExperimentName] = useState('fireline-advisory-assistant-v1')
  const [objective, setObjective] = useState('Grounded wildfire operational explanation & safety-rule QA')
  const [approvedByUser, setApprovedByUser] = useState(false)
  const [hyperparamPreview, setHyperparamPreview] = useState<any>(null)

  const refreshAll = useCallback(async () => {
    setLoading(true)
    const [st, cat, jb, md] = await Promise.all([
      fetchAdaptionStatus(baseUrl),
      fetchAdaptionCatalog(baseUrl),
      fetchAdaptionJobs(baseUrl),
      fetchModelRegistry(baseUrl),
    ])
    const stData = st.ok ? st.data : { connectionState: 'OFFLINE_DEGRADED', error: st.error ?? 'Backend unreachable' }
    setStatus(stData)
    setCatalog(cat.ok && cat.data ? cat.data.items : [])
    setJobs(jb.ok && jb.data ? jb.data.items : [])
    setModels(md.ok && md.data ? md.data.items : [])

    if (stData?.connectionState === 'CONNECTED') {
      const [rds, bms, exps] = await Promise.all([
        fetchAdaptionRemoteDatasets(baseUrl),
        fetchAdaptionBaseModels(baseUrl),
        fetchAdaptionExperiments(baseUrl),
      ])
      const rdList = rds.ok ? (Array.isArray(rds.data?.items) ? rds.data!.items : rds.data?.items?.datasets ?? rds.data?.items?.items ?? []) : []
      const bmList = bms.ok ? (Array.isArray(bms.data?.models) ? bms.data!.models : bms.data?.models?.models ?? bms.data?.models?.data ?? []) : []
      const exList = exps.ok ? (Array.isArray(exps.data?.items) ? exps.data!.items : exps.data?.items?.runs ?? exps.data?.items?.experiments ?? exps.data?.items?.items ?? []) : []
      setRemoteDatasets(rdList)
      setBaseModels(bmList)
      setExperiments(exList)
      if (!selectedRemoteDsId && rdList[0]) {
        setSelectedRemoteDsId(rdList[0].dataset_id ?? rdList[0].id ?? '')
      }
      if (!selectedBaseModel && bmList[0]) {
        setSelectedBaseModel(typeof bmList[0] === 'string' ? bmList[0] : bmList[0].id ?? bmList[0].name ?? '')
      }
    }
    setLoading(false)
  }, [baseUrl, selectedBaseModel, selectedRemoteDsId])

  useEffect(() => {
    if (!isOffline) refreshAll()
  }, [isOffline, refreshAll])

  const handleValidate = async (filename: string) => {
    setActionMsg(null)
    const res = await validateAdaptionDataset(baseUrl, filename)
    if (res.ok && res.data) {
      setValidationRes(res.data)
      setActionMsg({
        type: res.data.compatible ? 'ok' : 'warn',
        text: `${filename}: ${res.data.compatible ? 'COMPATIBLE' : 'BLOCKED'} — ${res.data.reason}`,
      })
    } else {
      setActionMsg({ type: 'err', text: res.error ?? 'Validation requires running FastAPI backend.' })
    }
  }

  const handleUpload = async (localDatasetId: string) => {
    setActionMsg(null)
    const res = await uploadAdaptionDataset(baseUrl, localDatasetId)
    if (res.ok) {
      setActionMsg({ type: 'ok', text: `Submitted ${localDatasetId} to Adaption Adaptive Data (${res.data?.recordCount ?? 0} rows).` })
      addEvent('INFO', 'ADAPTION_AI', `Submitted ${localDatasetId} to Adaption Adaptive Data.`)
    } else {
      setActionMsg({ type: 'warn', text: res.error ?? 'Adaption upload queued or configuration required.' })
    }
    refreshAll()
  }

  const handleAdaptRemote = async (dsId: string) => {
    const res = await adaptAdaptionDataset(baseUrl, dsId, 'Improve grounding and safety-constraint fidelity for wildfire decision-support.')
    setActionMsg(res.ok ? { type: 'ok', text: `Adaptive Data job requested for ${dsId}.` } : { type: 'warn', text: res.error ?? 'Adapt failed.' })
    refreshAll()
  }

  const handleEvalRemote = async (dsId: string) => {
    const res = await fetchAdaptionDatasetEvaluation(baseUrl, dsId)
    if (res.ok) {
      setValidationRes(res.data)
      setActionMsg({ type: 'ok', text: `Retrieved quality evaluation for dataset ${dsId}.` })
    } else {
      setActionMsg({ type: 'warn', text: res.error ?? 'Evaluation not ready or unavailable.' })
    }
  }

  const handleExportRemote = async (dsId: string) => {
    const res = await downloadAdaptionDataset(baseUrl, dsId)
    setActionMsg(res.ok ? { type: 'ok', text: `Exported dataset ${dsId} to ${res.data?.savedPath}.` } : { type: 'warn', text: res.error ?? 'Export failed.' })
  }

  const handleRecommendHp = async () => {
    if (!selectedRemoteDsId || !selectedBaseModel) {
      setActionMsg({ type: 'warn', text: 'Select both a remote dataset ID and base model first.' })
      return
    }
    const res = await recommendAdaptionHyperparams(baseUrl, selectedRemoteDsId, selectedBaseModel)
    if (res.ok) {
      setHyperparamPreview(res.data)
      setActionMsg({ type: 'ok', text: `Retrieved recommended hyperparameters for ${selectedBaseModel}.` })
    } else {
      setActionMsg({ type: 'warn', text: res.error ?? 'Hyperparameter recommendation unavailable.' })
    }
  }

  const handleStartExperiment = async () => {
    if (!selectedRemoteDsId || !selectedBaseModel) {
      setActionMsg({ type: 'warn', text: 'Dataset ID and base model are required.' })
      return
    }
    if (!approvedByUser) {
      setActionMsg({ type: 'warn', text: 'Check the explicit user approval box before launching an AutoScientist training run.' })
      return
    }
    const res = await startAutoScientistExperiment(baseUrl, {
      datasetId: selectedRemoteDsId,
      baseModel: selectedBaseModel,
      experimentName,
      objective,
      approvedByUser,
    })
    setActionMsg(res.ok ? { type: 'ok', text: `AutoScientist experiment submitted.` } : { type: 'warn', text: res.error ?? 'Experiment launch failed.' })
    refreshAll()
  }

  const handleCancelExp = async (expId: string) => {
    const res = await cancelAdaptionExperiment(baseUrl, expId)
    setActionMsg(res.ok ? { type: 'ok', text: `Cancelled experiment ${expId}.` } : { type: 'warn', text: res.error ?? 'Cancel failed.' })
    refreshAll()
  }

  const handleDownloadExp = async (expId: string) => {
    const res = await downloadAdaptionArtifact(baseUrl, expId)
    setActionMsg(res.ok ? { type: 'ok', text: `Downloaded artifact ${expId} and registered as CANDIDATE in Model Registry.` } : { type: 'warn', text: res.error ?? 'Artifact download failed.' })
    refreshAll()
  }

  const handleApproveModel = async (modelId: string, promoteToActive: boolean) => {
    setActionMsg(null)
    const res = await approveRegistryModel(baseUrl, modelId, {
      approvedBy: settings.activeUser.name,
      role: settings.activeUser.role,
      comments: `Reviewed via Adaption AI & Model Registry UI (${promoteToActive ? 'promoted' : 'approved standby'}).`,
      promoteToActive,
    })
    if (res.ok) {
      setActionMsg({ type: 'ok', text: `Model ${modelId} approved by ${settings.activeUser.name}.` })
      refreshAll()
    } else {
      setActionMsg({ type: 'err', text: res.error ?? 'Unable to approve model.' })
    }
  }

  const connState: string = isOffline ? 'OFFLINE_DEGRADED' : status?.connectionState ?? 'CONFIGURATION_REQUIRED'
  const connAccent = connState === 'CONNECTED' ? 'emerald' : connState === 'CONFIGURATION_REQUIRED' ? 'orange' : 'red'

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="PLATFORM / ADAPTION LABS & MODEL REGISTRY"
        title="Adaption AI / Model Training"
        subtitle="Adaptive Data, AutoScientist training orchestration, compatibility guard & central LOCAL + ADAPTION model registry."
        actions={
          <ActionButton variant="secondary" onClick={refreshAll} disabled={loading || isOffline}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh Status
          </ActionButton>
        }
      />

      <DataHonestyBanner
        compact
        text="REAL INTEGRATION, HONEST STATUS — Uses ADAPTION_API_KEY solely in the backend .env (never exposed to browser). Numerical/geospatial CSVs are strictly blocked from Adaptive Data and trained locally with scikit-learn. No fake experiment IDs or progress bars."
      />

      {isOffline && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#F4DFB4] bg-[#FFFBF2] p-3.5 text-xs text-[#8A5A0A]">
          <CloudOff className="h-4 w-4 shrink-0 mt-0.5 text-[#C27803]" />
          <div>
            <strong>Offline Mode Active.</strong> Turn off <em>Force Offline Mode</em> in System Settings with the FastAPI backend running to connect live to Adaption Labs and inspect the SQLite Model Registry. Core 64×64 simulation continues uninterrupted without Adaption.
          </div>
        </div>
      )}

      {actionMsg && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-xs font-medium ${
            actionMsg.type === 'ok'
              ? 'border-[#C1E4D2] bg-[#E6F4EE] text-[#166534]'
              : actionMsg.type === 'warn'
                ? 'border-[#F4DFB4] bg-[#FFFBF2] text-[#8A5A0A]'
                : 'border-[#F6C8C8] bg-[#FEECEC] text-[#991B1B]'
          }`}
        >
          {actionMsg.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Connection state"
          value={connState.replace('_', ' ')}
          sublabel={status?.configured ? 'ADAPTION_API_KEY configured' : 'Set ADAPTION_API_KEY in .env'}
          icon={<Sparkles className="h-5 w-5" />}
          accent={connAccent as any}
        />
        <MetricCard
          label="Registered models"
          value={models.length}
          sublabel={`${models.filter((m) => m.deploymentStatus === 'ACTIVE_PRODUCTION').length} active production`}
          icon={<Cpu className="h-5 w-5" />}
          accent="emerald"
        />
        <MetricCard
          label="Remote datasets"
          value={remoteDatasets.length}
          sublabel={`${catalog.filter((c) => c.compatible).length} eligible local seed`}
          icon={<Database className="h-5 w-5" />}
          accent="cyan"
        />
        <MetricCard
          label="Experiments / Jobs"
          value={`${experiments.length} / ${jobs.length}`}
          sublabel={`${status?.queuedJobsCount ?? 0} queued offline`}
          icon={<Bot className="h-5 w-5" />}
          accent="orange"
        />
      </div>

      {status?.error && (
        <Panel title="Configuration / Connection Warning" subtitle="Adaption external service status">
          <div className="flex items-start gap-2.5 text-xs text-[#8A5A0A]">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#C27803]" />
            <p>{status.error}</p>
          </div>
        </Panel>
      )}

      <Panel
        title="Dataset Compatibility Matrix (Adaptive Data Guard)"
        subtitle="Enforces Adaption's instruction/preference compatibility rule — numerical arrays stay in local ML"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6ECE8] text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                <th className="py-2.5 pr-3">Dataset</th>
                <th className="py-2.5 px-3">Format / Rows</th>
                <th className="py-2.5 px-3">Compatibility</th>
                <th className="py-2.5 px-3">Destination</th>
                <th className="py-2.5 pl-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFF2EF]">
              {catalog.length === 0 ? (
                <tr><td colSpan={5} className="py-6 text-center text-[#66736D]">Connect to the local FastAPI backend to load the compatibility matrix.</td></tr>
              ) : (
                catalog.map((c) => (
                  <tr key={c.id} className="hover:bg-[#F8FAF8]">
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-[#12201B]">{c.name}</div>
                      <div className="font-mono text-[10px] text-[#7A8781]">{c.filename} · {c.provenance}</div>
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px]">{c.format} · {c.recordCount.toLocaleString()}</td>
                    <td className="py-3 px-3">
                      {c.compatible ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#E6F4EE] border border-[#C1E4D2] px-2 py-0.5 text-[10px] font-bold text-[#166534]">
                          <CheckCircle2 className="h-3 w-3" /> ELIGIBLE
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FEECEC] border border-[#F6C8C8] px-2 py-0.5 text-[10px] font-bold text-[#B91C1C]">
                          <XCircle className="h-3 w-3" /> BLOCKED
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono text-[10px] text-[#45564F]">{c.recommendedDestination}</td>
                    <td className="py-3 pl-3 text-right space-x-1.5 whitespace-nowrap">
                      <ActionButton size="xs" variant="secondary" onClick={() => handleValidate(c.filename)}>Validate</ActionButton>
                      <ActionButton size="xs" variant={c.compatible ? 'primary' : 'secondary'} disabled={!c.compatible} onClick={() => handleUpload(c.id)}>
                        <Upload className="h-3 w-3" /> Submit
                      </ActionButton>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {remoteDatasets.length > 0 && (
          <div className="mt-4 pt-3 border-t border-[#E6ECE8] space-y-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">Remote Adaption Datasets ({remoteDatasets.length})</div>
            <div className="space-y-1.5">
              {remoteDatasets.slice(0, 6).map((rd: any) => {
                const rid = rd.dataset_id ?? rd.id
                return (
                  <div key={rid} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E6ECE8] bg-[#FAFBF9] px-3 py-2 text-[11px]">
                    <span className="font-mono font-semibold text-[#14231D]">{rd.name ?? rid} <span className="text-[#7A8781]">({rid})</span></span>
                    <div className="flex gap-1.5">
                      <ActionButton size="xs" variant="secondary" onClick={() => handleAdaptRemote(rid)}>Adapt</ActionButton>
                      <ActionButton size="xs" variant="secondary" onClick={() => handleEvalRemote(rid)}>Evaluate</ActionButton>
                      <ActionButton size="xs" variant="secondary" onClick={() => handleExportRemote(rid)}><Download className="h-3 w-3" /> Export</ActionButton>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
        {validationRes && (
          <pre className="mt-3 max-h-48 overflow-auto rounded-lg border border-[#E6ECE8] bg-[#F8FAF8] p-3 font-mono text-[10px] text-[#283B33]">
            {JSON.stringify(validationRes, null, 2)}
          </pre>
        )}
      </Panel>

      <Panel title="AutoScientist Training Orchestration" subtitle="Requires explicit user approval before starting any billable training experiment">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 text-xs">
          <div className="space-y-3">
            <div>
              <label className="block text-[10px] font-semibold uppercase text-[#6B7972] mb-1">Adaption Dataset ID</label>
              <input
                type="text"
                value={selectedRemoteDsId}
                onChange={(e) => setSelectedRemoteDsId(e.target.value)}
                placeholder="Paste or select dataset ID from Adaptive Data"
                className="w-full rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-3 py-1.5 font-mono text-xs outline-none focus:border-[#1F6B4E] focus:bg-white"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase text-[#6B7972] mb-1">Base Model</label>
              {baseModels.length > 0 ? (
                <select
                  value={selectedBaseModel}
                  onChange={(e) => setSelectedBaseModel(e.target.value)}
                  className="w-full rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-3 py-1.5 font-mono text-xs outline-none focus:border-[#1F6B4E]"
                >
                  {baseModels.map((bm: any, i: number) => {
                    const id = typeof bm === 'string' ? bm : bm.id ?? bm.name ?? `model-${i}`
                    return <option key={id} value={id}>{id}</option>
                  })}
                </select>
              ) : (
                <input
                  type="text"
                  value={selectedBaseModel}
                  onChange={(e) => setSelectedBaseModel(e.target.value)}
                  placeholder="Connect to Adaption API to list supported base models"
                  className="w-full rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-3 py-1.5 font-mono text-xs outline-none focus:border-[#1F6B4E] focus:bg-white"
                />
              )}
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase text-[#6B7972] mb-1">Experiment Name</label>
              <input
                type="text"
                value={experimentName}
                onChange={(e) => setExperimentName(e.target.value)}
                className="w-full rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-3 py-1.5 text-xs outline-none focus:border-[#1F6B4E] focus:bg-white"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase text-[#6B7972] mb-1">Training Objective</label>
              <input
                type="text"
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
                className="w-full rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-3 py-1.5 text-xs outline-none focus:border-[#1F6B4E] focus:bg-white"
              />
            </div>
            <label className="flex items-center gap-2 text-[11px] text-[#283B33] cursor-pointer">
              <input type="checkbox" checked={approvedByUser} onChange={(e) => setApprovedByUser(e.target.checked)} className="h-4 w-4 accent-[#1F6B4E]" />
              <span>I explicitly approve starting an external AutoScientist training run.</span>
            </label>
            <div className="flex flex-wrap gap-2">
              <ActionButton variant="secondary" disabled={isOffline} onClick={handleRecommendHp}>Recommend Hyperparams</ActionButton>
              <ActionButton variant="primary" disabled={isOffline || !approvedByUser} onClick={handleStartExperiment}>
                <Play className="h-3.5 w-3.5" /> Start Experiment
              </ActionButton>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">Active & Past AutoScientist Experiments ({experiments.length})</div>
            {experiments.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#CFD7D2] p-5 text-center text-[11px] text-[#66736D]">
                No remote AutoScientist experiments returned yet.
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {experiments.map((ex: any) => {
                  const eid = ex.experiment_id ?? ex.id
                  return (
                    <div key={eid} className="rounded-lg border border-[#E6ECE8] bg-[#FAFBF9] p-3 text-[11px] space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-[#14231D]">{ex.name ?? eid}</span>
                        <span className="rounded-full bg-[#EBF3FD] px-2 py-0.5 font-mono text-[9px] font-bold text-[#1D4ED8]">{ex.status ?? 'UNKNOWN'}</span>
                      </div>
                      <div className="flex gap-1.5">
                        <ActionButton size="xs" variant="secondary" onClick={() => handleDownloadExp(eid)}><Download className="h-3 w-3" /> Download & Register</ActionButton>
                        <ActionButton size="xs" variant="danger" onClick={() => handleCancelExp(eid)}><Square className="h-3 w-3" /> Cancel</ActionButton>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
            {hyperparamPreview && (
              <pre className="max-h-36 overflow-auto rounded-lg border border-[#E6ECE8] bg-[#F8FAF8] p-2.5 font-mono text-[10px]">
                {JSON.stringify(hyperparamPreview, null, 2)}
              </pre>
            )}
          </div>
        </div>
      </Panel>

      <Panel title="Central Model Registry (LOCAL & ADAPTION)" subtitle="Explicit human approval required before promoting any candidate model to active production">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6ECE8] text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                <th className="py-2.5 pr-3">Model</th>
                <th className="py-2.5 px-3">Source</th>
                <th className="py-2.5 px-3">Metrics (Holdout)</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 pl-3 text-right">Governance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFF2EF]">
              {models.length === 0 ? (
                <tr><td colSpan={5} className="py-6 text-center text-[#66736D]">Connect to the local FastAPI backend to inspect registered LOCAL and ADAPTION models.</td></tr>
              ) : (
                models.map((m) => (
                  <tr key={m.id} className="hover:bg-[#F8FAF8]">
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-[#12201B]">{m.modelName}</div>
                      <div className="font-mono text-[10px] text-[#7A8781]">v{m.version} · {m.artifactPath ?? m.experimentId ?? 'benchmark only'}</div>
                    </td>
                    <td className="py-3 px-3">
                      <span className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${m.source === 'LOCAL' ? 'bg-[#E6F4EE] text-[#166534]' : 'bg-[#EBF3FD] text-[#1D4ED8]'}`}>
                        {m.source}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono text-[10px] text-[#35463F]">
                      {m.metrics?.testRocAuc ? `AUC ${m.metrics.testRocAuc} · PR ${m.metrics.testPrAuc} · Brier ${m.metrics.testBrier}` : 'Pending eval'}
                    </td>
                    <td className="py-3 px-3">
                      <span className={`rounded-full px-2 py-0.5 font-mono text-[9px] font-bold ${m.deploymentStatus === 'ACTIVE_PRODUCTION' ? 'bg-[#1F6B4E] text-white' : 'bg-[#F0F3F1] text-[#4B5E56]'}`}>
                        {m.deploymentStatus}
                      </span>
                    </td>
                    <td className="py-3 pl-3 text-right">
                      {m.deploymentStatus !== 'ACTIVE_PRODUCTION' && settings.activeUser.canApprovePlans ? (
                        <ActionButton size="xs" variant="secondary" onClick={() => handleApproveModel(m.id, true)}>
                          <ShieldCheck className="h-3 w-3 text-[#1F6B4E]" /> Approve & Promote
                        </ActionButton>
                      ) : (
                        <span className="text-[10px] text-[#66736D] font-mono">{m.approvalStatus}</span>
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
  )
}

import React, { useEffect, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CheckCircle2, Cpu, Info, Layers, RefreshCw } from 'lucide-react'
import { useFireline } from '../store/FirelineContext'
import { fetchAllAssessments, fetchEnginesOverview, fetchMlMetrics } from '../services/api'
import cachedWhyAi from '../data/cachedWhyAiSnapshot.json'
import {
  ActionButton,
  DataHonestyBanner,
  MetricCard,
  PageHeader,
  Panel,
} from '../components/ui/Primitives'

export function WhyAI() {
  const { settings, isOffline } = useFireline()
  const [ml, setMl] = useState<any>(cachedWhyAi.ml)
  const [assessments, setAssessments] = useState<any[]>(cachedWhyAi.assessments)
  const [engines, setEngines] = useState<any>(cachedWhyAi.engines)
  const [usingCache, setUsingCache] = useState<boolean>(true)
  const [loading, setLoading] = useState(false)

  const load = async () => {
    setLoading(true)
    const [m, a, e] = await Promise.all([
      fetchMlMetrics(settings.apiBaseUrl),
      fetchAllAssessments(settings.apiBaseUrl),
      fetchEnginesOverview(settings.apiBaseUrl),
    ])
    if (m || a?.assessments?.length || e) {
      setMl(m ?? cachedWhyAi.ml)
      setAssessments(a?.assessments?.length ? a.assessments : cachedWhyAi.assessments)
      setEngines(e ?? cachedWhyAi.engines)
      setUsingCache(false)
    } else {
      setMl(cachedWhyAi.ml)
      setAssessments(cachedWhyAi.assessments)
      setEngines(cachedWhyAi.engines)
      setUsingCache(true)
    }
    setLoading(false)
  }

  useEffect(() => {
    if (!isOffline) {
      load()
    } else {
      setMl(cachedWhyAi.ml)
      setAssessments(cachedWhyAi.assessments)
      setEngines(cachedWhyAi.engines)
      setUsingCache(true)
    }
  }, [isOffline])

  const selectedMetrics = ml?.models?.[ml.selectedBaseModel]?.testMetricsDefault
  const featData = (ml?.featureImportance ?? []).slice(0, 8)

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="INTELLIGENCE / EXPLAINABILITY & GOVERNANCE"
        title="Why AI"
        subtitle="Model benchmarks, feature importance, 7 Assessments (A1–A7), 5 Engines dataflow, assumptions & honest claim boundaries."
        actions={
          <ActionButton variant="secondary" onClick={load} disabled={loading || isOffline}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh Evidence
          </ActionButton>
        }
      />

      <DataHonestyBanner
        compact
        text="TRANSPARENCY & PROVENANCE — Every recommendation traces back to explicit datasets, scenario-grouped ML validation metrics, deterministic safety constraints, and documented limitations."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="Selected local ML" value={ml ? 'LogReg Cal.' : 'Offline'} sublabel={usingCache ? `${ml?.selectedModel ?? ''} (cached)` : (ml?.selectedModel ?? 'Live API')} icon={<Cpu className="h-5 w-5" />} accent="emerald" />
        <MetricCard label="Holdout ROC-AUC" value={selectedMetrics?.rocAuc ?? '—'} sublabel="Scenarios 100–119 holdout" icon={<CheckCircle2 className="h-5 w-5" />} accent="cyan" />
        <MetricCard label="Holdout PR-AUC" value={selectedMetrics?.prAuc ?? '—'} sublabel={`Brier ${selectedMetrics?.brierScore ?? '—'}`} icon={<Info className="h-5 w-5" />} accent="orange" />
        <MetricCard label="Assessments A1–A7" value={`${assessments.length || 0}/7`} sublabel="Analytical services" icon={<Layers className="h-5 w-5" />} accent="emerald" />
      </div>

      {featData.length > 0 && (
        <Panel title="Permutation Feature Importance (Holdout Test Set)" subtitle="Drop in ROC-AUC when feature is shuffled (scenarios 100–119)">
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={featData} layout="vertical" margin={{ left: 40 }}>
                <CartesianGrid stroke="#E6ECE8" strokeDasharray="3 3" />
                <XAxis type="number" tick={{ fill: '#5F6E67', fontSize: 11 }} />
                <YAxis type="category" dataKey="feature" width={150} tick={{ fill: '#1F2F2A', fontSize: 11 }} />
                <Tooltip contentStyle={{ background: '#FFFFFF', border: '1px solid #D4DCD7', borderRadius: 8, fontSize: 12 }} />
                <Bar dataKey="importance" fill="#1F6B4E" radius={[0, 5, 5, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      )}

      <Panel title="Five Engines Integrated Flow" subtitle="FIRECAST · FIREGUARD · FIRESENTINEL · FIRETWIN · FIRESHIELD">
        {engines?.engines?.length ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 text-xs">
            {engines.engines.map((eng: any) => (
              <div key={eng.id} className="rounded-xl border border-[#E6ECE8] bg-[#FAFBF9] p-3.5 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-[#1F6B4E]">{eng.id}</span>
                  <span className="rounded-full bg-white border border-[#DCE3DF] px-2 py-0.5 text-[9px] font-mono font-bold text-[#45564F]">
                    {eng.assessmentsConsumed.join(', ')}
                  </span>
                </div>
                <div className="font-semibold text-[#12201B]">{eng.title}</div>
                <p className="text-[11px] text-[#4B5E56]">{eng.summary}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-[#66736D]">Enable local FastAPI backend link in System Settings to inspect live Five Engines and A1–A7 outputs.</p>
        )}
      </Panel>

      {assessments.length > 0 && (
        <Panel title="Seven Assessments (A1–A7) Live Outputs" subtitle="Each assessment reports inputs, method, outputs, explanation & limitations">
          <div className="space-y-2.5 text-xs">
            {assessments.map((a) => (
              <div key={a.id} className="rounded-xl border border-[#E6ECE8] bg-white p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#12201B]"><span className="font-mono text-[#1F6B4E] mr-2">{a.id}</span>{a.name}</span>
                  <span className="rounded-full bg-[#E6F4EE] border border-[#C1E4D2] px-2 py-0.5 font-mono text-[9px] font-bold text-[#166534]">{a.status}</span>
                </div>
                <p className="mt-1 text-[11px] text-[#3B4E46]">{a.explanation}</p>
                <p className="mt-1 font-mono text-[10px] text-[#7A8781]">Source: {a.dataSource}</p>
              </div>
            ))}
          </div>
        </Panel>
      )}
    </div>
  )
}

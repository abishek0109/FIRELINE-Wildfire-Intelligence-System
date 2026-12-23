import React, { useEffect, useState } from 'react'
import { CheckCircle2, EyeOff, Radio, RefreshCw, Wind } from 'lucide-react'
import { useFireline } from '../store/FirelineContext'
import { fetchBlackoutSummary } from '../services/api'
import cachedBlackoutSummary from '../data/cachedBlackoutSummary.json'
import {
  ActionButton,
  DataHonestyBanner,
  DataStatusBadge,
  MetricCard,
  PageHeader,
  Panel,
} from '../components/ui/Primitives'

export function BlackoutIntel() {
  const { settings, isOffline } = useFireline()
  const [summary, setSummary] = useState<any>(cachedBlackoutSummary)
  const [usingCache, setUsingCache] = useState<boolean>(true)
  const [loading, setLoading] = useState(false)

  const load = async () => {
    setLoading(true)
    const data = await fetchBlackoutSummary(settings.apiBaseUrl)
    if (data) {
      setSummary(data)
      setUsingCache(false)
    } else {
      setSummary(cachedBlackoutSummary)
      setUsingCache(true)
    }
    setLoading(false)
  }

  useEffect(() => {
    if (!isOffline) {
      load()
    } else {
      setSummary(cachedBlackoutSummary)
      setUsingCache(true)
    }
  }, [isOffline])

  const agg = summary?.cal01AggregateMetrics ?? {}
  const checkpoints: any[] = summary?.checkpoints ?? []

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="BONUS MISSION / PARTIAL OBSERVABILITY"
        title="The Blackout"
        subtitle="Causal sensor fusion (available_step <= cutoff_step), conflict detection & +30m/+60m forecasts across CAL01, BLIND01 & BLIND02."
        badge={<DataStatusBadge status="CACHED" />}
        actions={
          <ActionButton variant="secondary" onClick={load} disabled={loading || isOffline}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh Summary
          </ActionButton>
        }
      />

      <DataHonestyBanner
        compact
        text="STRICT CAUSAL GUARANTEE — At each checkpoint, only valid packets with available_step <= cutoff_step are assimilated. Corrupted packets (sentinels, negatives, >100%) are quarantined. BLIND01 & BLIND02 ground truth is withheld by organisers."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Causal leakage check"
          value={summary ? (summary.allCausalChecksPassed ? 'PASS' : 'FAIL') : 'Backend'}
          sublabel={`${summary?.checkpointsProcessed ?? 15} checkpoints`}
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent={summary?.allCausalChecksPassed ? 'emerald' : 'default'}
        />
        <MetricCard
          label="CAL01 Affected AUC"
          value={agg.affected_now?.meanRocAuc ?? '—'}
          sublabel={`Brier ${agg.affected_now?.meanBrier ?? '—'} · F1 ${agg.affected_now?.meanF1 ?? '—'}`}
          icon={<Radio className="h-5 w-5" />}
          accent="cyan"
        />
        <MetricCard
          label="CAL01 +30m New AUC"
          value={agg.new_affected_3?.meanRocAuc ?? '—'}
          sublabel={`Brier ${agg.new_affected_3?.meanBrier ?? '—'}`}
          icon={<Wind className="h-5 w-5" />}
          accent="orange"
        />
        <MetricCard
          label="CAL01 +60m New AUC"
          value={agg.new_affected_6?.meanRocAuc ?? '—'}
          sublabel={`Brier ${agg.new_affected_6?.meanBrier ?? '—'}`}
          icon={<EyeOff className="h-5 w-5" />}
          accent="red"
        />
      </div>

      <Panel
        title="Checkpoint Assimilation & Forecast Summary"
        subtitle={
          usingCache
            ? `${summary?.method ?? 'Causal Bayesian fusion'} · Showing verified cached snapshot (offline/static safe)`
            : `${summary?.method ?? 'Causal Bayesian fusion'} · Live FastAPI backend`
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6ECE8] text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                <th className="py-2 pr-3">Scenario / Step</th>
                <th className="py-2 px-3">Packets / Cov.</th>
                <th className="py-2 px-3">Conflicts</th>
                <th className="py-2 px-3">Wind Shift</th>
                <th className="py-2 px-3">Pred. Burn / Aff</th>
                <th className="py-2 pl-3">Pred. +30m / +60m</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFF2EF] font-mono text-[11px]">
              {checkpoints.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center font-sans text-xs text-[#66736D]">
                    Enable local FastAPI backend link in System Settings to load all 15 CAL01/BLIND01/BLIND02 checkpoints.
                  </td>
                </tr>
              ) : (
                checkpoints.map((ck) => (
                  <tr key={`${ck.scenarioId}-${ck.cutoffStep}`} className="hover:bg-[#F8FAF8]">
                    <td className="py-2.5 pr-3 font-semibold text-[#12201B]">
                      {ck.scenarioId} · T+{ck.cutoffMinute}m
                    </td>
                    <td className="py-2.5 px-3 text-[#45564F]">
                      {ck.reconstruction.validPacketsUsed} ({ck.reconstruction.coveragePct}%)
                    </td>
                    <td className="py-2.5 px-3 text-[#B45309]">{ck.reconstruction.conflictsDetected}</td>
                    <td className="py-2.5 px-3">
                      <span className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${ck.weather.windShiftDetected ? 'bg-[#FEF3E6] text-[#B45309]' : 'bg-[#F0F3F1] text-[#5E6D66]'}`}>
                        {ck.weather.windShiftDetected ? 'SHIFT' : 'STEADY'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">{ck.predictedBurningCells} / {ck.predictedAffectedCells}</td>
                    <td className="py-2.5 pl-3 text-[#1F6B4E] font-semibold">
                      +{ck.predictedNew3Cells} / +{ck.predictedNew6Cells}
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

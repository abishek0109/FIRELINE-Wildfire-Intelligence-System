import React, { useEffect, useState } from 'react'
import { Flame, RefreshCw, ShieldCheck } from 'lucide-react'
import { useFireline } from '../store/FirelineContext'
import { fetchJson } from '../services/api'
import {
  ActionButton,
  DataHonestyBanner,
  DataStatusBadge,
  MetricCard,
  PageHeader,
  Panel,
} from '../components/ui/Primitives'

export function Firewall() {
  const { settings, isOffline } = useFireline()
  const [a5, setA5] = useState<any>(null)
  const [loading, setLoading] = useState(false)

  const load = async () => {
    setLoading(true)
    const data = await fetchJson<any>(`${settings.apiBaseUrl}/api/assessments/A5`, {}, 10000)
    setA5(data)
    setLoading(false)
  }

  useEffect(() => {
    if (!isOffline) load()
  }, [isOffline])

  const out = a5?.outputs

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="FIREGUARD / FUEL BREAK DESIGN"
        title="Firewall"
        subtitle="Candidate fuel breaks, defensible spaces & containment corridors tested counterfactually through FireTwin (A5)."
        badge={<DataStatusBadge status="SIMULATED" />}
        actions={
          <ActionButton variant="secondary" onClick={load} disabled={loading || isOffline}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Run Counterfactual Test
          </ActionButton>
        }
      />

      <DataHonestyBanner
        compact
        text="COUNTERFACTUAL TEST (A5) — Compares zero firebreak against a perpendicular downwind fuel break on the processed 64×64 grid under identical seed & weather. Assumes break is built prior to flame arrival (no crew build-time delay modelled)."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="Baseline burn area" value={out ? `${out.baselineAreaHa} ha` : '—'} sublabel="No fuel break (100m)" icon={<Flame className="h-5 w-5" />} accent="red" />
        <MetricCard label="With Firewall break" value={out ? `${out.withFirebreakAreaHa} ha` : '—'} sublabel={`${a5?.inputs?.firebreakCellsCount ?? 9} cells (900m line)`} icon={<ShieldCheck className="h-5 w-5" />} accent="emerald" />
        <MetricCard label="Area saved" value={out ? `${out.areaSavedHa} ha` : '—'} sublabel={out ? `${out.areaReductionPct}% reduction` : 'Connect backend'} icon={<ShieldCheck className="h-5 w-5" />} accent="cyan" />
        <MetricCard label="Field status" value={out ? 'REVIEW' : 'OFFLINE'} sublabel="Human terrain check req." icon={<ShieldCheck className="h-5 w-5" />} accent="orange" />
      </div>

      <Panel title="A5 Assessment Explanation & Candidate Cells" subtitle={a5?.method ?? 'Enable local FastAPI backend link in System Settings to execute live A5 counterfactual.'}>
        <p className="text-xs text-[#263B32] leading-relaxed">
          {a5?.explanation ?? 'Firewall evaluates perpendicular downwind containment lines using the ML-coupled 64×64 simulator (backend/app/assessments.py).'}
        </p>
        {out?.firebreakCells && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {out.firebreakCells.map((cell: any) => (
              <span key={cell.cellId} className="rounded-md border border-[#C6E6D6] bg-[#E6F4EE] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#166534]">
                {cell.cellId} ({cell.row},{cell.col})
              </span>
            ))}
          </div>
        )}
        {a5?.limitations && (
          <ul className="mt-3 space-y-1 text-[11px] text-[#66736D]">
            {a5.limitations.map((l: string, i: number) => <li key={i}>• {l}</li>)}
          </ul>
        )}
      </Panel>
    </div>
  )
}

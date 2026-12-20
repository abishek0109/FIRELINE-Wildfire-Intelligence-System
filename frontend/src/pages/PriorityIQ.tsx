import React, { useMemo, useState } from 'react'
import { ArrowUpDown, Filter, MapPin, ShieldAlert, Trees } from 'lucide-react'
import { useFireline } from '../store/FirelineContext'
import { VulnerableAsset } from '../types/fireline'
import {
  DataHonestyBanner,
  DataStatusBadge,
  MetricCard,
  PageHeader,
  Panel,
  RiskBadge,
} from '../components/ui/Primitives'

type SortField = 'priorityScore' | 'vulnerabilityScore' | 'arrivalEstimateMin'

export function PriorityIQ() {
  const { assets, globalSearch, setSelectedCell, setActivePage } = useFireline()
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL')
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL')
  const [sortBy, setSortBy] = useState<SortField>('priorityScore')
  const [sortAsc, setSortAsc] = useState(false)

  const filtered = useMemo(() => {
    const q = globalSearch.trim().toLowerCase()
    return assets
      .filter((a) => (categoryFilter === 'ALL' ? true : a.category === categoryFilter))
      .filter((a) => (priorityFilter === 'ALL' ? true : a.priorityClass === priorityFilter))
      .filter((a) =>
        !q ? true : a.name.toLowerCase().includes(q) || a.category.toLowerCase().includes(q) || a.protectionNotes.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const av = a[sortBy] ?? 9999
        const bv = b[sortBy] ?? 9999
        return sortAsc ? av - bv : bv - av
      })
  }, [assets, categoryFilter, globalSearch, priorityFilter, sortAsc, sortBy])

  const p1Count = assets.filter((a) => a.priorityClass === 'P1_IMMEDIATE').length
  const settlementCount = assets.filter((a) => a.category === 'SETTLEMENT').length
  const ecoCount = assets.filter((a) => a.category === 'ECOLOGICAL').length

  const toggleSort = (field: SortField) => {
    if (sortBy === field) setSortAsc((v) => !v)
    else {
      setSortBy(field)
      setSortAsc(field === 'arrivalEstimateMin')
    }
  }

  const pBadge = (p: VulnerableAsset['priorityClass']) => {
    const map: Record<VulnerableAsset['priorityClass'], string> = {
      P1_IMMEDIATE: 'bg-[#FEECEC] text-[#B91C1C] border-[#F6C8C8]',
      P2_URGENT: 'bg-[#FEF3E6] text-[#B45309] border-[#F6D7AE]',
      P3_MONITOR: 'bg-[#EBF3FD] text-[#1D4ED8] border-[#CFE0FA]',
      P4_LOW: 'bg-[#E6F4EE] text-[#166534] border-[#C6E6D6]',
    }
    return <span className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${map[p]}`}>{p.replace('_', ' ')}</span>
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="INTELLIGENCE / RISK ASSESSMENT"
        title="Priority IQ"
        subtitle="Ranked exposure matrix for settlements, forest infrastructure, roads and ecological zones."
        badge={<DataStatusBadge status="SIMULATED" />}
      />

      <DataHonestyBanner compact text="DEMO ASSET INVENTORY — Population estimates, vulnerability scores and arrival windows are synthetic demonstration records." />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
        <MetricCard label="Total assets" value={assets.length} sublabel="Configured demo inventory" icon={<MapPin className="h-5 w-5" />} />
        <MetricCard label="P1 immediate" value={p1Count} sublabel="Priority officer review" icon={<ShieldAlert className="h-5 w-5" />} accent="red" />
        <MetricCard label="Settlements" value={settlementCount} sublabel="Exposed & monitored clusters" icon={<Filter className="h-5 w-5" />} accent="orange" />
        <MetricCard label="Ecological zones" value={ecoCount} sublabel="Shola protection zones" icon={<Trees className="h-5 w-5" />} accent="emerald" />
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E4E9E5] bg-white p-3 text-xs shadow-card">
        <span className="flex items-center gap-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
          <Filter className="h-3.5 w-3.5 text-[#1F6B4E]" /> Filter:
        </span>
        {['ALL', 'SETTLEMENT', 'INFRASTRUCTURE', 'UTILITY', 'ROAD', 'ECOLOGICAL'].map((cat) => (
          <button
            key={cat}
            onClick={() => setCategoryFilter(cat)}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
              categoryFilter === cat
                ? 'border-[#1F6B4E] bg-[#1F6B4E] text-white'
                : 'border-[#DCE3DF] bg-[#F8FAF8] text-[#3B4E46] hover:bg-[#EDF2EE]'
            }`}
          >
            {cat}
          </button>
        ))}
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="ml-auto rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-2.5 py-1 text-[11px] font-medium text-[#182B24] outline-none"
        >
          <option value="ALL">All Priorities</option>
          <option value="P1_IMMEDIATE">P1 Immediate</option>
          <option value="P2_URGENT">P2 Urgent</option>
          <option value="P3_MONITOR">P3 Monitor</option>
          <option value="P4_LOW">P4 Low</option>
        </select>
      </div>

      <Panel title="Vulnerable Target Ranking" subtitle={`Showing ${filtered.length} of ${assets.length} targets · Click "Locate" to inspect on Forestverse`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6ECE8] text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                <th className="py-2.5 pr-4">Target</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Exposure</th>
                <th className="py-2.5 px-3">
                  <button onClick={() => toggleSort('arrivalEstimateMin')} className="inline-flex items-center gap-1 hover:text-[#12201B]">
                    ETA <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3">
                  <button onClick={() => toggleSort('vulnerabilityScore')} className="inline-flex items-center gap-1 hover:text-[#12201B]">
                    Vulnerability <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3">
                  <button onClick={() => toggleSort('priorityScore')} className="inline-flex items-center gap-1 hover:text-[#12201B]">
                    Priority <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3">Confidence</th>
                <th className="py-2.5 pl-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFF2EF]">
              {filtered.map((a) => (
                <tr key={a.id} className="hover:bg-[#F8FAF8]">
                  <td className="py-3 pr-4">
                    <div className="font-semibold text-[#14231D]">{a.name}</div>
                    <div className="text-[11px] text-[#66736D] max-w-xs mt-0.5">{a.protectionNotes}</div>
                  </td>
                  <td className="py-3 px-3 font-mono text-[10px] text-[#45564F]">
                    {a.category}
                    {a.populationEstimate && <div className="text-[#7A8781]">~{a.populationEstimate} ppl</div>}
                  </td>
                  <td className="py-3 px-3"><RiskBadge level={a.exposureLevel} /></td>
                  <td className="py-3 px-3 font-mono">
                    {a.arrivalEstimateMin ? (
                      <span className={a.arrivalEstimateMin <= 30 ? 'text-[#DC2626] font-bold' : 'text-[#C2410C] font-semibold'}>
                        +{a.arrivalEstimateMin} min
                      </span>
                    ) : (
                      <span className="text-[#7A8781]">Unlikely</span>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-16 rounded-full bg-[#EAEFEA] overflow-hidden">
                        <div className="h-full bg-[#1F6B4E]" style={{ width: `${a.vulnerabilityScore}%` }} />
                      </div>
                      <span className="font-mono text-[11px] font-semibold text-[#182B24]">{a.vulnerabilityScore}</span>
                    </div>
                  </td>
                  <td className="py-3 px-3">{pBadge(a.priorityClass)}</td>
                  <td className="py-3 px-3 font-mono text-[11px] font-semibold text-[#2563EB]">{a.confidencePct}%</td>
                  <td className="py-3 pl-3 text-right">
                    <button
                      onClick={() => {
                        setSelectedCell([a.gridRow, a.gridCol])
                        setActivePage('forestverse')
                      }}
                      className="rounded-lg border border-[#D4DCD7] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1B2C26] hover:border-[#1F6B4E] hover:bg-[#F3F8F5]"
                    >
                      Locate
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  )
}

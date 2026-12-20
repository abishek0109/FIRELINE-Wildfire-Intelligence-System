import React from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Clock, Droplets, Flame, GitCompareArrows, ShieldCheck, Truck } from 'lucide-react'
import { useFireline } from '../store/FirelineContext'
import { DEMO_SCENARIOS } from '../engine/scenarios'
import {
  ActionButton,
  DataHonestyBanner,
  DataStatusBadge,
  MetricCard,
  PageHeader,
  Panel,
} from '../components/ui/Primitives'

export function ScenarioAnalysis() {
  const { comparisonScenarioId, comparisonResult, runComparisonForScenario } = useFireline()

  const b = comparisonResult.baseline
  const o = comparisonResult.optimised
  const d = comparisonResult.deltas

  const timelineData = b.timeline.map((snap, idx) => ({
    time: `T+${snap.elapsedMin}m`,
    baselineHa: snap.burnedAreaHa,
    optimisedHa: o.timeline[idx]?.burnedAreaHa ?? snap.burnedAreaHa,
  }))

  const barData = [
    { metric: 'Burned (ha)', Baseline: b.burnedAreaHa, Optimised: o.burnedAreaHa },
    { metric: 'Water (kL)', Baseline: b.waterUsedKL, Optimised: o.waterUsedKL },
    { metric: 'Travel (km)', Baseline: b.travelDistanceKm, Optimised: o.travelDistanceKm },
    { metric: 'Protection (%)', Baseline: b.protectionEffectivenessPct, Optimised: o.protectionEffectivenessPct },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="OPERATIONS / SCENARIO COMPARISON"
        title="Scenario Analysis"
        subtitle="Controlled deterministic comparison using identical initial ignition, wind, terrain and moisture conditions."
        badge={<DataStatusBadge status="SIMULATED" />}
        actions={
          <div className="flex items-center gap-2">
            <select
              value={comparisonScenarioId}
              onChange={(e) => runComparisonForScenario(e.target.value)}
              className="rounded-lg border border-[#D4DCD7] bg-white px-3 py-1.5 text-xs font-medium text-[#14231D] outline-none focus:border-[#1F6B4E]"
            >
              {DEMO_SCENARIOS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <ActionButton variant="primary" onClick={() => runComparisonForScenario(comparisonScenarioId)}>
              <GitCompareArrows className="h-3.5 w-3.5" /> Re-run Comparison
            </ActionButton>
          </div>
        }
      />

      <DataHonestyBanner
        compact
        text="CALCULATED DEMONSTRATION DELTAS — Every percentage improvement below is computed directly by running Scenario A (no suppression) and Scenario B (suppression ring = 0.72) from identical initial conditions on the 64×64 grid."
      />

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-xl border border-[#E4E9E5] bg-white px-4 py-2.5 text-[11px] font-mono text-[#4B5E56] shadow-card">
        <span className="text-[#6B7972] uppercase font-sans font-semibold text-[10px]">Identical Initial State:</span>
        <span>Wind: <strong className="text-[#12201B]">{comparisonResult.initialConditions.windSpeedKmh} km/h @ {comparisonResult.initialConditions.windDirDeg}°</strong></span>
        <span>Moisture: <strong className="text-[#12201B]">{comparisonResult.initialConditions.moisturePct}%</strong></span>
        <span>Temp: <strong className="text-[#12201B]">{comparisonResult.initialConditions.tempC}°C</strong></span>
        <span>RH: <strong className="text-[#12201B]">{comparisonResult.initialConditions.humidityPct}%</strong></span>
        <span>Steps: <strong className="text-[#12201B]">{comparisonResult.stepsSimulated} (120 min)</strong></span>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <MetricCard
          label="Area saved"
          value={`${d.burnedAreaReductionPct}%`}
          sublabel={`${b.burnedAreaHa} → ${o.burnedAreaHa} ha`}
          icon={<Flame className="h-5 w-5" />}
          accent={d.burnedAreaReductionPct > 0 ? 'emerald' : 'default'}
        />
        <MetricCard
          label="Containment"
          value={d.containmentTimeSavedMin !== null ? `${d.containmentTimeSavedMin}m` : 'Open'}
          sublabel={`Opt: ${o.containmentTimeMin ? `${o.containmentTimeMin}m` : '>120m'}`}
          icon={<Clock className="h-5 w-5" />}
          accent="cyan"
        />
        <MetricCard
          label="Water delta"
          value={`${d.waterDeltaKL > 0 ? '+' : ''}${d.waterDeltaKL} kL`}
          sublabel={`${b.waterUsedKL} vs ${o.waterUsedKL}`}
          icon={<Droplets className="h-5 w-5" />}
          accent="orange"
        />
        <MetricCard
          label="Resources"
          value={`${b.resourcesUsed} vs ${o.resourcesUsed}`}
          sublabel="Base vs Optimised"
          icon={<Truck className="h-5 w-5" />}
        />
        <MetricCard
          label="Travel dist."
          value={`${o.travelDistanceKm} km`}
          sublabel={`Base: ${b.travelDistanceKm} km`}
          icon={<Truck className="h-5 w-5" />}
        />
        <MetricCard
          label="Protection"
          value={`${d.protectionGainPts >= 0 ? '+' : ''}${d.protectionGainPts} pts`}
          sublabel={`${o.protectedAssetsCount}/${o.totalAssetsCount} safe`}
          icon={<ShieldCheck className="h-5 w-5" />}
          accent={d.protectionGainPts > 0 ? 'emerald' : 'default'}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Panel title="Cumulative Burned Area Trajectory" subtitle="Scenario A (Baseline) vs. Scenario B (Optimised)">
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timelineData}>
                <CartesianGrid stroke="#E6ECE8" strokeDasharray="3 3" />
                <XAxis dataKey="time" tick={{ fill: '#5F6E67', fontSize: 11 }} />
                <YAxis tick={{ fill: '#5F6E67', fontSize: 11 }} unit=" ha" />
                <Tooltip contentStyle={{ background: '#FFFFFF', border: '1px solid #D4DCD7', borderRadius: 8, fontSize: 12, color: '#14231D' }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="baselineHa" name="Scenario A: Baseline" stroke="#DC2626" strokeWidth={2.2} dot={false} isAnimationActive={false} />
                <Line type="monotone" dataKey="optimisedHa" name="Scenario B: Optimised" stroke="#1F6B4E" strokeWidth={2.2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Side-by-Side Performance Metrics" subtitle="Direct comparison of outcome and resource cost">
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barData}>
                <CartesianGrid stroke="#E6ECE8" strokeDasharray="3 3" />
                <XAxis dataKey="metric" tick={{ fill: '#5F6E67', fontSize: 11 }} />
                <YAxis tick={{ fill: '#5F6E67', fontSize: 11 }} />
                <Tooltip contentStyle={{ background: '#FFFFFF', border: '1px solid #D4DCD7', borderRadius: 8, fontSize: 12, color: '#14231D' }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Baseline" fill="#D97706" radius={[5, 5, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="Optimised" fill="#1F6B4E" radius={[5, 5, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <Panel title="Calculated Outcome Matrix" subtitle={`Scenario: ${comparisonResult.scenarioName}`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6ECE8] text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                <th className="py-2.5 pr-4">Metric</th>
                <th className="py-2.5 px-3">Scenario A (Baseline)</th>
                <th className="py-2.5 px-3">Scenario B (Optimised)</th>
                <th className="py-2.5 pl-3">Calculated Delta</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFF2EF] font-mono">
              <tr className="hover:bg-[#F8FAF8]">
                <td className="py-3 pr-4 font-sans font-semibold text-[#14231D]">Total Burned Area</td>
                <td className="py-3 px-3 text-[#B91C1C] font-semibold">{b.burnedAreaHa} ha</td>
                <td className="py-3 px-3 text-[#166534] font-semibold">{o.burnedAreaHa} ha</td>
                <td className="py-3 pl-3 text-[#166534] font-bold">{d.burnedAreaReductionPct}% reduction</td>
              </tr>
              <tr className="hover:bg-[#F8FAF8]">
                <td className="py-3 pr-4 font-sans font-semibold text-[#14231D]">Containment Time</td>
                <td className="py-3 px-3 text-[#35463F]">{b.containmentTimeMin ? `${b.containmentTimeMin} min` : 'Uncontained (>120m)'}</td>
                <td className="py-3 px-3 text-[#35463F]">{o.containmentTimeMin ? `${o.containmentTimeMin} min` : 'Uncontained (>120m)'}</td>
                <td className="py-3 pl-3 text-[#2563EB] font-semibold">{d.containmentTimeSavedMin !== null ? `${d.containmentTimeSavedMin} min saved` : 'Pending full stop'}</td>
              </tr>
              <tr className="hover:bg-[#F8FAF8]">
                <td className="py-3 pr-4 font-sans font-semibold text-[#14231D]">Estimated Water Consumption</td>
                <td className="py-3 px-3 text-[#35463F]">{b.waterUsedKL} kL</td>
                <td className="py-3 px-3 text-[#35463F]">{o.waterUsedKL} kL</td>
                <td className="py-3 pl-3 text-[#B45309] font-semibold">{d.waterDeltaKL >= 0 ? '+' : ''}{d.waterDeltaKL} kL</td>
              </tr>
              <tr className="hover:bg-[#F8FAF8]">
                <td className="py-3 pr-4 font-sans font-semibold text-[#14231D]">Total Travel Distance</td>
                <td className="py-3 px-3 text-[#35463F]">{b.travelDistanceKm} km</td>
                <td className="py-3 px-3 text-[#35463F]">{o.travelDistanceKm} km</td>
                <td className="py-3 pl-3 text-[#5F6E67]">+{(o.travelDistanceKm - b.travelDistanceKm).toFixed(1)} km</td>
              </tr>
              <tr className="hover:bg-[#F8FAF8]">
                <td className="py-3 pr-4 font-sans font-semibold text-[#14231D]">Resources Committed</td>
                <td className="py-3 px-3 text-[#35463F]">{b.resourcesUsed} units</td>
                <td className="py-3 px-3 text-[#35463F]">{o.resourcesUsed} units</td>
                <td className="py-3 pl-3 text-[#5F6E67]">+{o.resourcesUsed - b.resourcesUsed} units</td>
              </tr>
              <tr className="hover:bg-[#F8FAF8]">
                <td className="py-3 pr-4 font-sans font-semibold text-[#14231D]">Asset Protection Effectiveness</td>
                <td className="py-3 px-3 text-[#35463F]">{b.protectionEffectivenessPct}% ({b.protectedAssetsCount}/{b.totalAssetsCount})</td>
                <td className="py-3 px-3 text-[#166534] font-semibold">{o.protectionEffectivenessPct}% ({o.protectedAssetsCount}/{o.totalAssetsCount})</td>
                <td className="py-3 pl-3 text-[#166534] font-bold">{d.protectionGainPts >= 0 ? '+' : ''}{d.protectionGainPts} pts</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  )
}

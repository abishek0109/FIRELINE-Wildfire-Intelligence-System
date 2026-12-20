import React from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertTriangle, Droplets, Gauge, Truck } from 'lucide-react'
import { useFireline } from '../store/FirelineContext'
import {
  DataHonestyBanner,
  DataStatusBadge,
  MetricCard,
  PageHeader,
  Panel,
} from '../components/ui/Primitives'

export function AquaGuard() {
  const { waterSources, units } = useFireline()

  const totalCap = waterSources.reduce((s, w) => s + w.capacityKL, 0)
  const totalAvail = waterSources.reduce((s, w) => s + w.availableKL, 0)
  const totalDemand = waterSources.reduce((s, w) => s + w.estimatedDemandKL, 0)
  const lowSites = waterSources.filter((w) => w.availableKL / w.capacityKL < 0.35).length

  const chartData = waterSources.map((w) => ({
    name: `${w.id} ${w.name.replace(' (Demo)', '').split(' ').slice(0, 2).join(' ')}`,
    availableKL: w.availableKL,
    demandKL: w.estimatedDemandKL,
    capacityKL: w.capacityKL,
  }))

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="OPERATIONS / WATER RESOURCES"
        title="AquaGuard"
        subtitle="Reservoir levels, drafting demand, refill staging and reserve-floor protection rules."
        badge={<DataStatusBadge status="SIMULATED" />}
      />

      <DataHonestyBanner compact text="SIMULATED WATER TELEMETRY — Capacities and demand figures represent local demonstration records, not live SCADA sensors." />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
        <MetricCard label="Total capacity" value={`${totalCap} kL`} sublabel={`${waterSources.length} configured sources`} icon={<Droplets className="h-5 w-5" />} accent="cyan" />
        <MetricCard label="Available now" value={`${totalAvail} kL`} sublabel={`${Math.round((totalAvail / Math.max(1, totalCap)) * 100)}% of storage`} icon={<Gauge className="h-5 w-5" />} accent="emerald" />
        <MetricCard label="Estimated demand" value={`${totalDemand} kL`} sublabel="Current active plan" icon={<Truck className="h-5 w-5" />} accent="orange" />
        <MetricCard label="Low-level alerts" value={lowSites} sublabel="Below 35% reserve watch" icon={<AlertTriangle className="h-5 w-5" />} accent={lowSites > 0 ? 'red' : 'emerald'} />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel title="Source Capacity vs. Estimated Demand" subtitle="Kilolitres (kL) across local supply hubs" className="xl:col-span-7">
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid stroke="#E6ECE8" strokeDasharray="3 3" />
                <XAxis dataKey="name" tick={{ fill: '#5F6E67', fontSize: 10 }} interval={0} />
                <YAxis tick={{ fill: '#5F6E67', fontSize: 11 }} unit=" kL" />
                <Tooltip contentStyle={{ background: '#FFFFFF', border: '1px solid #D4DCD7', borderRadius: 8, fontSize: 12, color: '#14231D' }} />
                <Bar dataKey="availableKL" fill="#1F6B4E" name="Available (kL)" radius={[5, 5, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="demandKL" fill="#D97706" name="Est. Demand (kL)" radius={[5, 5, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Reserve Threshold Monitors" subtitle="RULE-SAFE-03 enforces 20% minimum check-dam reserve" className="xl:col-span-5">
          <div className="space-y-4">
            {waterSources.map((w) => {
              const pct = Math.round((w.availableKL / w.capacityKL) * 100)
              const color = pct < 35 ? '#DC2626' : pct < 60 ? '#D97706' : '#1F6B4E'
              return (
                <div key={w.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#14231D]">{w.name}</span>
                    <span className="font-mono text-[11px] font-semibold" style={{ color }}>
                      {w.availableKL} / {w.capacityKL} kL ({pct}%)
                    </span>
                  </div>
                  <div className="relative h-2.5 w-full rounded-full bg-[#EAEFEA] overflow-hidden">
                    <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: color }} />
                    <div className="absolute top-0 bottom-0 left-[20%] w-0.5 bg-[#12201B]/45" title="20% Minimum Reserve Floor" />
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-[#66736D]">
                    <span>Pump rate: {w.pumpRateLpm} L/min</span>
                    <span>Demand: {w.estimatedDemandKL} kL</span>
                  </div>
                </div>
              )
            })}
          </div>
        </Panel>
      </div>

      <Panel title="Water Source Allocation Registry" subtitle="Refill options and assigned firefighting units">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E6ECE8] text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                <th className="py-2.5 pr-3">ID</th>
                <th className="py-2.5 px-3">Source Name</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Access</th>
                <th className="py-2.5 px-3">Available</th>
                <th className="py-2.5 px-3">Refill Options</th>
                <th className="py-2.5 pl-3">Allocated Units</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFF2EF]">
              {waterSources.map((w) => (
                <tr key={w.id} className="hover:bg-[#F8FAF8]">
                  <td className="py-3 pr-3 font-mono font-bold text-[#1F6B4E]">{w.id}</td>
                  <td className="py-3 px-3 font-semibold text-[#14231D]">{w.name}</td>
                  <td className="py-3 px-3 font-mono text-[10px] text-[#66736D]">{w.type}</td>
                  <td className="py-3 px-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        w.accessStatus === 'LOW_LEVEL'
                          ? 'bg-[#FEECEC] text-[#B91C1C]'
                          : w.accessStatus === 'RESTRICTED'
                            ? 'bg-[#FEF3E6] text-[#B45309]'
                            : 'bg-[#E6F4EE] text-[#166534]'
                      }`}
                    >
                      {w.accessStatus}
                    </span>
                  </td>
                  <td className="py-3 px-3 font-mono text-[#182B24]">{w.availableKL} / {w.capacityKL} kL</td>
                  <td className="py-3 px-3 text-[11px] text-[#5F6E67]">{w.refillOptions.join(' · ')}</td>
                  <td className="py-3 pl-3">
                    {w.allocatedUnits.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {w.allocatedUnits.map((uid) => {
                          const u = units.find((x) => x.id === uid)
                          return (
                            <span key={uid} className="rounded-md bg-[#F2F5F3] border border-[#D9E1DC] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#1B2C26]" title={u?.name}>
                              {uid}
                            </span>
                          )
                        })}
                      </div>
                    ) : (
                      <span className="text-[11px] text-[#7A8781]">Unassigned</span>
                    )}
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

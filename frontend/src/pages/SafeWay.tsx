import React from 'react'
import { AlertTriangle, Clock, ShieldCheck, Users } from 'lucide-react'
import { useFireline } from '../store/FirelineContext'
import {
  ActionButton,
  DataStatusBadge,
  MetricCard,
  PageHeader,
  Panel,
  RiskBadge,
} from '../components/ui/Primitives'

export function SafeWay() {
  const { assets, routes, setActivePage, addEvent, settings } = useFireline()

  const settlements = assets.filter((a) => a.category === 'SETTLEMENT')
  const exposedSettlements = settlements.filter(
    (s) => s.exposureLevel === 'CRITICAL' || s.exposureLevel === 'HIGH'
  )
  const totalPotExposed = exposedSettlements.reduce((sum, s) => sum + (s.populationEstimate ?? 0), 0)

  const handlePrepareBrief = (name: string) => {
    addEvent(
      'AUDIT',
      'SAFEWAY',
      `Advisory evacuation-support brief queued for human review for "${name}" by ${settings.activeUser.name}. NO evacuation order issued.`,
      'SAVED_LOCAL'
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="OPERATIONS / EVACUATION SUPPORT"
        title="SafeWay"
        subtitle="Decision-support exposure windows and egress corridor intelligence requiring authorised human review."
        badge={<DataStatusBadge status="SIMULATED" />}
        actions={
          <ActionButton variant="primary" onClick={() => setActivePage('response-plans')}>
            <ShieldCheck className="h-3.5 w-3.5" /> Open Approval Centre
          </ActionButton>
        }
      />

      <div className="flex items-start gap-3 rounded-xl border border-[#F6C8C8] bg-[#FEECEC] px-4 py-3 text-xs text-[#7F1D1D]">
        <AlertTriangle className="h-4 w-4 shrink-0 text-[#DC2626] mt-0.5" />
        <div>
          <span className="font-bold uppercase tracking-wider text-[#991B1B]">Decision Support Only — No Autonomous Evacuation Orders.</span>{' '}
          FIRELINE never issues, broadcasts, or executes evacuation orders. All exposure estimates, route statuses and risk windows below are simulated advisories requiring verification and formal authorisation by designated emergency officials.
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
        <MetricCard label="Monitored settlements" value={settlements.length} sublabel="Configured demo communities" icon={<Users className="h-5 w-5" />} />
        <MetricCard label="Elevated exposure" value={exposedSettlements.length} sublabel="HIGH or CRITICAL risk" icon={<AlertTriangle className="h-5 w-5" />} accent="red" />
        <MetricCard label="Est. pop. in watch" value={totalPotExposed} sublabel="Synthetic estimate (demo)" icon={<Users className="h-5 w-5" />} accent="orange" />
        <MetricCard label="Orders issued" value={0} sublabel="Autonomous orders disabled" icon={<ShieldCheck className="h-5 w-5" />} accent="emerald" />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {settlements.map((s) => {
          const matchingRoutes = routes.filter((r) => r.targetLabel.toLowerCase().includes(s.name.split(' ')[0].toLowerCase()) || r.feasibility !== 'CLOSED')
          return (
            <Panel
              key={s.id}
              title={s.name}
              subtitle={`Est. population: ~${s.populationEstimate ?? 'N/A'} (demo) · Confidence: ${s.confidencePct}%`}
              badge={<RiskBadge level={s.exposureLevel} />}
            >
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-[#E6ECE8] bg-[#F8FAF8] p-3">
                    <div className="text-[10px] font-semibold uppercase text-[#6B7972]">Predicted Risk Window</div>
                    <div className="mt-1 flex items-center gap-1.5 font-mono text-sm font-bold text-[#12201B]">
                      <Clock className="h-3.5 w-3.5 text-[#C2410C]" />
                      {s.arrivalEstimateMin ? `~${s.arrivalEstimateMin} min` : 'Outside +60m'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#E6ECE8] bg-[#F8FAF8] p-3">
                    <div className="text-[10px] font-semibold uppercase text-[#6B7972]">Uncertainty Band</div>
                    <div className="mt-1 font-mono text-sm font-bold text-[#B45309]">
                      {s.arrivalEstimateMin ? `± ${Math.round(s.arrivalEstimateMin * 0.25)} min` : 'Low'}
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-[#E6ECE8] bg-white p-3 text-[11px] text-[#3B4E46]">
                  {s.protectionNotes}
                </div>

                <div>
                  <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                    Corridor Info (Unverified — Check Field Status)
                  </div>
                  <div className="space-y-1.5">
                    {matchingRoutes.slice(0, 2).map((r) => (
                      <div key={r.id} className="flex items-center justify-between rounded-lg border border-[#E6ECE8] bg-[#F8FAF8] px-3 py-2 text-[11px]">
                        <span className="font-medium text-[#182B24] truncate">{r.name}</span>
                        <span className="font-mono text-[10px] font-semibold text-[#2563EB] shrink-0 ml-2">
                          {r.distanceKm} km · {r.feasibility.replace('_', ' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="rounded-full bg-[#FEF5E6] border border-[#F4DFB4] px-2.5 py-0.5 text-[10px] font-semibold text-[#9A6008]">
                    Requires Authorised Review
                  </span>
                  <ActionButton size="xs" variant="secondary" onClick={() => handlePrepareBrief(s.name)}>
                    Log Advisory Brief
                  </ActionButton>
                </div>
              </div>
            </Panel>
          )
        })}
      </div>
    </div>
  )
}

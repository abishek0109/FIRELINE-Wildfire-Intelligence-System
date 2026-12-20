import React, { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Radio, Search, ShieldAlert } from 'lucide-react'
import { useFireline } from '../store/FirelineContext'
import {
  ActionButton,
  DataHonestyBanner,
  DataStatusBadge,
  MetricCard,
  PageHeader,
  Panel,
} from '../components/ui/Primitives'

export function AlertX() {
  const { alerts, acknowledgeAlert, markAlertRadioConfirmed, globalSearch } = useFireline()
  const [severityFilter, setSeverityFilter] = useState<string>('ALL')
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL')
  const [localSearch, setLocalSearch] = useState('')

  const filtered = useMemo(() => {
    const q = (localSearch || globalSearch).trim().toLowerCase()
    return alerts
      .filter((a) => (severityFilter === 'ALL' ? true : a.severity === severityFilter))
      .filter((a) => (categoryFilter === 'ALL' ? true : a.category === categoryFilter))
      .filter((a) =>
        !q
          ? true
          : a.title.toLowerCase().includes(q) ||
            a.location.toLowerCase().includes(q) ||
            a.id.toLowerCase().includes(q) ||
            a.message.toLowerCase().includes(q)
      )
  }, [alerts, categoryFilter, globalSearch, localSearch, severityFilter])

  const critCount = alerts.filter((a) => a.severity === 'CRITICAL').length
  const highCount = alerts.filter((a) => a.severity === 'HIGH').length
  const unackCount = alerts.filter((a) => !a.acknowledged).length

  const sevStyle = (sev: string) => {
    switch (sev) {
      case 'CRITICAL':
        return 'bg-[#FEECEC] text-[#B91C1C] border-[#F6C8C8]'
      case 'HIGH':
        return 'bg-[#FEF3E6] text-[#B45309] border-[#F6D7AE]'
      case 'WARNING':
        return 'bg-[#FEF8E6] text-[#9A6008] border-[#F2DFB4]'
      default:
        return 'bg-[#EBF3FD] text-[#1D4ED8] border-[#CFE0FA]'
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="OPERATIONS / ALERT MANAGEMENT"
        title="AlertX"
        subtitle="Filtered operational alerts with explicit simulated-local vs. server-acknowledged vs. radio-confirmed status."
        badge={<DataStatusBadge status="SIMULATED" />}
      />

      <DataHonestyBanner
        compact
        text="SIMULATED NOTIFICATIONS — Alerts below are generated locally for demonstration. External SMS, push, or Forest Department transmissions are NOT connected."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
        <MetricCard label="Total alerts" value={alerts.length} sublabel="Active demo alert log" icon={<AlertTriangle className="h-5 w-5" />} />
        <MetricCard label="Critical alerts" value={critCount} sublabel="Safety & growth triggers" icon={<ShieldAlert className="h-5 w-5" />} accent="red" />
        <MetricCard label="High priority" value={highCount} sublabel="Advisory review required" icon={<AlertTriangle className="h-5 w-5" />} accent="orange" />
        <MetricCard label="Unacknowledged" value={unackCount} sublabel="Awaiting officer sign-off" icon={<CheckCircle2 className="h-5 w-5" />} accent={unackCount > 0 ? 'orange' : 'emerald'} />
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E4E9E5] bg-white p-3 text-xs shadow-card">
        <div className="flex items-center gap-1.5 rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-3 py-1.5 flex-1 min-w-[180px] max-w-xs">
          <Search className="h-3.5 w-3.5 text-[#6B7972]" />
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder="Search Alert ID, title, location..."
            className="w-full bg-transparent text-xs text-[#14231D] outline-none placeholder-[#84928C]"
          />
        </div>
        {['ALL', 'CRITICAL', 'HIGH', 'WARNING', 'INFO'].map((sev) => (
          <button
            key={sev}
            onClick={() => setSeverityFilter(sev)}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
              severityFilter === sev
                ? 'border-[#1F6B4E] bg-[#1F6B4E] text-white'
                : 'border-[#DCE3DF] bg-[#F8FAF8] text-[#3B4E46] hover:bg-[#EDF2EE]'
            }`}
          >
            {sev}
          </button>
        ))}
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="ml-auto rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-2.5 py-1 text-[11px] font-medium text-[#182B24] outline-none"
        >
          <option value="ALL">All Categories</option>
          <option value="FIRE_GROWTH">Fire Growth</option>
          <option value="SAFETY">Safety</option>
          <option value="EVACUATION_SUPPORT">Evacuation Support</option>
          <option value="RESOURCE">Resource</option>
          <option value="DATA_QUALITY">Data Quality</option>
        </select>
      </div>

      <Panel title="Operational Alert Stream" subtitle={`${filtered.length} matching alert(s)`}>
        <div className="space-y-2.5">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#66736D]">No alerts match the current filter criteria.</div>
          ) : (
            filtered.map((a) => (
              <div
                key={a.id}
                className={`rounded-xl border p-4 transition-colors ${
                  a.acknowledged ? 'border-[#EAEFEA] bg-[#FAFBF9]' : 'border-[#DCE3DF] bg-white'
                }`}
              >
                <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] font-bold text-[#1F6B4E]">{a.id}</span>
                      <span className="font-mono text-[10px] text-[#7A8781]">{a.incidentId}</span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${sevStyle(a.severity)}`}>
                        {a.severity}
                      </span>
                      <span className="rounded-md bg-[#F2F5F3] border border-[#E2E8E4] px-2 py-0.5 text-[10px] font-medium text-[#3B4E46]">
                        {a.category}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-mono font-semibold ${
                          a.deliveryChannel === 'RADIO_CONFIRMED'
                            ? 'bg-[#EBF3FD] text-[#1D4ED8]'
                            : a.deliveryChannel === 'SERVER_ACK'
                              ? 'bg-[#E6F4EE] text-[#166534]'
                              : 'bg-[#FEF5E6] text-[#9A6008]'
                        }`}
                      >
                        {a.deliveryChannel === 'SIMULATED_LOCAL'
                          ? 'SIMULATED · LOCAL ONLY'
                          : a.deliveryChannel === 'RADIO_CONFIRMED'
                            ? 'RADIO CONFIRMED'
                            : 'SERVER ACK'}
                      </span>
                    </div>
                    <h4 className="text-[14px] font-semibold text-[#12201B]">{a.title}</h4>
                    <p className="text-xs text-[#4B5E56]">{a.message}</p>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#6B7972]">
                      <span>{a.location}</span>
                      <span>Source: {a.source}</span>
                      <span className="font-mono">
                        {new Date(a.timestamp).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })} UTC
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-2">
                    {a.acknowledged ? (
                      <div className="text-right">
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#E6F4EE] px-2.5 py-1 text-[11px] font-semibold text-[#166534]">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Acknowledged
                        </span>
                        <div className="mt-1 text-[10px] text-[#6B7972]">
                          By {a.acknowledgedBy}
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        <ActionButton size="xs" variant="primary" onClick={() => acknowledgeAlert(a.id)}>
                          Acknowledge
                        </ActionButton>
                        <ActionButton size="xs" variant="secondary" onClick={() => markAlertRadioConfirmed(a.id)}>
                          <Radio className="h-3 w-3 text-[#2563EB]" /> Radio Confirm
                        </ActionButton>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </Panel>
    </div>
  )
}

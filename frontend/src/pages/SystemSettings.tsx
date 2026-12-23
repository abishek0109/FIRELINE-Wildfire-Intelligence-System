import React from 'react'
import { RefreshCw, RotateCcw, Server, ShieldCheck, Wifi, WifiOff } from 'lucide-react'
import { useFireline } from '../store/FirelineContext'
import { useHybrid } from '../store/HybridContext'
import { DEMO_USERS } from '../data/seedData'
import { SyncState } from '../types/fireline'
import {
  ActionButton,
  PageHeader,
  Panel,
  SyncStateBadge,
} from '../components/ui/Primitives'

const ALL_SYNC_STATES: Array<{ state: SyncState; note: string }> = [
  { state: 'SAVED_LOCAL', note: 'Stored in browser/local SQLite only. Not sent externally.' },
  { state: 'RADIO_CONFIRMED', note: 'Manually confirmed via voice radio by an authorised operator.' },
  { state: 'SATELLITE_SENT', note: 'Only shown when a real satellite gateway returns confirmation.' },
  { state: 'UPLOAD_PENDING', note: 'Queued locally waiting for backend connectivity.' },
  { state: 'UPLOAD_IN_PROGRESS', note: 'Active HTTP/WebSocket transfer in progress.' },
  { state: 'SERVER_ACK', note: 'Verified acknowledgement returned by the local FastAPI backend.' },
  { state: 'SYNC_FAILED', note: 'Transfer attempted and failed; operator intervention needed.' },
]

export function SystemSettings() {
  const {
    settings,
    updateSettings,
    switchUser,
    backendConnected,
    isOffline,
    lastSyncCheck,
    pendingSyncCount,
    checkConnection,
    flushSyncQueue,
    resetDemoState,
    setActivePage,
  } = useFireline()
  const { syncNow, pendingCount, failedCount, networkMode, lastSuccessfulSyncAt } = useHybrid()

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="PLATFORM / CONFIGURATION"
        title="System Settings"
        subtitle="Configure offline/degraded mode, local FastAPI endpoint, operator role & explicit sync state semantics."
        actions={
          <ActionButton variant="danger" onClick={resetDemoState}>
            <RotateCcw className="h-3.5 w-3.5" /> Reset Demo State
          </ActionButton>
        }
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Panel title="Offline & Degraded Mode" subtitle="Core 64×64 simulation & local planning work without internet">
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between rounded-xl border border-[#E6ECE8] bg-[#F8FAF8] p-3.5">
              <div className="flex items-center gap-3">
                <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${isOffline ? 'bg-[#FEF5E6] text-[#C27803]' : 'bg-[#E6F4EE] text-[#1F6B4E]'}`}>
                  {isOffline ? <WifiOff className="h-4 w-4" /> : <Wifi className="h-4 w-4" />}
                </div>
                <div>
                  <div className="font-semibold text-[#12201B]">
                    {isOffline ? 'Operating Offline / Local Mode' : 'Local FastAPI Backend Linked'}
                  </div>
                  <div className="text-[11px] text-[#66736D]">
                    Pending sync queue: {pendingCount + failedCount} (legacy: {pendingSyncCount}) · Mode: {networkMode} · Last sync:{' '}
                    {lastSuccessfulSyncAt
                      ? new Date(lastSuccessfulSyncAt).toLocaleTimeString('en-IN', { hour12: false })
                      : new Date(lastSyncCheck).toLocaleTimeString('en-IN', { hour12: false })}
                  </div>
                </div>
              </div>
              <ActionButton size="xs" variant="secondary" onClick={checkConnection}>
                <RefreshCw className="h-3 w-3" /> Check
              </ActionButton>
            </div>

            <label className="flex items-center justify-between rounded-xl border border-[#E6ECE8] bg-white p-3.5 cursor-pointer hover:bg-[#FAFBF9]">
              <div>
                <div className="font-semibold text-[#14231D]">Force Offline Mode (Demo Test)</div>
                <div className="text-[11px] text-[#66736D]">Simulate severed link; all changes save locally.</div>
              </div>
              <input
                type="checkbox"
                checked={settings.offlineModeForced}
                onChange={(e) => updateSettings({ offlineModeForced: e.target.checked })}
                className="h-4 w-4 accent-[#1F6B4E]"
              />
            </label>

            <label className="flex items-center justify-between rounded-xl border border-[#E6ECE8] bg-white p-3.5 cursor-pointer hover:bg-[#FAFBF9]">
              <div>
                <div className="font-semibold text-[#14231D]">Optional Online Light Basemap (Leaflet)</div>
                <div className="text-[11px] text-[#66736D]">Off by default so maps render cleanly with zero internet.</div>
              </div>
              <input
                type="checkbox"
                checked={settings.onlineBasemapEnabled}
                onChange={(e) => updateSettings({ onlineBasemapEnabled: e.target.checked })}
                className="h-4 w-4 accent-[#1F6B4E]"
              />
            </label>

            <div>
              <label className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                FastAPI Backend URL
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={settings.apiBaseUrl}
                  onChange={(e) => updateSettings({ apiBaseUrl: e.target.value })}
                  className="flex-1 rounded-lg border border-[#D4DCD7] bg-[#F8FAF8] px-3 py-1.5 font-mono text-xs text-[#14231D] outline-none focus:border-[#1F6B4E] focus:bg-white"
                />
                <ActionButton
                  variant="secondary"
                  onClick={async () => {
                    await flushSyncQueue()
                    await syncNow(true)
                  }}
                >
                  <Server className="h-3.5 w-3.5" /> Sync Queue
                </ActionButton>
                <ActionButton variant="primary" onClick={() => setActivePage('hybrid-sync')}>
                  Open Sync Hub
                </ActionButton>
              </div>
              <p className="mt-1.5 text-[11px] text-[#66736D]">
                Backend reachable:{' '}
                <strong className={backendConnected ? 'text-[#166534]' : 'text-[#B45309]'}>
                  {backendConnected ? 'YES' : 'NO (running standalone in browser)'}
                </strong>
              </p>
            </div>
          </div>
        </Panel>

        <Panel title="Active Operator Profile & Authorisation" subtitle="Controls who may approve/reject response plans">
          <div className="space-y-2.5">
            {DEMO_USERS.map((u) => {
              const active = settings.activeUser.badgeId === u.badgeId
              return (
                <button
                  key={u.badgeId}
                  onClick={() => switchUser(u.badgeId)}
                  className={`flex w-full items-center justify-between rounded-xl border p-3.5 text-left text-xs transition-colors ${
                    active ? 'border-[#1F6B4E] bg-[#F4F9F6]' : 'border-[#E6ECE8] bg-white hover:bg-[#F8FAF8]'
                  }`}
                >
                  <div>
                    <div className="font-semibold text-[#12201B]">{u.name}</div>
                    <div className="text-[11px] text-[#5F6E67]">{u.role} · {u.station}</div>
                  </div>
                  <div className="text-right">
                    <span className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${u.canApprovePlans ? 'bg-[#E6F4EE] text-[#166534]' : 'bg-[#EEF2F0] text-[#5E6D66]'}`}>
                      {u.canApprovePlans ? 'CAN APPROVE' : 'READ-ONLY'}
                    </span>
                    <div className="mt-0.5 font-mono text-[10px] text-[#7A8781]">{u.badgeId}</div>
                  </div>
                </button>
              )
            })}
          </div>
          <div className="mt-3.5 flex items-start gap-2 rounded-lg border border-[#D4E2DA] bg-[#F4F9F6] p-3 text-[11px] text-[#2F4A3E]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#1F6B4E] mt-0.5" />
            <span>
              Safety lock enabled: Deterministic safety rules (RULE-SAFE-01..04) remain active across all profiles and cannot be bypassed via UI or LLM prompt.
            </span>
          </div>
        </Panel>
      </div>

      <Panel title="Synchronisation & Transmission State Legend" subtitle="FIRELINE never displays 'Control room notified' just because data was saved locally">
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
          {ALL_SYNC_STATES.map((s) => (
            <div key={s.state} className="rounded-xl border border-[#E6ECE8] bg-[#FAFBF9] p-3 space-y-1.5">
              <SyncStateBadge state={s.state} />
              <p className="text-[11px] text-[#4B5E56] leading-snug">{s.note}</p>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  )
}

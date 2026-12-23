import React, { useEffect, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  Bell,
  Bot,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  Database,
  Droplets,
  EyeOff,
  Flame,
  GitCompareArrows,
  HelpCircle,
  Layers,
  LayoutDashboard,
  MapPin,
  Menu,
  Play,
  Route,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  ThermometerSun,
  TrendingUp,
  Truck,
  Wifi,
  WifiOff,
  Wind,
  X,
} from 'lucide-react'
import { useFireline } from '../../store/FirelineContext'
import { useHybrid } from '../../store/HybridContext'
import { NavPageId } from '../../types/fireline'
import { DEMO_USERS } from '../../data/seedData'

export const NAV_ITEMS: Array<{
  id: NavPageId
  label: string
  icon: React.ReactNode
  section?: string
}> = [
  { id: 'command-center', label: 'Command Center', icon: <LayoutDashboard className="h-[17px] w-[17px]" />, section: 'COMMAND' },
  { id: 'forestverse', label: 'Forestverse', icon: <Layers className="h-[17px] w-[17px]" />, section: 'INTELLIGENCE' },
  { id: 'flamecast', label: 'Flamecast', icon: <TrendingUp className="h-[17px] w-[17px]" /> },
  { id: 'fire-simulation', label: 'Fire Simulation', icon: <Play className="h-[17px] w-[17px]" /> },
  { id: 'blackout-intel', label: 'The Blackout', icon: <EyeOff className="h-[17px] w-[17px]" /> },
  { id: 'priority-iq', label: 'Priority IQ', icon: <MapPin className="h-[17px] w-[17px]" /> },
  { id: 'why-ai', label: 'Why AI', icon: <HelpCircle className="h-[17px] w-[17px]" /> },
  { id: 'blazenav', label: 'BlazeNav', icon: <Route className="h-[17px] w-[17px]" />, section: 'OPERATIONS' },
  { id: 'resq-ai', label: 'ResQ AI', icon: <Truck className="h-[17px] w-[17px]" /> },
  { id: 'firewall', label: 'Firewall', icon: <Shield className="h-[17px] w-[17px]" /> },
  { id: 'aquaguard', label: 'AquaGuard', icon: <Droplets className="h-[17px] w-[17px]" /> },
  { id: 'safeway', label: 'SafeWay', icon: <ShieldCheck className="h-[17px] w-[17px]" /> },
  { id: 'airwatch', label: 'AirWatch', icon: <CloudOff className="h-[17px] w-[17px]" /> },
  { id: 'alertx', label: 'AlertX', icon: <AlertTriangle className="h-[17px] w-[17px]" /> },
  { id: 'ai-agents', label: 'AI Agent Control', icon: <Bot className="h-[17px] w-[17px]" /> },
  { id: 'scenario-analysis', label: 'Scenario Analysis', icon: <GitCompareArrows className="h-[17px] w-[17px]" /> },
  { id: 'afterburn', label: 'Afterburn', icon: <Activity className="h-[17px] w-[17px]" /> },
  { id: 'adaption-ai', label: 'Adaption AI', icon: <Sparkles className="h-[17px] w-[17px]" />, section: 'PLATFORM' },
  { id: 'hybrid-sync', label: 'Field Sync Hub', icon: <Wifi className="h-[17px] w-[17px]" /> },
  { id: 'data-management', label: 'Data Management', icon: <Database className="h-[17px] w-[17px]" /> },
  { id: 'system-settings', label: 'System Settings', icon: <Settings className="h-[17px] w-[17px]" /> },
]

function getInitials(name: string): string {
  return name
    .split(/\s|\./)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('')
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    activePage,
    setActivePage,
    incidents,
    selectedIncident,
    setSelectedIncidentId,
    alerts,
    simConfig,
    isOffline,
    backendConnected,
    pendingSyncCount,
    settings,
    switchUser,
  } = useFireline()
  const {
    networkMode,
    pendingCount,
    failedCount,
    conflictCount,
    lastSuccessfulSyncAt,
  } = useHybrid()
  const hybridPendingTotal = pendingCount + failedCount + conflictCount

  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [incidentOpen, setIncidentOpen] = useState(false)
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(id)
  }, [])

  const unackCount = alerts.filter((a) => !a.acknowledged).length
  const activeNavLabel =
    activePage === 'command-center'
      ? 'Overview'
      : activePage === 'response-plans'
        ? 'Response Plan Centre'
        : NAV_ITEMS.find((n) => n.id === activePage)?.label ?? 'Overview'

  const handleNav = (id: NavPageId) => {
    setActivePage(id)
    setMobileOpen(false)
  }

  const sidebarContent = (isDrawer = false) => {
    const compact = collapsed && !isDrawer
    return (
      <div className="flex h-full flex-col bg-[#102B24] text-white select-none">
        {/* Brand Row */}
        <div className={`flex h-16 shrink-0 items-center ${compact ? 'justify-center px-2' : 'justify-between px-4'}`}>
          <button
            onClick={() => handleNav('command-center')}
            className="flex items-center gap-3 text-left min-w-0"
            title="FIRELINE Command Center"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2B7A5A] text-white shadow-sm">
              <Flame className="h-5 w-5" />
            </div>
            {!compact && (
              <div className="min-w-0">
                <div className="text-[15px] font-bold tracking-[0.06em] text-white leading-tight">FIRELINE</div>
                <p className="text-[9px] font-medium uppercase tracking-[0.14em] text-[#84A89B] mt-0.5 truncate">
                  Wildfire Intelligence
                </p>
              </div>
            )}
          </button>

          {isDrawer ? (
            <button
              className="rounded-lg p-1.5 text-[#8FB0A4] hover:bg-[#193E34] hover:text-white"
              onClick={() => setMobileOpen(false)}
              aria-label="Close sidebar"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            !compact && (
              <button
                className="rounded-lg p-1.5 text-[#8FB0A4] hover:bg-[#193E34] hover:text-white transition-colors"
                onClick={() => setCollapsed(true)}
                title="Collapse sidebar"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            )
          )}
        </div>

        {/* Expand button when collapsed */}
        {compact && (
          <div className="flex justify-center pb-2">
            <button
              onClick={() => setCollapsed(false)}
              className="rounded-lg p-1.5 text-[#8FB0A4] hover:bg-[#193E34] hover:text-white"
              title="Expand sidebar"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Recessed Active Incident Selector Card */}
        {!compact && (
          <div className="relative px-3.5 pb-4 pt-1">
            <button
              onClick={() => setIncidentOpen((v) => !v)}
              className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#254A40] bg-[#193B32] px-3 py-2.5 text-left transition-colors hover:bg-[#1E453B]"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <span
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                    selectedIncident.riskLevel === 'CRITICAL'
                      ? 'bg-[#F05252]'
                      : selectedIncident.riskLevel === 'HIGH'
                        ? 'bg-[#F59E0B]'
                        : 'bg-[#34D399]'
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[#84A89B]">
                    Active Incident
                  </div>
                  <div className="mt-0.5 truncate text-[12px] font-semibold text-white">
                    {selectedIncident.id} · {selectedIncident.name.replace(' (DEMO)', '')}
                  </div>
                </div>
              </div>
              <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-[#84A89B] transition-transform ${incidentOpen ? 'rotate-180' : ''}`} />
            </button>

            {incidentOpen && (
              <div className="absolute left-3.5 right-3.5 top-full z-50 -mt-2 rounded-xl border border-[#2B564A] bg-[#12332A] p-1.5 shadow-xl">
                {incidents.map((inc) => (
                  <button
                    key={inc.id}
                    onClick={() => {
                      setSelectedIncidentId(inc.id)
                      setIncidentOpen(false)
                    }}
                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] transition-colors ${
                      inc.id === selectedIncident.id
                        ? 'bg-[#1F5142] text-white'
                        : 'text-[#C2D8D0] hover:bg-[#194035] hover:text-white'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        inc.riskLevel === 'CRITICAL'
                          ? 'bg-[#F05252]'
                          : inc.riskLevel === 'HIGH'
                            ? 'bg-[#F59E0B]'
                            : 'bg-[#34D399]'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{inc.id}</div>
                      <div className="truncate text-[10px] text-[#9AB8AD]">{inc.name.replace(' (DEMO)', '')}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Navigation Links */}
        <nav className={`flex-1 overflow-y-auto ${compact ? 'px-2' : 'px-3'} pb-3 space-y-0.5`}>
          {NAV_ITEMS.map((item) => {
            const isActive =
              activePage === item.id ||
              (item.id === 'ai-agents' && activePage === 'response-plans')
            return (
              <React.Fragment key={item.id}>
                {item.section && !compact && (
                  <div className="px-3 pt-4 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#668B7E] first:pt-1">
                    {item.section}
                  </div>
                )}
                <button
                  onClick={() => handleNav(item.id)}
                  title={compact ? item.label : undefined}
                  className={`group flex w-full items-center ${compact ? 'justify-center px-2' : 'justify-between px-3'} rounded-lg py-2 text-[13px] font-medium transition-colors ${
                    isActive
                      ? 'bg-[#1D4B3E] text-white'
                      : 'text-[#B9CFC7] hover:bg-[#173B31] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span className={isActive ? 'text-[#5CE6A0]' : 'text-[#84A89B] group-hover:text-[#CDE3DA]'}>
                      {item.icon}
                    </span>
                    {!compact && <span className="truncate">{item.label}</span>}
                  </span>
                  {!compact && item.id === 'alertx' && unackCount > 0 && (
                    <span className="ml-1 rounded-full bg-[#DC2626] px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                      {unackCount}
                    </span>
                  )}
                  {!compact && item.id === 'hybrid-sync' && hybridPendingTotal > 0 && (
                    <span className={`ml-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums ${failedCount > 0 || conflictCount > 0 ? 'bg-[#DC2626]' : 'bg-[#D97706]'}`}>
                      {hybridPendingTotal}
                    </span>
                  )}
                </button>
              </React.Fragment>
            )
          })}
        </nav>

        {/* Footer Status & User */}
        <div className="shrink-0 border-t border-[#1D4238] bg-[#0C211B] p-3 space-y-2">
          {!compact && (
            <button
              onClick={() => handleNav('hybrid-sync')}
              className="flex w-full items-center justify-between text-[11px] px-1 rounded hover:bg-[#14332B] py-1 transition-colors"
              title="Open Offline-Online Sync Hub"
            >
              <span className="flex items-center gap-1.5 text-[#9AB8AD]">
                {networkMode === 'ONLINE' ? (
                  <Wifi className="h-3.5 w-3.5 text-[#4ADE80]" />
                ) : (
                  <WifiOff className="h-3.5 w-3.5 text-[#F59E0B]" />
                )}
                <span>{networkMode === 'ONLINE' ? 'Hybrid · Online' : networkMode === 'DEGRADED' ? 'Degraded · Local' : 'Offline · Local'}</span>
              </span>
              <span className="font-mono text-[10px] text-[#75978B]">
                {hybridPendingTotal > 0
                  ? `${hybridPendingTotal} queued`
                  : lastSuccessfulSyncAt
                    ? 'SYNC OK'
                    : isOffline || !backendConnected
                      ? `${pendingSyncCount} local`
                      : 'READY'}
              </span>
            </button>
          )}

          <button
            onClick={() => handleNav('system-settings')}
            className={`flex w-full items-center ${compact ? 'justify-center' : 'justify-between'} rounded-xl border border-[#1E443A] bg-[#14332B] px-2.5 py-2 text-left transition-colors hover:bg-[#194035]`}
            title="System Settings & Role"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#2B7A5A] text-[10px] font-bold text-white">
                {getInitials(settings.activeUser.name)}
              </div>
              {!compact && (
                <div className="min-w-0">
                  <div className="truncate text-[12px] font-semibold text-white">{settings.activeUser.name}</div>
                  <div className="truncate text-[10px] text-[#8EB0A3]">{settings.activeUser.role}</div>
                </div>
              )}
            </div>
            {!compact && <Settings className="h-3.5 w-3.5 shrink-0 text-[#84A89B]" />}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#F6F8F6] text-[#14231D]">
      {/* Desktop Sidebar */}
      <aside className={`hidden lg:block shrink-0 h-full transition-all duration-200 ${collapsed ? 'w-[72px]' : 'w-[248px]'}`}>
        {sidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-[#0C211B]/50 backdrop-blur-[1px]" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 w-[264px] max-w-[85vw] h-full shadow-2xl">{sidebarContent(true)}</aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex flex-1 flex-col min-w-0 h-full">
        {/* Clean White Breadcrumb Header */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[#E5E9E5] bg-white px-4 lg:px-7">
          <div className="flex items-center gap-3 min-w-0">
            <button
              className="rounded-lg border border-[#DCE3DF] bg-white p-1.5 text-[#30473E] hover:bg-[#F3F6F4] lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-2 text-[13px] min-w-0">
              <button
                onClick={() => handleNav('command-center')}
                className="font-medium text-[#7A8882] hover:text-[#1F6B4E] transition-colors"
              >
                FIRELINE
              </button>
              <ChevronRight className="h-3.5 w-3.5 text-[#A5B1AC] shrink-0" />
              <span className="font-semibold text-[#14231D] truncate">{activeNavLabel}</span>
            </div>
          </div>

          {/* Right Utilities */}
          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            {/* Data & Hybrid Connectivity Pill */}
            <button
              onClick={() => handleNav('hybrid-sync')}
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[10px] font-bold uppercase tracking-[0.06em] transition-colors ${
                networkMode === 'ONLINE'
                  ? 'border-[#C6E6D6] bg-[#E6F4EE] text-[#166534] hover:bg-[#D5ECE1]'
                  : 'border-[#F4DFB4] bg-[#FEF5E6] text-[#9A6008] hover:bg-[#FCEBD0]'
              }`}
              title="Open Offline-Online Field Sync Hub"
            >
              <span className={`h-1.5 w-1.5 rounded-full ${networkMode === 'ONLINE' ? 'bg-[#16A34A]' : 'bg-[#D97706]'}`} />
              {networkMode === 'ONLINE' ? 'Online · Hybrid' : networkMode === 'DEGRADED' ? 'Degraded · Local' : 'Offline · Local'}
              {hybridPendingTotal > 0 ? ` (${hybridPendingTotal})` : ''}
            </button>

            {/* Compact Environmental Telemetry */}
            <div className="hidden md:flex items-center gap-2.5 text-[12px] font-medium text-[#475851] tabular-nums">
              <span className="inline-flex items-center gap-1">
                <ThermometerSun className="h-3.5 w-3.5 text-[#6E7F78]" />
                {simConfig.tempC}°
              </span>
              <span className="text-[#CBD4CF]">·</span>
              <span className="inline-flex items-center gap-1">
                <Wind className="h-3.5 w-3.5 text-[#6E7F78]" />
                {simConfig.windSpeedKmh} km/h
              </span>
            </div>

            {/* Time */}
            <div className="hidden xl:block font-mono text-[11px] text-[#7A8882] tabular-nums">
              {now.toLocaleTimeString('en-IN', { hour12: false, hour: '2-digit', minute: '2-digit' })} IST
            </div>

            {/* Notification Bell */}
            <div className="relative">
              <button
                onClick={() => {
                  setNotifOpen((v) => !v)
                  setUserMenuOpen(false)
                }}
                className="relative flex h-8 w-8 items-center justify-center rounded-lg text-[#45564F] hover:bg-[#F2F5F3] transition-colors"
                aria-label="Notifications"
              >
                <Bell className="h-[18px] w-[18px]" />
                {unackCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#DC2626] ring-2 ring-white" />
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-[#DCE3DF] bg-white shadow-pop z-40 overflow-hidden">
                  <div className="flex items-center justify-between border-b border-[#EDF0EC] px-4 py-2.5">
                    <span className="text-xs font-semibold text-[#14231D]">Alerts (Simulated) · {unackCount} open</span>
                    <button
                      onClick={() => {
                        setNotifOpen(false)
                        handleNav('alertx')
                      }}
                      className="text-[11px] font-semibold text-[#1F6B4E] hover:underline"
                    >
                      Open AlertX
                    </button>
                  </div>
                  <div className="max-h-64 overflow-y-auto divide-y divide-[#F0F3F0]">
                    {alerts.slice(0, 5).map((a) => (
                      <div key={a.id} className="px-4 py-2.5 text-xs hover:bg-[#F7F9F7]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#14231D] truncate">{a.title}</span>
                          {!a.acknowledged && <span className="h-2 w-2 shrink-0 rounded-full bg-[#DC2626]" />}
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#66736D] truncate">{a.location}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Avatar Profile Switcher */}
            <div className="relative">
              <button
                onClick={() => {
                  setUserMenuOpen((v) => !v)
                  setNotifOpen(false)
                }}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E5EEE9] text-[11px] font-bold text-[#1B4D3E] ring-1 ring-[#D2DFD8] hover:bg-[#D8E6DF] transition-colors"
                title={`${settings.activeUser.name} (${settings.activeUser.role})`}
              >
                {getInitials(settings.activeUser.name)}
              </button>
              {userMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-xl border border-[#DCE3DF] bg-white shadow-pop z-40 overflow-hidden">
                  <div className="border-b border-[#EDF0EC] px-3.5 py-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                      Switch Operator Role (Demo)
                    </p>
                  </div>
                  <div className="p-1.5 space-y-1">
                    {DEMO_USERS.map((u) => (
                      <button
                        key={u.badgeId}
                        onClick={() => {
                          switchUser(u.badgeId)
                          setUserMenuOpen(false)
                        }}
                        className={`flex w-full items-start justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                          settings.activeUser.badgeId === u.badgeId
                            ? 'bg-[#E6F4EE] text-[#112D26]'
                            : 'text-[#394A43] hover:bg-[#F3F6F4]'
                        }`}
                      >
                        <div>
                          <div className="font-semibold">{u.name}</div>
                          <div className="text-[10px] text-[#66736D]">{u.role}</div>
                        </div>
                        <span className={`font-mono text-[9px] font-bold px-1.5 py-0.5 rounded ${u.canApprovePlans ? 'bg-[#D6EDE2] text-[#166534]' : 'bg-[#EEF2F0] text-[#5E6D66]'}`}>
                          {u.canApprovePlans ? 'AUTH' : 'RO'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Content Canvas */}
        <main className="flex-1 overflow-y-auto bg-[#F6F8F6] px-4 py-5 lg:px-8 lg:py-6">
          <div className="mx-auto max-w-[1440px]">
            {children}
          </div>
        </main>
      </div>
    </div>
  )
}

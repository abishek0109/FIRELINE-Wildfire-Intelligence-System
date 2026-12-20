import React from 'react'
import { AlertTriangle, Info, Radio, Server, ShieldAlert, WifiOff } from 'lucide-react'
import { DataSourceStatus, RiskLevel, SyncState } from '../../types/fireline'

export function DataStatusBadge({ status }: { status: DataSourceStatus }) {
  const styles: Record<DataSourceStatus, string> = {
    LIVE: 'bg-[#E6F4EE] text-[#166534] border-[#C6E6D6]',
    CACHED: 'bg-[#EBF3FD] text-[#2563EB] border-[#CFE0FA]',
    SIMULATED: 'bg-[#EBF3FD] text-[#2563EB] border-[#CFE0FA]',
    UNAVAILABLE: 'bg-[#FEECEC] text-[#B91C1C] border-[#F8CECE]',
  }
  const dotStyles: Record<DataSourceStatus, string> = {
    LIVE: 'bg-[#16A34A]',
    CACHED: 'bg-[#2563EB]',
    SIMULATED: 'bg-[#2563EB]',
    UNAVAILABLE: 'bg-[#DC2626]',
  }
  return (
    <span
      className={`inline-flex whitespace-nowrap items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${styles[status]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotStyles[status]}`} />
      {status}
    </span>
  )
}

export function RiskBadge({ level }: { level: RiskLevel }) {
  const styles: Record<RiskLevel, string> = {
    LOW: 'bg-[#E6F4EE] text-[#166534] border-[#C6E6D6]',
    MODERATE: 'bg-[#EBF3FD] text-[#1D4ED8] border-[#CFE0FA]',
    HIGH: 'bg-[#FEF3E6] text-[#B45309] border-[#F6D7AE]',
    CRITICAL: 'bg-[#FEECEC] text-[#B91C1C] border-[#F8CECE]',
  }
  return (
    <span
      className={`inline-flex whitespace-nowrap items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${styles[level]}`}
    >
      {level}
    </span>
  )
}

export function SyncStateBadge({ state }: { state: SyncState }) {
  const meta: Record<SyncState, { label: string; cls: string; icon: React.ReactNode }> = {
    SAVED_LOCAL: {
      label: 'Saved locally',
      cls: 'bg-[#FEF5E6] text-[#9A6008] border-[#F4DFB4]',
      icon: <WifiOff className="h-3 w-3" />,
    },
    RADIO_CONFIRMED: {
      label: 'Radio report confirmed',
      cls: 'bg-[#EBF3FD] text-[#1D4ED8] border-[#CFE0FA]',
      icon: <Radio className="h-3 w-3" />,
    },
    SATELLITE_SENT: {
      label: 'Satellite sent (verified)',
      cls: 'bg-[#E6F4EE] text-[#166534] border-[#C6E6D6]',
      icon: <Server className="h-3 w-3" />,
    },
    UPLOAD_PENDING: {
      label: 'Upload pending',
      cls: 'bg-[#FEF5E6] text-[#9A6008] border-[#F4DFB4]',
      icon: <Info className="h-3 w-3" />,
    },
    UPLOAD_IN_PROGRESS: {
      label: 'Upload in progress',
      cls: 'bg-[#EBF3FD] text-[#1D4ED8] border-[#CFE0FA]',
      icon: <Server className="h-3 w-3" />,
    },
    SERVER_ACK: {
      label: 'Server acknowledged',
      cls: 'bg-[#E6F4EE] text-[#166534] border-[#C6E6D6]',
      icon: <Server className="h-3 w-3" />,
    },
    SYNC_FAILED: {
      label: 'Sync failed',
      cls: 'bg-[#FEECEC] text-[#B91C1C] border-[#F8CECE]',
      icon: <AlertTriangle className="h-3 w-3" />,
    },
  }
  const m = meta[state]
  return (
    <span className={`inline-flex whitespace-nowrap items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${m.cls}`}>
      {m.icon}
      {m.label}
    </span>
  )
}

export function Panel({
  title,
  subtitle,
  action,
  badge,
  footer,
  children,
  className = '',
  noPadding = false,
}: {
  title?: string
  subtitle?: string
  action?: React.ReactNode
  badge?: React.ReactNode
  footer?: React.ReactNode
  children: React.ReactNode
  className?: string
  noPadding?: boolean
}) {
  return (
    <div className={`fl-panel flex flex-col overflow-hidden ${className}`}>
      {(title || action || badge) && (
        <div className="flex items-center justify-between gap-3 border-b border-[#EDF0EC] px-5 py-3.5">
          <div className="min-w-0 flex items-center gap-3">
            <div className="min-w-0">
              {title && <h3 className="truncate text-[14px] font-semibold tracking-tight text-[#14231D]">{title}</h3>}
              {subtitle && <p className="truncate text-[12px] text-[#66736D] mt-0.5">{subtitle}</p>}
            </div>
            {badge && <div className="shrink-0">{badge}</div>}
          </div>
          {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
        </div>
      )}
      <div className={noPadding ? 'flex-1 min-h-0' : 'p-5 flex-1 min-h-0'}>{children}</div>
      {footer && (
        <div className="border-t border-[#EDF0EC] bg-[#FAFBF9] px-5 py-3 text-[11px] leading-relaxed text-[#64716B]">
          {footer}
        </div>
      )}
    </div>
  )
}

export function MetricCard({
  label,
  value,
  sublabel,
  icon,
  accent = 'default',
  badge,
  onClick,
}: {
  label: string
  value: string | number
  sublabel?: string
  icon: React.ReactNode
  accent?: 'default' | 'orange' | 'red' | 'emerald' | 'cyan'
  badge?: React.ReactNode
  onClick?: () => void
}) {
  const iconStyles: Record<string, string> = {
    default: 'bg-[#F0F3F1] text-[#355246]',
    orange: 'bg-[#FEF5E6] text-[#C27803]',
    red: 'bg-[#FEECEC] text-[#DC2626]',
    emerald: 'bg-[#E6F4EE] text-[#1F6B4E]',
    cyan: 'bg-[#EBF3FD] text-[#2563EB]',
  }
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      onClick={onClick}
      className={`fl-card flex items-start gap-3.5 p-4 text-left transition-all ${
        onClick ? 'cursor-pointer hover:border-[#BFD0C7] hover:bg-[#FAFBF9]' : ''
      }`}
    >
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconStyles[accent]}`}>
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-[#5E6D66] leading-snug">{label}</span>
          {badge}
        </div>
        <div className="mt-1 text-[21px] leading-tight font-bold tracking-tight text-[#12201B] tabular-nums">
          {value}
        </div>
        {sublabel && <p className="mt-0.5 text-[11px] leading-snug text-[#7A8781]">{sublabel}</p>}
      </div>
    </Tag>
  )
}

export function DataHonestyBanner({
  text = 'DEMONSTRATION DATA & RULE-BASED SIMULATION — Values shown are synthetic local records for Ooty Hacks 2026. No live satellite feed, trained ML forecast, or autonomous dispatch is active.',
  compact = false,
}: {
  text?: string
  compact?: boolean
}) {
  return (
    <div
      className={`flex items-center gap-2.5 rounded-lg border border-[#F2DFB8] bg-[#FFFBF2] text-[#8A5A0A] ${
        compact ? 'px-3.5 py-2 text-[11px]' : 'px-4 py-2.5 text-xs'
      }`}
    >
      <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#C27803]" />
      <span className="leading-snug">{text}</span>
    </div>
  )
}

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  badge,
  actions,
}: {
  eyebrow?: string
  title: string
  subtitle: string
  badge?: React.ReactNode
  actions?: React.ReactNode
}) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && (
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7972]">
            {eyebrow}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-[26px] leading-tight font-bold tracking-tight text-[#12201B]">{title}</h1>
          {badge}
        </div>
        <p className="mt-1 text-[13px] text-[#5F6E67]">{subtitle}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function ActionButton({
  children,
  onClick,
  variant = 'secondary',
  size = 'sm',
  disabled = false,
  className = '',
  type = 'button',
}: {
  children: React.ReactNode
  onClick?: () => void
  variant?: 'primary' | 'secondary' | 'danger' | 'success' | 'ghost'
  size?: 'xs' | 'sm' | 'md'
  disabled?: boolean
  className?: string
  type?: 'button' | 'submit'
}) {
  const variants: Record<string, string> = {
    primary: 'bg-[#1F6B4E] text-white font-semibold hover:bg-[#18563E] border-transparent shadow-sm',
    secondary: 'bg-white text-[#1B2C26] border-[#D4DCD7] hover:bg-[#F3F6F4] hover:border-[#BCC8C1]',
    danger: 'bg-[#FEECEC] text-[#B91C1C] border-[#F6C8C8] hover:bg-[#FDDCDC]',
    success: 'bg-[#E6F4EE] text-[#166534] border-[#C1E4D2] hover:bg-[#D6EDE2]',
    ghost: 'bg-transparent text-[#4F6159] border-transparent hover:bg-[#EDF1EE] hover:text-[#12201B]',
  }
  const sizes: Record<string, string> = {
    xs: 'px-2.5 py-1 text-[11px] gap-1',
    sm: 'px-3.5 py-1.5 text-[12px] gap-1.5',
    md: 'px-4 py-2 text-[13px] gap-2',
  }
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center justify-center rounded-lg border font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${variants[variant]} ${sizes[size]} ${className}`}
    >
      {children}
    </button>
  )
}

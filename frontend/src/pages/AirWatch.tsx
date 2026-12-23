import React from 'react'
import { CloudOff, Wind } from 'lucide-react'
import { useFireline } from '../store/FirelineContext'
import {
  DataHonestyBanner,
  DataStatusBadge,
  MetricCard,
  PageHeader,
  Panel,
} from '../components/ui/Primitives'

export function AirWatch() {
  const { simConfig } = useFireline()

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="FIRESENTINEL / SMOKE & AIR QUALITY"
        title="AirWatch"
        subtitle="Smoke & air-quality monitoring status. Unavailable live readings are labelled honestly rather than fabricated."
        badge={<DataStatusBadge status="UNAVAILABLE" />}
      />

      <DataHonestyBanner
        compact
        text="STRICT DATA HONESTY — No PM2.5, PM10, CO, or satellite aerosol (MODIS/TROPOMI) air-quality sensor feed is connected in this offline benchmark bundle. All live AQI metrics are therefore marked UNAVAILABLE rather than fabricated."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="PM2.5 sensor feed" value="UNAVAILABLE" sublabel="No live station connected" icon={<CloudOff className="h-5 w-5" />} accent="red" />
        <MetricCard label="PM10 / AQI" value="UNAVAILABLE" sublabel="Not fabricated" icon={<CloudOff className="h-5 w-5" />} accent="red" />
        <MetricCard label="Local wind vector" value={`${simConfig.windSpeedKmh} km/h`} sublabel={`Bearing ${simConfig.windDirDeg}° (dispersion proxy)`} icon={<Wind className="h-5 w-5" />} accent="cyan" />
        <MetricCard label="Temp / Humidity" value={`${simConfig.tempC}°C`} sublabel={`${simConfig.humidityPct}% RH (cached/sim)`} icon={<Wind className="h-5 w-5" />} accent="orange" />
      </div>

      <Panel title="Downwind Advisory Basis (When Real Sensors Are Offline)" subtitle="FIRESENTINEL fallback protocol">
        <div className="space-y-2 text-xs text-[#283B33]">
          <p>• Do <strong>not</strong> display estimated PM2.5/AQI numbers as measured air quality.</p>
          <p>• Use local wind bearing ({simConfig.windDirDeg}°) only as a qualitative downwind smoke-exposure advisory cue.</p>
          <p>• Confirm visibility and smoke conditions via manual field patrol or radio report before clearing road corridors.</p>
        </div>
      </Panel>
    </div>
  )
}

import React, { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { Layers } from 'lucide-react'
import {
  Incident,
  ResponseUnit,
  RoadRoute,
  VulnerableAsset,
  WaterSource,
} from '../../types/fireline'
import {
  cellToLatLon,
  GRID_SIZE,
  LAT_STEP,
  LON_STEP,
  SECTOR_BOUNDS,
  SECTOR_CENTER_LAT,
  SECTOR_CENTER_LON,
} from '../../engine/landscape'

interface TacticalMapProps {
  incidents: Incident[]
  selectedIncidentId: string
  onSelectIncident?: (id: string) => void
  fireStates: Uint8Array
  arrivalMap: Int16Array
  units: ResponseUnit[]
  waterSources: WaterSource[]
  assets: VulnerableAsset[]
  routes?: RoadRoute[]
  onlineBasemapEnabled?: boolean
  height?: number
  showLayerPanel?: boolean
}

type MapLayerKey =
  | 'fire'
  | 'predicted'
  | 'riskZones'
  | 'forestBoundary'
  | 'roads'
  | 'settlements'
  | 'water'
  | 'units'

const LAYER_LABELS: Record<MapLayerKey, string> = {
  fire: 'Active Fire & Perimeter',
  predicted: 'Predicted Spread (+60m)',
  riskZones: 'High-Risk Zones',
  forestBoundary: 'Forest & Shola Bounds',
  roads: 'Roads & Access Routes',
  settlements: 'Settlements & Assets',
  water: 'Water Sources',
  units: 'Response Units',
}

export function TacticalMap({
  incidents,
  selectedIncidentId,
  onSelectIncident,
  fireStates,
  arrivalMap,
  units,
  waterSources,
  assets,
  routes = [],
  onlineBasemapEnabled = false,
  height = 460,
  showLayerPanel = true,
}: TacticalMapProps) {
  const mapElRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layersRef = useRef<Record<string, L.LayerGroup>>({})
  const tileRef = useRef<L.TileLayer | null>(null)
  const [layersOpen, setLayersOpen] = useState(false)

  const [visible, setVisible] = useState<Record<MapLayerKey, boolean>>({
    fire: true,
    predicted: true,
    riskZones: true,
    forestBoundary: true,
    roads: true,
    settlements: true,
    water: true,
    units: true,
  })

  // Initialize Leaflet map once with clean cartographic light-sage vector basemap
  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return
    const map = L.map(mapElRef.current, {
      center: [SECTOR_CENTER_LAT, SECTOR_CENTER_LON],
      zoom: 13,
      minZoom: 11,
      maxZoom: 16,
      zoomControl: true,
      attributionControl: true,
    })
    map.attributionControl.setPrefix('FIRELINE Offline GIS · Synthetic Nilgiris Grid')

    L.rectangle(SECTOR_BOUNDS, {
      color: '#B8C7BE',
      weight: 1.5,
      fillColor: '#EDF2EE',
      fillOpacity: 1,
    }).addTo(map)

    // Subtle topographic graticule lines every 8 cells (800 m)
    for (let i = 0; i <= GRID_SIZE; i += 8) {
      const lat = SECTOR_BOUNDS[1][0] - i * LAT_STEP
      const lon = SECTOR_BOUNDS[0][1] + i * LON_STEP
      L.polyline(
        [
          [lat, SECTOR_BOUNDS[0][1]],
          [lat, SECTOR_BOUNDS[1][1]],
        ],
        { color: '#D3DDD6', weight: 1, opacity: 0.85, interactive: false }
      ).addTo(map)
      L.polyline(
        [
          [SECTOR_BOUNDS[0][0], lon],
          [SECTOR_BOUNDS[1][0], lon],
        ],
        { color: '#D3DDD6', weight: 1, opacity: 0.85, interactive: false }
      ).addTo(map)
    }

    const keys: MapLayerKey[] = [
      'forestBoundary',
      'riskZones',
      'roads',
      'predicted',
      'fire',
      'water',
      'settlements',
      'units',
    ]
    keys.forEach((k) => {
      layersRef.current[k] = L.layerGroup().addTo(map)
    })

    mapRef.current = map

    return () => {
      map.remove()
      mapRef.current = null
    }
  }, [])

  // Optional online basemap toggle (clean light Positron style!)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (onlineBasemapEnabled && !tileRef.current) {
      tileRef.current = L.tileLayer(
        'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
        { opacity: 0.72, attribution: '© CARTO / OSM' }
      ).addTo(map)
      tileRef.current.bringToBack()
    } else if (!onlineBasemapEnabled && tileRef.current) {
      map.removeLayer(tileRef.current)
      tileRef.current = null
    }
  }, [onlineBasemapEnabled])

  // Render dynamic layers
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const lg = layersRef.current
    Object.values(lg).forEach((g) => g.clearLayers())

    if (visible.forestBoundary) {
      L.circle(cellToLatLon(14, 14), {
        radius: 950,
        color: '#1F6B4E',
        weight: 1.5,
        dashArray: '6 4',
        fillColor: '#52A37F',
        fillOpacity: 0.22,
      })
        .bindPopup('<b>Protected Shola Reserve NW (Demo)</b><br/>Ecological conservation boundary')
        .addTo(lg.forestBoundary)

      L.circle(cellToLatLon(24, 39), {
        radius: 560,
        color: '#1F6B4E',
        weight: 1.5,
        dashArray: '5 4',
        fillColor: '#52A37F',
        fillOpacity: 0.26,
      })
        .bindPopup('<b>Shola Ecological Sanctuary (Demo)</b><br/>Priority biodiversity zone')
        .addTo(lg.forestBoundary)
    }

    if (visible.riskZones) {
      L.polygon(
        [cellToLatLon(22, 16), cellToLatLon(22, 33), cellToLatLon(39, 34), cellToLatLon(41, 18)],
        {
          color: '#D97706',
          weight: 1.2,
          dashArray: '4 4',
          fillColor: '#F59E0B',
          fillOpacity: 0.14,
        }
      )
        .bindPopup('<b>High-Risk Fuel Zone (Eucalyptus/Pine)</b><br/>Synthetic elevated ignition risk')
        .addTo(lg.riskZones)
    }

    if (visible.roads) {
      for (const r of routes) {
        const color =
          r.feasibility === 'CLOSED'
            ? '#DC2626'
            : r.feasibility === 'CONSTRAINED'
              ? '#D97706'
              : '#2563EB'
        L.polyline(r.waypoints, {
          color,
          weight: r.feasibility === 'CLOSED' ? 3 : 2.5,
          dashArray: r.feasibility === 'CLOSED' ? '6 6' : r.feasibility === 'CONSTRAINED' ? '4 4' : undefined,
          opacity: 0.9,
        })
          .bindPopup(
            `<b>${r.name}</b><br/>Status: <b>${r.feasibility}</b><br/>Distance: ${r.distanceKm} km · Est. ${r.estTimeMin} min<br/>${
              r.closureReason ? `<span style="color:#B91C1C">${r.closureReason}</span>` : 'Review required before dispatch'
            }`
          )
          .addTo(lg.roads)
      }
    }

    if (visible.predicted) {
      for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
          const arr = arrivalMap[r * GRID_SIZE + c]
          if (arr > 0 && arr <= 60 && fireStates[r * GRID_SIZE + c] === 0) {
            const [lat, lon] = cellToLatLon(r, c)
            const fill = arr <= 20 ? '#EA580C' : '#F59E0B'
            L.rectangle(
              [
                [lat - LAT_STEP / 2, lon - LON_STEP / 2],
                [lat + LAT_STEP / 2, lon + LON_STEP / 2],
              ],
              { stroke: false, fillColor: fill, fillOpacity: arr <= 20 ? 0.5 : 0.28, interactive: false }
            ).addTo(lg.predicted)
          }
        }
      }
    }

    if (visible.fire) {
      for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
          const st = fireStates[r * GRID_SIZE + c]
          if (st === 0) continue
          const [lat, lon] = cellToLatLon(r, c)
          const fill = st === 1 ? '#DC2626' : st === 2 ? '#7C2D12' : '#1F6B4E'
          L.rectangle(
            [
              [lat - LAT_STEP / 2, lon - LON_STEP / 2],
              [lat + LAT_STEP / 2, lon + LON_STEP / 2],
            ],
            { stroke: st === 1, color: '#991B1B', weight: 0.5, fillColor: fill, fillOpacity: st === 1 ? 0.85 : 0.58, interactive: false }
          ).addTo(lg.fire)
        }
      }

      for (const inc of incidents) {
        const isSel = inc.id === selectedIncidentId
        const marker = L.circleMarker([inc.lat, inc.lon], {
          radius: isSel ? 9 : 6,
          color: '#FFFFFF',
          weight: isSel ? 3 : 2,
          fillColor: inc.riskLevel === 'CRITICAL' ? '#DC2626' : inc.riskLevel === 'HIGH' ? '#EA580C' : '#D97706',
          fillOpacity: 1,
        })
          .bindPopup(
            `<b>${inc.id}: ${inc.name}</b><br/>Risk: ${inc.riskLevel} · Status: ${inc.status}<br/>Source: ${inc.detectionSource}<br/><i>${inc.dataStatus} Demonstration Data</i>`
          )
          .addTo(lg.fire)
        if (onSelectIncident) {
          marker.on('click', () => onSelectIncident(inc.id))
        }
      }
    }

    if (visible.water) {
      for (const ws of waterSources) {
        L.circleMarker([ws.lat, ws.lon], {
          radius: 7,
          color: '#FFFFFF',
          weight: 2,
          fillColor: ws.accessStatus === 'LOW_LEVEL' ? '#D97706' : '#2563EB',
          fillOpacity: 1,
        })
          .bindPopup(
            `<b>${ws.name}</b><br/>Available: ${ws.availableKL} / ${ws.capacityKL} kL<br/>Status: ${ws.accessStatus}`
          )
          .addTo(lg.water)
      }
    }

    if (visible.settlements) {
      for (const a of assets) {
        if (a.category === 'ROAD') continue
        const color = a.exposureLevel === 'CRITICAL' ? '#B91C1C' : a.exposureLevel === 'HIGH' ? '#C2410C' : '#334155'
        const icon = L.divIcon({
          className: '',
          html: `<div style="width:12px;height:12px;background:${color};border:2px solid #FFFFFF;border-radius:3px;box-shadow:0 1px 4px rgba(16,43,36,0.35)"></div>`,
          iconSize: [12, 12],
          iconAnchor: [6, 6],
        })
        L.marker([a.lat, a.lon], { icon })
          .bindPopup(
            `<b>${a.name}</b><br/>Category: ${a.category}<br/>Exposure: <b>${a.exposureLevel}</b>${
              a.arrivalEstimateMin ? `<br/>Est. arrival: +${a.arrivalEstimateMin} min` : ''
            }<br/><i>Advisory only · SIMULATED</i>`
          )
          .addTo(lg.settlements)
      }
    }

    if (visible.units) {
      for (const u of units) {
        const bg =
          u.status === 'DEPLOYED'
            ? '#EA580C'
            : u.status === 'EN_ROUTE'
              ? '#D97706'
              : u.status === 'MAINTENANCE'
                ? '#64748B'
                : '#1F6B4E'
        const icon = L.divIcon({
          className: '',
          html: `<div style="width:0;height:0;border-left:7px solid transparent;border-right:7px solid transparent;border-bottom:13px solid ${bg};filter:drop-shadow(0 1px 2px rgba(0,0,0,0.35));"></div>`,
          iconSize: [14, 13],
          iconAnchor: [7, 8],
        })
        L.marker([u.lat, u.lon], { icon })
          .bindPopup(
            `<b>${u.id} · ${u.name}</b><br/>Type: ${u.type} · Status: ${u.status}<br/>Personnel: ${u.personnelCount} · Water: ${u.waterRemainingL} L`
          )
          .addTo(lg.units)
      }
    }
  }, [arrivalMap, assets, fireStates, incidents, onSelectIncident, routes, selectedIncidentId, units, visible, waterSources])

  const toggle = (key: MapLayerKey) => {
    setVisible((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  return (
    <div className="relative rounded-xl overflow-hidden border border-[#DCE3DF]" style={{ height }}>
      <div ref={mapElRef} className="h-full w-full z-0" />

      <div className="absolute left-12 top-2.5 z-[400] flex items-center gap-2 rounded-full border border-[#D4DCD7] bg-white/95 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#264137] shadow-sm pointer-events-none">
        <span className={`h-1.5 w-1.5 rounded-full ${onlineBasemapEnabled ? 'bg-[#1F6B4E]' : 'bg-[#2563EB]'}`} />
        {onlineBasemapEnabled ? 'Online Basemap + Local GIS' : 'Offline Vector Map · Simulated'}
      </div>

      {showLayerPanel && (
        <div className="absolute right-2.5 top-2.5 z-[400]">
          <button
            onClick={() => setLayersOpen((o) => !o)}
            className="flex items-center gap-1.5 rounded-lg border border-[#D4DCD7] bg-white/95 px-2.5 py-1.5 text-[11px] font-medium text-[#182B24] shadow-sm hover:bg-[#F3F6F4]"
          >
            <Layers className="h-3.5 w-3.5 text-[#1F6B4E]" />
            Layers
          </button>
          {layersOpen && (
            <div className="mt-1.5 w-56 rounded-xl border border-[#DCE3DF] bg-white/98 p-2.5 shadow-pop">
              <div className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-[#6B7972]">
                GIS Overlays
              </div>
              <div className="space-y-1">
                {(Object.keys(LAYER_LABELS) as MapLayerKey[]).map((key) => (
                  <label
                    key={key}
                    className="flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-[11px] text-[#243931] hover:bg-[#F2F6F3]"
                  >
                    <input
                      type="checkbox"
                      checked={visible[key]}
                      onChange={() => toggle(key)}
                      className="accent-[#1F6B4E]"
                    />
                    <span>{LAYER_LABELS[key]}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="absolute left-2.5 bottom-6 z-[400] hidden sm:flex flex-wrap items-center gap-3 rounded-full border border-[#D4DCD7] bg-white/95 px-3 py-1 text-[10px] font-medium text-[#3B4E46] shadow-sm pointer-events-none">
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-[#DC2626]" /> Active</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-[#EA580C]" /> Spread</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#2563EB]" /> Water</span>
        <span className="inline-flex items-center gap-1"><span className="h-0 w-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-b-[7px] border-b-[#1F6B4E]" /> Unit</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-[2px] bg-[#C2410C]" /> Asset</span>
        <span className="inline-flex items-center gap-1"><span className="h-0.5 w-3 bg-[#DC2626]" /> Closed Road</span>
      </div>
    </div>
  )
}

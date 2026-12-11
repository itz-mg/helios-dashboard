'use client'

import { useEffect, useState } from 'react'
import { RotateCw } from 'lucide-react'
import { formatClock, formatMode, formatPower } from '@/lib/helios/format'
import { cn } from '@/lib/utils'
import { useLive } from './live-provider'
import { StatusDot } from './live-status'
import { useWeather } from './weather-sky'
import {
  BigValue,
  ControlStatusPill,
  ScenarioPad,
  StripSvg,
  Sub,
  Tile,
  useNow,
  useStripPaths,
  WEATHER_ICONS,
} from './control-shared'

function MiniService({ label, state }: { label: string; state: boolean | null }) {
  return (
    <span className="flex items-center gap-1 text-[11px] text-white/60">
      <StatusDot tone={state === true ? 'up' : state === false ? 'down' : 'idle'} />
      {label}
    </span>
  )
}

/**
 * The phone board: built for a phone held sideways. Two rows, six columns —
 * status and nodes on top, the live strip and the scenario pad below.
 * Everything still fits in one view with no scrolling, and the scenario
 * buttons are tall enough to tap without looking.
 */
export function ControlPhoneBoard() {
  const { state, events, status, transport } = useLive()
  const weather = useWeather()
  const now = useNow()
  const points = useStripPaths()
  // The clock and uptime depend on Date.now() at render time, which differs
  // between the server and the client — render placeholders until after
  // hydration so the first client render matches the server HTML.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  // The board is landscape-only; in portrait show a rotate prompt that the
  // user can dismiss.
  const [portraitDismissed, setPortraitDismissed] = useState(false)
  const meta = state.meta
  const ageMs = meta.lastUpdateAt ? now - meta.lastUpdateAt : null
  const ageS = ageMs === null ? null : Math.max(0, ageMs / 1000)
  const stale = ageS !== null && ageS > 5
  const offline = status === 'offline'
  const WeatherIcon = WEATHER_ICONS[weather.condition]
  const latest = events[0]

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-black px-3 py-2.5 text-white">
      {!portraitDismissed && (
        <div className="fixed inset-0 z-50 hidden flex-col items-center justify-center gap-4 bg-black px-8 text-center portrait:flex landscape:hidden">
          <RotateCw className="size-10 text-[#ff5c00]" strokeWidth={1.5} aria-hidden="true" />
          <p className="font-display text-[24px] leading-tight font-light">Rotate your phone</p>
          <p className="max-w-[300px] text-[14px] leading-snug text-white/60">
            This board is made for landscape — turn your phone sideways for the full control view.
          </p>
          <button
            type="button"
            onClick={() => setPortraitDismissed(true)}
            className="rounded-full border border-white/20 px-4 py-2 text-[14px] text-white/80 transition-colors hover:border-white/40"
          >
            Use it in portrait anyway
          </button>
        </div>
      )}

      {/* header */}
      <header className="mb-2 flex shrink-0 items-center justify-between gap-3">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h1 className="font-display text-[20px] leading-none font-light tracking-tight">Helios Control</h1>
          <p className="hidden truncate text-[12px] text-white/40 sm:block">Phone · landscape</p>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          <ControlStatusPill />
          <p className="font-mono text-[13px] text-white/60 tabular">{mounted ? formatClock(now) : '--:--:--'}</p>
        </div>
      </header>

      {offline && (
        <p role="alert" className="mb-2 shrink-0 rounded-lg border border-[#ff3366]/40 bg-[#ff3366]/10 px-3 py-2 text-[13px] text-[#ff8ba0]">
          Backend offline — start it with <span className="font-mono text-[12px]">npm run server</span> and this board reconnects on its own.
        </p>
      )}

      {/* two rows, six columns, one view, no scrolling */}
      <div className="grid min-h-0 flex-1 grid-cols-6 gap-2 auto-rows-fr">
        <Tile label="Data flow">
          <BigValue value={ageS === null ? '—' : `${ageS.toFixed(1)}s`} unit="ago" tone={stale ? 'bad' : ageS === null ? undefined : 'ok'} />
          <Sub>{transport === 'websocket' ? 'WebSocket · 2 Hz' : transport === 'polling' ? 'Polling · 0.9 s' : 'Not connected'}</Sub>
          <Sub>{meta.counters.packetsReceived.toLocaleString()} packets</Sub>
        </Tile>

        <Tile label="System">
          <p className="shrink-0 font-display text-[20px] leading-none font-light">{formatMode(state.ai?.mode ?? meta.mode)}</p>
          <Sub>
            Health {state.ai?.health_score ?? '—'} · {state.ai?.savings_pct == null ? '—' : Math.round(state.ai.savings_pct)}%
          </Sub>
          <div className="mt-2 flex shrink-0 flex-col gap-0.5">
            <MiniService label="MQTT" state={meta.connected.mqtt} />
            <MiniService label="InfluxDB" state={meta.connected.influx} />
            <MiniService label="Ollama" state={meta.connected.ollama} />
          </div>
        </Tile>

        <Tile label="Solar">
          <BigValue value={state.solar ? `${Math.round(state.solar.power)}` : '—'} unit="W" tone={state.solar ? undefined : 'bad'} />
          <Sub>{state.solar ? `${Math.round(state.solar.irradiance)} W/m²` : 'No data'}</Sub>
          <Sub>{state.solar ? `${state.solar.temperature.toFixed(1)}°C · MPPT ${state.solar.mppt_enabled === false ? 'off' : 'on'}` : ''}</Sub>
        </Tile>

        <Tile label="Battery">
          <BigValue value={state.battery ? `${Math.round(state.battery.soc)}` : '—'} unit="%" tone={state.battery ? undefined : 'bad'} />
          <Sub>{state.battery ? `${formatPower(state.battery.power)} · ${state.battery.voltage.toFixed(1)} V` : 'No data'}</Sub>
          <Sub>{state.battery ? `Health ${state.battery.health}%` : ''}</Sub>
        </Tile>

        <Tile label="Load">
          <BigValue value={state.load ? `${Math.round(state.load.power)}` : '—'} unit="W" tone={state.load ? undefined : 'bad'} />
          <Sub>{state.load ? `Essential ${state.load.essential_on ? 'on' : 'off'}` : 'No data'}</Sub>
          <Sub>{state.load ? `Non-essential ${state.load.nonessential_on ? 'on' : 'off'}` : ''}</Sub>
        </Tile>

        <Tile label="Grid">
          <BigValue value={state.grid ? `${Math.round(state.grid.power)}` : '—'} unit="W" tone={state.grid?.connected === false ? 'bad' : state.grid ? undefined : 'bad'} />
          <Sub>{state.grid ? (state.grid.connected ? `Connected · ${state.grid.status}` : 'Grid lost · Island Mode') : 'No data'}</Sub>
          <Sub>{state.grid ? `${state.grid.voltage.toFixed(1)} V` : ''}</Sub>
        </Tile>

        <Tile label="Live power · solar vs load" className="col-span-4">
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <p className="text-[13px] text-white/75">
                Solar <span className="font-display text-[16px] text-[#ff5c00] tabular">{formatPower(state.solar?.power ?? null)}</span>
                <span className="mx-2 text-white/25">·</span>
                Load <span className="font-display text-[16px] text-white tabular">{formatPower(state.load?.power ?? null)}</span>
              </p>
              <p className="flex items-center gap-2">
                <span className="flex items-center gap-1 text-[12px] text-white/70">
                  <WeatherIcon className="size-3.5 shrink-0 text-[#ffb340]" strokeWidth={1.8} aria-hidden="true" />
                  {weather.label} · {Math.round(weather.temperature)}°C
                </span>
                <span className="font-mono text-[10px] tracking-[0.12em] text-white/40">{points.count > 1 ? 'LIVE' : 'WAITING'}</span>
              </p>
            </div>
            <StripSvg solar={points.solar} load={points.load} className="min-h-[40px]" />
            <p
              className={cn(
                'mt-1 truncate text-[12px] leading-snug',
                latest?.severity === 'critical' ? 'text-[#ff8ba0]' : latest?.severity === 'warning' ? 'text-[#ffb340]' : 'text-white/55',
              )}
            >
              {latest ? `Latest: ${latest.message}` : 'Waiting for the first telemetry…'}
            </p>
          </div>
        </Tile>

        <ScenarioPad compact className="col-span-2" />
      </div>
    </div>
  )
}

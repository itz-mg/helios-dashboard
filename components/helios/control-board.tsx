'use client'

import { useEffect, useMemo, useState } from 'react'
import { AlertCircle, Check, CloudLightning, CloudRain, CloudSun, Loader2, Moon, Snowflake, Sun, Cloud, type LucideIcon } from 'lucide-react'
import { api, DEMO_MODES } from '@/lib/helios/api'
import { formatClock, formatMode, formatPower } from '@/lib/helios/format'
import { cn } from '@/lib/utils'
import { useLive } from './live-provider'
import { StatusDot } from './live-status'
import { useWeather } from './weather-sky'
import type { WeatherCondition } from '@/lib/helios/types'

/* ------------------------------------------------------------------ bits */

function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(timer)
  }, [intervalMs])
  return now
}

function formatUptime(startedAt: string, now: number): string {
  const ms = now - Date.parse(startedAt)
  if (!Number.isFinite(ms) || ms < 0) return '—'
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m ${s % 60}s`
  return `${s}s`
}

/** The header pill for this board: unambiguous about whether data is
 * flowing right now. (The shared LiveBadge says STANDBY when the
 * simulator flag is off even while packets are arriving — true here, but
 * the wrong message on a status board.) */
function ControlStatusPill() {
  const { status, state } = useLive()
  const label =
    status === 'offline'
      ? 'OFFLINE'
      : status === 'connecting'
        ? 'CONNECTING'
        : status === 'polling'
          ? 'POLLING'
          : state.meta.source === 'hardware'
            ? 'LIVE · HARDWARE'
            : 'LIVE · SIMULATED'
  const tone = status === 'offline' ? 'down' : status === 'live' ? 'up' : 'idle'
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] tracking-[0.14em] text-white/70',
        status === 'offline' ? 'border-[#ff3366]/40 text-[#ff8ba0]' : 'border-white/15',
      )}
    >
      <StatusDot tone={tone} />
      {label.split(' · ')[0]}
      {label.includes(' · ') && <span className="hidden sm:inline"> · {label.split(' · ')[1]}</span>}
    </span>
  )
}

function Tile({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('flex min-h-0 flex-col overflow-hidden rounded-xl border border-white/10 bg-white/[0.04] p-3', className)}>
      <p className="mb-1 shrink-0 font-mono text-[10px] uppercase tracking-[0.14em] text-white/45">{label}</p>
      <div className="flex min-h-0 flex-1 flex-col justify-center">{children}</div>
    </section>
  )
}

function BigValue({ value, unit, tone }: { value: string; unit?: string; tone?: 'ok' | 'warn' | 'bad' }) {
  return (
    <p className={cn('font-display text-[26px] leading-none font-light tabular md:text-[30px]', tone === 'bad' && 'text-[#ff5566]', tone === 'warn' && 'text-[#ffb340]')}>
      {value}
      {unit && <span className="ml-1 text-[14px] text-white/50">{unit}</span>}
    </p>
  )
}

function Sub({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn('mt-1.5 truncate text-[12px] leading-snug text-white/55', className)}>{children}</p>
}

function ServiceRow({ label, state }: { label: string; state: boolean | null }) {
  return (
    <p className="flex items-center justify-between text-[13px]">
      <span className="text-white/70">{label}</span>
      <span className="flex items-center gap-1.5">
        <StatusDot tone={state === true ? 'up' : state === false ? 'down' : 'idle'} />
        <span className={state === true ? 'text-white/80' : state === false ? 'text-[#ff5566]' : 'text-white/40'}>
          {state === true ? 'Connected' : state === false ? 'Down' : 'Unknown'}
        </span>
      </span>
    </p>
  )
}

/* ------------------------------------------------------- live power strip */

function PowerStrip() {
  const { series, state } = useLive()
  const solar = series.solar.slice(-120)
  const load = series.load.slice(-120)
  const points = useMemo(() => {
    const max = Math.max(1, ...solar.map((p) => p.v), ...load.map((p) => p.v))
    const toPath = (values: { t: number; v: number }[]) => {
      if (values.length < 2) return ''
      return values
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${((i / (values.length - 1)) * 100).toFixed(1)},${(30 - (p.v / max) * 28).toFixed(1)}`)
        .join(' ')
    }
    return { solar: toPath(solar), load: toPath(load), count: Math.max(solar.length, load.length) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [series.solar.length, series.load.length])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <p className="text-[13px] text-white/75">
          Solar <span className="font-display text-[16px] text-[#ff5c00] tabular">{formatPower(state.solar?.power ?? null)}</span>
          <span className="mx-2 text-white/25">·</span>
          Load <span className="font-display text-[16px] text-white tabular">{formatPower(state.load?.power ?? null)}</span>
        </p>
        <p className="shrink-0 font-mono text-[10px] tracking-[0.12em] text-white/40">
          {points.count > 1 ? <>LIVE<span className="hidden sm:inline"> · LAST ~{Math.round(points.count / 2)}s</span></> : 'WAITING FOR DATA'}
        </p>
      </div>
      <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="mt-1 min-h-[36px] w-full flex-1" aria-hidden="true">
        <line x1="0" y1="31" x2="100" y2="31" stroke="rgba(255,255,255,0.12)" strokeWidth="0.4" />
        {points.load && <path d={points.load} fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
        {points.solar && <path d={points.solar} fill="none" stroke="#ff5c00" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />}
      </svg>
      <p className="mt-1 hidden shrink-0 text-[11px] text-white/40 sm:block">
        <span className="text-[#ff5c00]">—</span> solar <span className="ml-2 text-white/75">—</span> load · the lines move as packets arrive
      </p>
    </div>
  )
}

/* ---------------------------------------------------------- scenario pad */

const SCENARIO_STYLE: Record<string, { active: string; dot: string; tag: string }> = {
  NORMAL: { active: 'border-[#ff5c00] bg-[#ff5c00]/15', dot: 'bg-[#ff5c00]', tag: 'Normal' },
  STORM_PREP: { active: 'border-[#ffb340] bg-[#ffb340]/15', dot: 'bg-[#ffb340]', tag: 'Storm' },
  ISLAND: { active: 'border-[#ff3366] bg-[#ff3366]/15', dot: 'bg-[#ff3366]', tag: 'Outage' },
  PEAK_SHIFT: { active: 'border-[#ffd166] bg-[#ffd166]/15', dot: 'bg-[#ffd166]', tag: 'High usage' },
}

function ScenarioPad() {
  const { state, status } = useLive()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [applied, setApplied] = useState<string | null>(null)
  const current = state.ai?.mode
  const disabled = status === 'offline' || busy !== null

  const run = async (action: string) => {
    setBusy(action)
    setError(null)
    try {
      const result = await api.mode(action)
      setApplied(result.mode)
      window.setTimeout(() => setApplied(null), 2200)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The scenario could not be applied.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Tile label="Simulate scenario · live data" className="col-span-2 md:col-span-4">
      {/* one row of four on a phone too — a 2×2 pad is taller than its row
          and its buttons get clipped; the hints hide on small screens */}
      <div className="grid grid-cols-4 gap-2">
        {DEMO_MODES.map((scenario) => {
          const active = current === scenario.mode
          const working = busy === scenario.action
          const style = SCENARIO_STYLE[scenario.mode] ?? SCENARIO_STYLE.NORMAL
          return (
            <button
              key={scenario.action}
              type="button"
              onClick={() => run(scenario.action)}
              disabled={disabled}
              aria-pressed={active}
              className={cn(
                'flex min-h-[44px] flex-col items-start justify-center gap-0.5 rounded-lg border px-2.5 py-2 text-left transition-colors md:px-3',
                active ? style.active : 'border-white/10 bg-white/[0.03] hover:border-white/25',
                disabled && 'cursor-not-allowed opacity-50',
              )}
            >
              <span className="flex items-center gap-1.5 text-[14px] leading-tight font-medium md:text-[15px]">
                {working ? (
                  <Loader2 className="size-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
                ) : applied === scenario.mode ? (
                  <Check className="size-3.5 text-emerald-400" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <span className={cn('size-1.5 shrink-0 rounded-full', active ? style.dot : 'bg-white/25')} aria-hidden="true" />
                )}
                {scenario.label}
                {active && <span className="hidden rounded-full bg-white/15 px-1.5 py-px font-mono text-[9px] tracking-wider text-white/80 sm:inline">ACTIVE</span>}
              </span>
              <span className="hidden text-[11px] leading-snug text-white/50 md:block">
                {scenario.mode === 'PEAK_SHIFT' ? 'High usage · discharge at €0.25/kWh' : scenario.hint}
              </span>
            </button>
          )
        })}
      </div>
      {error ? (
        <p role="alert" className="mt-1.5 flex items-center gap-1.5 text-[12px] text-[#ff5566]">
          <AlertCircle className="size-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
          {error}
        </p>
      ) : (
        <p className="mt-1.5 hidden text-[11px] text-white/35 sm:block">Applies to the live system — the main dashboard and its sky follow along.</p>
      )}
    </Tile>
  )
}

/* ------------------------------------------------------------------ board */

const WEATHER_ICONS: Record<WeatherCondition, LucideIcon> = {
  clear: Sun,
  partly: CloudSun,
  cloudy: Cloud,
  rain: CloudRain,
  storm: CloudLightning,
  snow: Snowflake,
  night: Moon,
}

export function ControlBoard() {
  const { state, events, status, transport, hasData } = useLive()
  const weather = useWeather()
  const now = useNow()
  // The clock and uptime depend on Date.now() at render time, which differs
  // between the server and the client — render placeholders until after
  // hydration so the first client render matches the server HTML.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const meta = state.meta
  const ageMs = meta.lastUpdateAt ? now - meta.lastUpdateAt : null
  const ageS = ageMs === null ? null : Math.max(0, ageMs / 1000)
  const stale = ageS !== null && ageS > 5
  const offline = status === 'offline'
  const WeatherIcon = WEATHER_ICONS[weather.condition]
  const latest = events[0]

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-black px-3 py-3 text-white md:px-4">
      {/* header */}
      <header className="mb-2 flex shrink-0 items-center justify-between gap-3">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h1 className="font-display text-[20px] leading-none font-light tracking-tight md:text-[22px]">
            Helios<span className="hidden sm:inline"> Control</span>
          </h1>
          <p className="hidden truncate text-[12px] text-white/40 sm:block">One screen · live system check</p>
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

      {/* everything, in one view, no scrolling */}
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-2 auto-rows-fr md:grid-cols-4">
        <Tile label="Data flow">
          <BigValue value={ageS === null ? '—' : `${ageS.toFixed(1)}s`} unit="ago" tone={stale ? 'bad' : ageS === null ? undefined : 'ok'} />
          <Sub>
            {transport === 'websocket' ? 'WebSocket · 2 Hz' : transport === 'polling' ? 'Polling · 0.9 s' : 'Not connected'}
          </Sub>
          <Sub>{meta.counters.packetsReceived.toLocaleString()} packets</Sub>
          <Sub className="hidden md:block">Simulator ticks {meta.counters.simulatorTicks.toLocaleString()}</Sub>
        </Tile>

        <Tile label="Backend">
          <BigValue value={formatMode(state.ai?.mode ?? meta.mode)} />
          <Sub>
            Health {state.ai?.health_score ?? '—'} · saves {state.ai?.savings_pct ?? '—'}%
          </Sub>
          <Sub>
            Up {mounted ? formatUptime(meta.startedAt, now) : '—'} · {meta.source === 'hardware' ? 'live hardware' : meta.source === 'simulation' ? 'simulation' : 'no source'}
          </Sub>
        </Tile>

        <Tile label="Services">
          <div className="flex flex-col gap-1.5">
            <ServiceRow label="MQTT" state={meta.connected.mqtt} />
            <ServiceRow label="InfluxDB" state={meta.connected.influx} />
            <ServiceRow label="Ollama" state={meta.connected.ollama} />
          </div>
          <Sub>Optional — simulator serves data</Sub>
        </Tile>

        <Tile label="Weather">
          <p className="flex items-center gap-2">
            <WeatherIcon className="size-5 shrink-0 text-[#ffb340]" strokeWidth={1.6} aria-hidden="true" />
            <span className="font-display text-[22px] leading-none font-light tabular">{Math.round(weather.temperature)}°C</span>
          </p>
          <Sub>
            {weather.label} · clouds {weather.cloudCover}%
          </Sub>
          <Sub>Rain {Math.round(weather.rainIntensity * 100)}%</Sub>
        </Tile>

        <Tile label="Solar">
          <BigValue value={state.solar ? `${Math.round(state.solar.power)}` : '—'} unit="W" tone={state.solar ? undefined : 'bad'} />
          <Sub>{state.solar ? `${Math.round(state.solar.irradiance)} W/m² · ${state.solar.temperature.toFixed(1)}°C` : 'No data'}</Sub>
          <Sub>{state.solar ? `${state.solar.voltage.toFixed(1)} V · MPPT ${state.solar.mppt_enabled === false ? 'off' : 'on'}` : ''}</Sub>
        </Tile>

        <Tile label="Battery">
          <BigValue value={state.battery ? `${Math.round(state.battery.soc)}` : '—'} unit="%" tone={state.battery ? undefined : 'bad'} />
          <Sub>{state.battery ? `${formatPower(state.battery.power)} · ${state.battery.voltage.toFixed(1)} V` : 'No data'}</Sub>
          <Sub>{state.battery ? `Health ${state.battery.health}% · ${state.battery.temperature.toFixed(1)}°C` : ''}</Sub>
        </Tile>

        <Tile label="Load">
          <BigValue value={state.load ? `${Math.round(state.load.power)}` : '—'} unit="W" tone={state.load ? undefined : 'bad'} />
          <Sub>{state.load ? `Essential ${state.load.essential_on ? 'on' : 'off'}` : 'No data'}</Sub>
          <Sub>{state.load ? `Non-essential ${state.load.nonessential_on ? 'on' : 'off'} · ${state.load.voltage.toFixed(1)} V` : ''}</Sub>
        </Tile>

        <Tile label="Grid">
          <BigValue value={state.grid ? `${Math.round(state.grid.power)}` : '—'} unit="W" tone={state.grid?.connected === false ? 'bad' : state.grid ? undefined : 'bad'} />
          <Sub>{state.grid ? (state.grid.connected ? `Connected · ${state.grid.status}` : 'Grid lost · Island Mode') : 'No data'}</Sub>
          <Sub>{state.grid ? `${state.grid.voltage.toFixed(1)} V${state.grid.tariff ? ` · €${state.grid.tariff.toFixed(2)}/kWh` : ''}` : ''}</Sub>
        </Tile>

        <Tile label="Live power · solar vs load" className="col-span-2 md:col-span-3">
          <PowerStrip />
        </Tile>

        <Tile label="Latest event">
          {latest ? (
            <>
              <p className={cn('line-clamp-3 text-[13px] leading-snug', latest.severity === 'critical' ? 'text-[#ff8ba0]' : latest.severity === 'warning' ? 'text-[#ffb340]' : 'text-white/80')}>
                {latest.message}
              </p>
              <Sub>
                {latest.type} · {formatClock(latest.timestamp)}
              </Sub>
            </>
          ) : (
            <p className="text-[13px] text-white/50">{hasData ? 'No events yet this session.' : 'Waiting for the first telemetry…'}</p>
          )}
        </Tile>

        <ScenarioPad />
      </div>
    </div>
  )
}

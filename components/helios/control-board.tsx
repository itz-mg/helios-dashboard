'use client'

import { useEffect, useState } from 'react'
import { formatClock, formatMode, formatPower } from '@/lib/helios/format'
import { cn } from '@/lib/utils'
import { useLive } from './live-provider'
import { useWeather } from './weather-sky'
import {
  BigValue,
  ControlStatusPill,
  formatUptime,
  PowerStrip,
  ScenarioPad,
  ServiceRow,
  Sub,
  Tile,
  useNow,
  WEATHER_ICONS,
} from './control-shared'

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

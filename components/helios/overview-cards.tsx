'use client'

import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { formatClock, formatMode, formatNumber, formatPower, splitPower } from '@/lib/helios/format'
import { cn } from '@/lib/utils'
import { useAnimatedNumber } from './live-reading'
import { useLive } from './live-provider'
import { useSamples } from './use-samples'

/**
 * The overview mosaic from the reference picture: one tall Current Power
 * card with a legend and mini bars, Production and Consumption cards with
 * scale bars, a tall Grid card, and a bottom row of small gauge cards
 * (Battery, Alerts, Voltage, System). All white cards on the black screen,
 * orange accents, dark text — no invented data, every number is live.
 */

function CardShell({
  label,
  href,
  children,
  className,
}: {
  label: string
  href: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('panel relative flex flex-col gap-4 rounded-2xl border p-6', className)}>
      <div className="flex items-start justify-between gap-4">
        <p className="text-[14px] text-muted-foreground">{label}</p>
        <Link
          href={href}
          aria-label={`${label} — open details`}
          className="flex size-6 shrink-0 items-center justify-center rounded-md text-subtle transition-colors hover:bg-black/5 hover:text-foreground"
        >
          <ArrowUpRight className="size-4" strokeWidth={1.7} aria-hidden="true" />
        </Link>
      </div>
      {children}
    </div>
  )
}

function BigNumber({ value, unit }: { value?: string; unit?: string }) {
  return (
    <p className="tabular flex items-baseline gap-2 font-display text-[52px] font-light leading-none tracking-tight md:text-[60px]">
      <span className={value ? 'text-foreground' : 'text-border-strong'}>{value ?? '—'}</span>
      {unit && <span className="text-[17px] text-subtle">{unit}</span>}
    </p>
  )
}

function MiniBars({ samples }: { samples: number[] }) {
  const max = Math.max(1, ...samples)
  if (samples.length === 0) return <p className="flex h-16 items-center text-[12px] text-subtle">Collecting live samples…</p>
  return (
    <div className="flex h-16 items-end justify-between" aria-hidden="true">
      {samples.map((v, i) => (
        <span
          key={i}
          className={cn('w-[10px] rounded-[3px]', i === samples.length - 1 ? 'bg-[#ff5c00]' : 'bg-[#111111]')}
          style={{ height: `${Math.max(8, (v / max) * 100)}%` }}
        />
      ))}
    </div>
  )
}

function Sparkline({ samples }: { samples: number[] }) {
  if (samples.length < 2) return <div className="h-10" aria-hidden="true" />
  const max = Math.max(...samples)
  const min = Math.min(...samples)
  const range = max - min || 1
  const points = samples
    .map((v, i) => `${(i / (samples.length - 1)) * 100},${34 - ((v - min) / range) * 28}`)
    .join(' ')
  return (
    <svg viewBox="0 0 100 36" preserveAspectRatio="none" className="h-10 w-full" aria-hidden="true">
      <polyline points={points} fill="none" stroke="#ff5c00" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

function ScaleBar({
  value,
  max,
  status,
  min = 0,
  ticks,
}: {
  value: number
  max: number
  status: string
  min?: number
  ticks?: [string, string, string]
}) {
  const pct = Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100))
  const labels = ticks ?? ['0', String(max / 2), String(max)]
  return (
    <div className="flex flex-col gap-2">
      <div className="relative h-1 rounded-full bg-black/10">
        <span className="absolute inset-y-0 left-0 rounded-full bg-[#111111]" style={{ width: `${pct}%` }} />
        <span
          className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#ff5c00] shadow"
          style={{ left: `${pct}%` }}
        />
      </div>
      <div className="flex items-center justify-between">
        <span className="flex gap-4 font-mono text-[10px] text-subtle">
          <span>{labels[0]}</span>
          <span>{labels[1]}</span>
          <span>{labels[2]}</span>
        </span>
        <span className="text-[12px] text-muted-foreground">{status}</span>
      </div>
    </div>
  )
}

function GaugeArc({ value, label, sub }: { value: number; label: string; sub: string }) {
  const r = 34
  const c = 2 * Math.PI * r
  const frac = Math.min(1, Math.max(0, value / 100))
  return (
    <div className="flex flex-col items-center gap-1 text-center">
      <div className="relative size-[92px]">
        <svg viewBox="0 0 92 92" className="size-full -rotate-90" aria-hidden="true">
          <circle cx="46" cy="46" r={r} fill="none" stroke="#e5e7eb" strokeWidth="7" />
          <circle
            cx="46"
            cy="46"
            r={r}
            fill="none"
            stroke="#ff5c00"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={`${frac * c} ${c}`}
          />
        </svg>
        <span className="tabular absolute inset-0 flex items-center justify-center font-display text-[26px] font-light text-foreground">
          {Math.round(value)}
        </span>
      </div>
      <p className="text-[12px] text-muted-foreground">{label}</p>
      <p className="text-[11px] text-subtle">{sub}</p>
    </div>
  )
}

function LegendRow({ dot, label, value }: { dot: string; label: string; value: string }) {
  return (
    <p className="flex items-center justify-between gap-4 py-1 text-[14px]">
      <span className="flex items-center gap-2 text-muted-foreground">
        <span className={cn('size-2 rounded-full', dot)} aria-hidden="true" />
        {label}
      </span>
      <span className="tabular font-mono text-[13px] text-foreground">{value}</span>
    </p>
  )
}

function levelLabel(value: number): string {
  if (value < 30) return 'Low'
  if (value < 70) return 'Normal'
  return 'High'
}

export function OverviewCards() {
  const { state, events } = useLive()
  const solarPower = Number(state.solar?.power ?? 0)
  const gridPower = Number(state.grid?.power ?? 0)
  const batteryPower = Number(state.battery?.power ?? 0)
  const loadPower = Number(state.load?.power ?? 0)
  const soc = Number(state.battery?.soc ?? 0)
  const busVoltage = Number(state.load?.voltage ?? 0)

  const animatedSolar = useAnimatedNumber(Number.isFinite(solarPower) ? solarPower : null)
  const solar = splitPower(animatedSolar ?? solarPower, 0)
  const solarSamples = useSamples((s) => Number(s.solar?.power ?? NaN))
  const loadSamples = useSamples((s) => Number(s.load?.power ?? NaN))
  const gridSamples = useSamples((s) => Number(s.grid?.power ?? NaN))

  const batteryState =
    batteryPower < -0.5 ? 'Charging' : batteryPower > 0.5 ? 'Supplying load' : 'Holding charge'
  const latestEvent = events[0]

  // In a crisis the Grid card goes crimson (the grid is the problem) and the
  // Battery card glows orange (the battery is the lifeline).
  const mode = state.ai?.mode ?? state.meta.mode
  const island = mode === 'ISLAND' || !(state.grid?.connected ?? true)

  return (
    <div className="stagger grid grid-cols-1 gap-4 md:grid-cols-12">
      <CardShell label="Current Power, W" href="/nodes/solar" className="md:col-span-5 md:row-span-2">
        <BigNumber value={solar.value} unit={solar.unit} />
        <div className="flex flex-col">
          <LegendRow dot="bg-[#ff5c00]" label="Solar" value={formatPower(Math.abs(solarPower))} />
          <LegendRow
            dot={island ? 'bg-[#ff3366]' : 'bg-[#111111]'}
            label={island ? 'Grid · LOST' : 'Grid'}
            value={formatPower(Math.abs(gridPower))}
          />
          <LegendRow dot="bg-[#9ca3af]" label="Battery" value={formatPower(Math.abs(batteryPower))} />
        </div>
        <div className="mt-auto flex flex-col gap-2">
          <MiniBars samples={solarSamples} />
          <p className="font-mono text-[11px] text-subtle">
            Live · last few seconds · Updated{' '}
            {state.solar?.timestamp ? formatClock(state.solar.timestamp) : '—'}
          </p>
        </div>
      </CardShell>

      <CardShell label="Production, W" href="/nodes/solar" className="md:col-span-4">
        <BigNumber value={solar.value} unit={solar.unit} />
        <ScaleBar value={Math.abs(solarPower)} max={100} status={levelLabel(Math.abs(solarPower))} />
      </CardShell>

      <CardShell label="Consumption, W" href="/nodes/load" className="md:col-span-3">
        <BigNumber value={splitPower(loadPower, 0).value} unit={splitPower(loadPower, 0).unit} />
        <Sparkline samples={loadSamples} />
        <ScaleBar value={Math.abs(loadPower)} max={100} status={levelLabel(Math.abs(loadPower))} />
      </CardShell>

      <CardShell
        label="Grid exchange, W"
        href="/nodes/grid"
        className={cn(
          'md:col-span-4',
          island && 'border-[#ff3366] shadow-[0_0_0_1px_#ff3366,0_0_44px_-10px_rgb(255_51_102/0.55)]',
        )}
      >
        <BigNumber
          value={`${gridPower > 0 ? '+' : gridPower < 0 ? '−' : ''}${splitPower(Math.abs(gridPower), 0).value}`}
          unit={splitPower(Math.abs(gridPower), 0).unit}
        />
        <div className="flex flex-col">
          <LegendRow dot="bg-[#111111]" label="to Home" value={formatPower(Math.abs(loadPower))} />
          <LegendRow dot="bg-[#ff5c00]" label="from Solar" value={formatPower(Math.abs(solarPower))} />
          <LegendRow
            dot="bg-[#9ca3af]"
            label="from Grid"
            value={formatPower(Math.max(0, gridPower))}
          />
        </div>
        <div className="mt-auto flex flex-col gap-2">
          <MiniBars samples={gridSamples} />
          <p className="font-mono text-[11px] text-subtle">
            {Math.abs(gridPower) < 1 ? 'Balanced' : gridPower >= 0 ? 'Importing' : 'Exporting'}
          </p>
        </div>
      </CardShell>

      <CardShell
        label="Battery"
        href="/nodes/battery"
        className={cn(
          'md:col-span-3',
          island && 'border-[#ff5c00] shadow-[0_0_0_1px_#ff5c00,0_0_44px_-10px_rgb(255_92_0/0.5)]',
        )}
      >
        <GaugeArc
          value={soc}
          label="State of charge, %"
          sub={`${batteryState} · ${formatPower(Math.abs(batteryPower))}`}
        />
      </CardShell>

      <CardShell label="Alerts" href="/ai" className="md:col-span-4">
        <BigNumber value={String(events.length)} />
        <p className="line-clamp-2 text-[13px] leading-snug text-muted-foreground">
          {latestEvent ? latestEvent.message : 'No system events yet.'}
        </p>
        <p className="mt-auto font-mono text-[11px] text-subtle">Events this session</p>
      </CardShell>

      <CardShell label="Voltage" href="/nodes/load" className="md:col-span-4">
        <BigNumber value={formatNumber(busVoltage, 1)} unit="V" />
        <ScaleBar value={busVoltage} min={11} max={14} ticks={['11', '12.5', '14']} status="12 V DC BUS" />
      </CardShell>

      <CardShell label="System" href="/settings" className="md:col-span-4">
        <p className="font-display text-[30px] font-light leading-none tracking-tight text-foreground">
          {formatMode(state.ai?.mode ?? state.meta.mode)}
        </p>
        <div className="flex flex-col">
          <LegendRow
            dot="bg-[#ff5c00]"
            label="Source"
            value={state.meta.source === 'hardware' ? 'Live hardware' : 'Simulated'}
          />
          <LegendRow dot="bg-[#111111]" label="Packets" value={state.meta.counters.packetsReceived.toLocaleString()} />
        </div>
        <p className="mt-auto font-mono text-[11px] text-subtle">Optimiser mode · live</p>
      </CardShell>
    </div>
  )
}

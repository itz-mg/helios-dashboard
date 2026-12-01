'use client'

import { cn } from '@/lib/utils'
import { formatAgo, formatClock, formatMode } from '@/lib/helios/format'
import { useLive } from './live-provider'

function useConnectionLabel() {
  const { status, state } = useLive()
  const hardware = state.meta.source === 'hardware'

  if (status === 'connecting') return { label: 'Connecting…', tone: 'idle' as const }
  if (status === 'offline') return { label: 'Backend offline', tone: 'down' as const }
  if (status === 'live') {
    return { label: hardware ? 'Live hardware' : 'Simulated telemetry', tone: 'up' as const }
  }
  return { label: hardware ? 'Live hardware · polling' : 'Simulated · polling', tone: 'up' as const }
}

const DOT_TONE = {
  up: 'bg-success',
  down: 'bg-destructive',
  idle: 'bg-border-strong',
}

const DOT_COLOR = {
  up: 'var(--success)',
  down: 'var(--destructive)',
  idle: 'var(--border-strong)',
}

/** A status dot whose live state sends out a slow ring. */
export function StatusDot({ tone, pulse = true, className }: { tone: 'up' | 'down' | 'idle'; pulse?: boolean; className?: string }) {
  return (
    <span className={cn('relative inline-flex size-1.5 shrink-0 items-center justify-center', className)} aria-hidden="true">
      <span className={cn('size-1.5 rounded-full', DOT_TONE[tone])} />
      {pulse && tone !== 'idle' && <span className="ring-live" style={{ color: DOT_COLOR[tone] }} />}
    </span>
  )
}

/** Compact chip for headers: LIVE / SIMULATED / OFFLINE. */
export function LiveBadge({ className }: { className?: string }) {
  const { status, state } = useLive()
  const label =
    status === 'offline'
      ? 'OFFLINE'
      : state.meta.source === 'hardware'
        ? 'LIVE'
        : state.meta.simulationEnabled
          ? 'SIMULATED'
          : 'STANDBY'

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-border-strong px-2.5 py-1 font-mono text-[10px] tracking-[0.14em] text-muted-foreground',
        status === 'offline' && 'border-destructive/40 text-destructive',
        className,
      )}
    >
      <StatusDot tone={status === 'offline' ? 'down' : 'up'} />
      {status === 'connecting' ? 'CONNECTING' : label}
    </span>
  )
}

/** The connection block shown in page headers. */
export function ConnectionStatus({ className }: { className?: string }) {
  const { state, status } = useLive()
  const connection = useConnectionLabel()
  const last = state.meta.lastUpdate

  return (
    <dl className={cn('flex flex-col gap-1 text-[13px] md:items-end', className)}>
      <div className="flex items-center gap-2">
        <StatusDot tone={connection.tone} />
        <dt className="sr-only">Connection</dt>
        <dd className="text-muted-foreground">{connection.label}</dd>
      </div>
      <div className="flex gap-1.5 text-subtle">
        <dt>Last update</dt>
        <dd className="tabular">
          {status === 'offline' ? '—' : last ? `${formatClock(last)} · ${formatAgo(last)}` : 'waiting'}
        </dd>
      </div>
    </dl>
  )
}

/** One-line status sentence under the metric cards. */
export function LiveNote({ className }: { className?: string }) {
  const { state, status, hasData } = useLive()

  if (status === 'offline') {
    return (
      <p className={cn('text-[13px] text-destructive', className)}>
        The HELIOS backend is not reachable. Start it with <span className="font-mono text-[12px]">npm run server</span> and it
        will reconnect automatically.
      </p>
    )
  }

  if (!hasData) {
    return (
      <p className={cn('text-[13px] text-subtle', className)}>Waiting for the first telemetry packet from the gateway…</p>
    )
  }

  return (
    <p className={cn('flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-subtle', className)}>
      <span>
        {state.meta.source === 'hardware' ? 'Live ESP32 telemetry over MQTT' : 'Simulation engine at 2 Hz'}
        {state.meta.simulationEnabled && state.meta.source === 'hardware' ? ' (paused — hardware is talking)' : ''}
      </span>
      <span aria-hidden="true">·</span>
      <span>Mode {formatMode(state.ai?.mode ?? state.meta.mode)}</span>
      <span aria-hidden="true">·</span>
      <span className="tabular">{state.meta.counters.packetsReceived.toLocaleString()} packets this session</span>
    </p>
  )
}

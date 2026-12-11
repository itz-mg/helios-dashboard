'use client'

import Link from 'next/link'
import { getNode, type NodeSlug } from '@/lib/nodes'
import { formatNumber, formatPower } from '@/lib/helios/format'
import type { SystemState } from '@/lib/helios/types'
import { cn } from '@/lib/utils'
import { useLive } from './live-provider'

type Direction = 'up' | 'down' | null

/** Each node flows in its own film colour: amber solar, mint battery, white load, crimson grid. */
const TONES: Record<NodeSlug, { particle: string; particleSoft: string; text: string; border: string; hex: string }> = {
  solar: {
    particle: 'bg-[#ffb800]',
    particleSoft: 'bg-[#ffb800]/50',
    text: 'text-[#ffb800]',
    border: 'border-[#ffb800]',
    hex: '#ffb800',
  },
  battery: {
    particle: 'bg-[#00d4aa]',
    particleSoft: 'bg-[#00d4aa]/50',
    text: 'text-[#00d4aa]',
    border: 'border-[#00d4aa]',
    hex: '#00d4aa',
  },
  load: {
    particle: 'bg-[#e2e8f0]',
    particleSoft: 'bg-[#e2e8f0]/50',
    text: 'text-[#e2e8f0]',
    border: 'border-[#e2e8f0]',
    hex: '#e2e8f0',
  },
  grid: {
    particle: 'bg-[#ff3366]',
    particleSoft: 'bg-[#ff3366]/50',
    text: 'text-[#ff3366]',
    border: 'border-[#ff3366]',
    hex: '#ff3366',
  },
}

function Stem({ direction, active, tone }: { direction: Direction; active: boolean; tone: (typeof TONES)[NodeSlug] }) {
  return (
    <span className="relative flex h-12 w-px items-center justify-center" aria-hidden="true">
      <span className="absolute inset-y-0 w-px bg-gradient-to-b from-transparent via-border-strong to-transparent" />
      {active && direction && (
        <>
          <span
            className={cn(
              'flow-particle absolute size-[5px] rounded-full',
              tone.particle,
              direction === 'down'
                ? 'animate-[helios-flow-down_1.8s_linear_infinite]'
                : 'animate-[helios-flow-up_1.8s_linear_infinite]',
            )}
          />
          <span
            className={cn(
              'absolute size-[3px] rounded-full',
              tone.particleSoft,
              direction === 'down'
                ? 'animate-[helios-flow-down_1.8s_linear_infinite_-0.9s]'
                : 'animate-[helios-flow-up_1.8s_linear_infinite_-0.9s]',
            )}
          />
        </>
      )}
    </span>
  )
}

function summary(node: NodeSlug, state: SystemState): { value: string; detail: string; direction: Direction; active: boolean } {
  const power = Number(state[node]?.power ?? 0)

  switch (node) {
    case 'solar':
      return {
        value: formatPower(Math.abs(power)),
        detail: power > 1 ? 'into the bus' : 'idle — no sun',
        direction: 'down',
        active: power > 1,
      }
    case 'grid': {
      const connected = state.grid?.connected ?? false
      if (!connected) return { value: '0 W', detail: 'grid lost', direction: null, active: false }
      return {
        value: formatPower(Math.abs(power)),
        detail: power >= 0 ? 'imported' : 'exported',
        direction: power >= 0 ? 'down' : 'up',
        active: Math.abs(power) > 1,
      }
    }
    case 'battery': {
      const charging = power < 0
      return {
        value: formatPower(Math.abs(power)),
        detail: charging ? `charging · ${formatNumber(state.battery?.soc, 0)}% SOC` : `discharging · ${formatNumber(state.battery?.soc, 0)}% SOC`,
        direction: charging ? 'down' : 'up',
        active: Math.abs(power) > 0.5,
      }
    }
    default:
      return {
        value: formatPower(Math.abs(power)),
        detail: 'consumed',
        direction: 'up',
        active: Math.abs(power) > 0.5,
      }
  }
}

function FlowNode({ slug, stem, state }: { slug: NodeSlug; stem: 'below' | 'above'; state: SystemState }) {
  const node = getNode(slug)!
  const Icon = node.icon
  const live = summary(slug, state)
  // Exporting to the grid reads as mint (energy leaving); importing reads crimson.
  const tone = slug === 'grid' && live.direction === 'up' ? TONES.battery : TONES[slug]
  const stemEl = <Stem direction={live.direction} active={live.active} tone={tone} />

  return (
    <div className="flex flex-col items-center">
      {stem === 'above' && stemEl}
      <Link
        href={`/nodes/${node.slug}`}
        className="node-plate group flex w-56 flex-col items-center gap-2 rounded-lg px-4 py-4 text-center transition-colors hover:bg-foreground/[0.03]"
      >
        <span className="relative flex size-7 items-center justify-center">
          {live.active && <span className="halo" />}
          <Icon
            className={cn(
              'relative size-5 transition-colors',
              live.active ? tone.text : 'text-muted-foreground',
              !live.active && 'group-hover:text-terracotta',
            )}
            strokeWidth={1.4}
            aria-hidden="true"
          />
        </span>
        <span className="tabular font-mono text-[24px] leading-none tracking-tight text-foreground">{live.value}</span>
        <span className="font-display text-[20px] font-light leading-tight tracking-[-0.01em]">{node.name}</span>
        <span className="flex items-center gap-2 text-[13px] text-subtle">
          {node.role}
          <span aria-hidden="true">·</span>
          {live.detail}
        </span>
      </Link>
      {stem === 'below' && stemEl}
    </div>
  )
}

function MobileNode({ slug, state }: { slug: NodeSlug; state: SystemState }) {
  const node = getNode(slug)!
  const Icon = node.icon
  const live = summary(slug, state)
  const tone = slug === 'grid' && live.direction === 'up' ? TONES.battery : TONES[slug]

  return (
    <li className="relative">
      <span
        className={cn(
          'absolute -left-[22px] top-1/2 size-[7px] -translate-y-1/2 rounded-full border bg-background',
          live.active ? tone.border : 'border-border-strong',
        )}
        aria-hidden="true"
      >
        {live.active && <span className="ring-live" style={{ color: tone.hex }} />}
      </span>
      <Link href={`/nodes/${node.slug}`} className="flex items-center justify-between gap-4 py-4">
        <span className="flex items-center gap-4">
          <Icon className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.4} aria-hidden="true" />
          <span className="flex flex-col">
            <span className="font-display text-[20px] font-light leading-tight tracking-[-0.01em]">{node.name}</span>
            <span className="text-[13px] text-subtle">
              {node.role} · {live.detail}
            </span>
          </span>
        </span>
        <span className="tabular font-mono text-[15px] text-foreground">{live.value}</span>
      </Link>
    </li>
  )
}

export function EnergyFlow({ className }: { className?: string }) {
  const { state, status } = useLive()
  const busVoltage = state.load?.voltage
  const net = Number(state.load?.power ?? 0)

  return (
    <section aria-labelledby="flow-heading" className={cn('flex flex-col', className)}>
      <h2 id="flow-heading" className="sr-only">
        Energy flow across the microgrid
      </h2>

      <div className="hidden md:block">
        <div className="grid grid-cols-2">
          <FlowNode slug="solar" stem="below" state={state} />
          <FlowNode slug="grid" stem="below" state={state} />
        </div>

        <div className="bus-plane relative flex h-px items-center" aria-hidden="true">
          <span className="absolute inset-x-[10%] border-t border-dashed border-border-strong" />
          <span className="sweep-line absolute inset-x-[10%] h-px" />
          <span
            className={cn(
              'absolute left-1/4 size-[7px] -translate-x-1/2 rounded-full border bg-background',
              Number(state.solar?.power ?? 0) > 1 ? 'border-[#ffb800]' : 'border-border-strong',
            )}
          />
          <span
            className={cn(
              'absolute left-3/4 size-[7px] -translate-x-1/2 rounded-full border bg-background',
              Math.abs(Number(state.grid?.power ?? 0)) > 1 ? 'border-[#ff3366]' : 'border-border-strong',
            )}
          />
          <span className="absolute left-1/2 -translate-x-1/2 bg-background px-4 font-mono text-[11px] tracking-[0.12em] text-subtle">
            12 V DC BUS
            {busVoltage ? ` · ${formatNumber(busVoltage, 1)} V` : ''}
          </span>
        </div>

        <div className="grid grid-cols-2">
          <FlowNode slug="battery" stem="above" state={state} />
          <FlowNode slug="load" stem="above" state={state} />
        </div>
      </div>

      <div className="md:hidden">
        <p className="mb-2 font-mono text-[11px] tracking-[0.12em] text-subtle">12 V DC BUS</p>
        <ul className="stagger ml-[3px] flex flex-col border-l border-dashed border-border-strong pl-[22px]">
          <MobileNode slug="solar" state={state} />
          <MobileNode slug="battery" state={state} />
          <MobileNode slug="load" state={state} />
          <MobileNode slug="grid" state={state} />
        </ul>
      </div>

      <p className="mt-8 text-center text-[13px] text-subtle">
        {status === 'offline'
          ? 'The backend is offline, so no flow is shown.'
          : `Live bus throughput ${formatPower(net)} · values update at 2 Hz`}
      </p>
    </section>
  )
}

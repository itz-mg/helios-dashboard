'use client'

import { cn } from '@/lib/utils'
import { formatClock, formatNumber, splitPower } from '@/lib/helios/format'
import type { NodeSlug } from '@/lib/helios/types'
import { useLive } from './live-provider'

type Kind = 'power' | 'number' | 'percent' | 'fraction' | 'state' | 'signed-power'

export function LiveReading({
  node,
  metric,
  label,
  unit,
  size = 'md',
  digits = 1,
  kind = 'number',
  note,
}: {
  node: NodeSlug
  metric: string
  label: string
  unit?: string
  size?: 'md' | 'lg' | 'xl'
  digits?: number
  kind?: Kind
  note?: string
}) {
  const { state } = useLive()
  const record = state[node] as Record<string, unknown> | null
  const raw = record?.[metric]
  const timestamp = typeof record?.timestamp === 'string' ? record.timestamp : null

  let value: string | undefined
  let displayUnit = unit

  if (raw === null || raw === undefined) {
    value = undefined
  } else if (kind === 'power') {
    const power = splitPower(Number(raw), digits)
    value = power.value
    displayUnit = unit ?? power.unit
  } else if (kind === 'percent') {
    value = formatNumber(Number(raw), 0)
  } else if (kind === 'fraction') {
    value = formatNumber(Number(raw) * 100, 0)
  } else if (kind === 'state') {
    if (typeof raw === 'boolean') value = raw ? 'On' : 'Off'
    else value = String(raw).charAt(0).toUpperCase() + String(raw).slice(1)
  } else if (kind === 'signed-power') {
    const numeric = Number(raw)
    const magnitude = splitPower(Math.abs(numeric), digits)
    value = `${numeric > 0 ? '+' : numeric < 0 ? '−' : ''}${magnitude.value}`
    displayUnit = unit ?? magnitude.unit
  } else {
    value = formatNumber(Number(raw), digits)
  }

  const resolvedNote = note ?? (timestamp ? `Updated ${formatClock(timestamp)}` : 'Awaiting telemetry')

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[14px] text-muted-foreground">{label}</p>
      <p
        className={cn(
          'tabular flex items-baseline gap-2 font-mono font-normal leading-none tracking-tight',
          size === 'md' && 'text-[34px]',
          size === 'lg' && 'text-[40px] md:text-[44px]',
          size === 'xl' && 'text-[56px] md:text-[72px]',
        )}
      >
        <span className={value ? 'text-foreground' : 'text-border-strong'}>{value ?? '—'}</span>
        {displayUnit && <span className={cn('text-[15px]', size === 'xl' && 'text-[17px]', 'text-subtle')}>{displayUnit}</span>}
      </p>
      {size !== 'md' && <span className="live-mark" aria-hidden="true" />}
      <p className="text-[13px] text-subtle">{resolvedNote}</p>
    </div>
  )
}

'use client'

import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { formatClock, formatNumber, splitPower } from '@/lib/helios/format'
import type { NodeSlug } from '@/lib/helios/types'
import { useLive } from './live-provider'

type Kind = 'power' | 'number' | 'percent' | 'fraction' | 'state' | 'signed-power'

/**
 * Eases the displayed number toward its target whenever telemetry updates,
 * so readings count up (or down) instead of snapping. Telemetry arrives at
 * about 2 Hz; the 650 ms ease keeps up without ever lagging behind.
 */
export function useAnimatedNumber(target: number | null, duration = 650): number | null {
  const [display, setDisplay] = useState<number | null>(target)
  const currentRef = useRef<number | null>(target)
  const rafRef = useRef<number | null>(null)

  useEffect(() => {
    if (target === null || !Number.isFinite(target)) {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
      currentRef.current = null
      setDisplay(null)
      return
    }
    const from = currentRef.current ?? target
    if (from === target) {
      setDisplay(target)
      return
    }
    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      const value = from + (target - from) * eased
      currentRef.current = value
      setDisplay(value)
      if (t < 1) rafRef.current = requestAnimationFrame(tick)
    }
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    rafRef.current = requestAnimationFrame(tick)
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    }
  }, [target, duration])

  return display
}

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

  // Numeric readings count up toward each new telemetry value; state
  // readings (On/Off, relay names) render directly.
  const numericRaw =
    raw === null || raw === undefined || typeof raw === 'boolean' || kind === 'state' ? null : Number(raw)
  const numericTarget = numericRaw !== null && Number.isFinite(numericRaw) ? numericRaw : null
  const animated = useAnimatedNumber(numericTarget)
  const numeric = animated ?? numericTarget

  let value: string | undefined
  let displayUnit = unit

  if (raw === null || raw === undefined) {
    value = undefined
  } else if (kind === 'power') {
    const power = splitPower(numeric, digits)
    value = power.value
    displayUnit = unit ?? power.unit
  } else if (kind === 'percent') {
    value = formatNumber(numeric, 0)
  } else if (kind === 'fraction') {
    value = numeric === null ? undefined : formatNumber(numeric * 100, 0)
  } else if (kind === 'state') {
    if (typeof raw === 'boolean') value = raw ? 'On' : 'Off'
    else value = String(raw).charAt(0).toUpperCase() + String(raw).slice(1)
  } else if (kind === 'signed-power') {
    const signed = numeric ?? 0
    const magnitude = splitPower(Math.abs(signed), digits)
    value = `${signed > 0 ? '+' : signed < 0 ? '−' : ''}${magnitude.value}`
    displayUnit = unit ?? magnitude.unit
  } else {
    value = formatNumber(numeric, digits)
  }

  const resolvedNote = note ?? (timestamp ? `Updated ${formatClock(timestamp)}` : 'Awaiting telemetry')

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[14px] text-muted-foreground">{label}</p>
      <p
        className={cn(
          'tabular flex items-baseline gap-2 font-display font-light leading-none tracking-tight',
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

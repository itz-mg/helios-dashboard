'use client'

import { BatteryCharging, PlugZap } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatPower } from '@/lib/helios/format'
import { useLive } from './live-provider'

/**
 * A live battery gauge: the fill tracks SOC, and the light that travels across
 * it only runs while the pack is actually taking charge.
 */
export function BatteryCharge({ className, compact = false }: { className?: string; compact?: boolean }) {
  const { state, status } = useLive()
  const battery = state.battery
  const soc = Number(battery?.soc)
  const power = Number(battery?.power ?? 0)
  const available = Number.isFinite(soc) && status !== 'offline'
  const level = available ? Math.min(100, Math.max(0, soc)) : 0
  const charging = available && power < -0.5
  const supplying = available && power > 0.5

  const label = !available ? 'No battery data' : charging ? 'Charging' : supplying ? 'Supplying load' : 'Holding charge'
  const Icon = charging ? BatteryCharging : PlugZap

  return (
    <div className={cn('flex flex-col gap-2.5', className)}>
      <div className="flex items-center justify-between gap-4">
        <span className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
          <Icon
            className={cn('size-3.5', charging ? 'text-success' : supplying ? 'text-terracotta' : 'text-subtle')}
            strokeWidth={1.6}
            aria-hidden="true"
          />
          {label}
        </span>
        <span className="tabular font-mono text-[11px] text-subtle">
          {available ? `${Math.round(level)}%` : '—'}
          {available && Math.abs(power) > 0.5 ? ` · ${formatPower(Math.abs(power))}` : ''}
        </span>
      </div>

      <div
        className={cn(
          'charge-cell charge-track relative h-3.5 w-full overflow-hidden rounded-full border',
          charging && 'charge-track-live',
        )}
        role="meter"
        aria-valuenow={Math.round(level)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Battery state of charge"
      >
        <span className="charge-fill absolute inset-y-0 left-0 rounded-full" style={{ width: `${level}%` }} />
        {available && (
          <span
            className={cn('charge-shimmer absolute inset-y-0 left-0 rounded-full', charging && 'is-charging')}
            style={{ width: `${level}%` }}
            aria-hidden="true"
          />
        )}
      </div>

      {!compact && (
        <p className="text-[11px] leading-snug text-subtle">
          {!available
            ? 'Waiting for a battery packet from the bus.'
            : charging
              ? `${formatPower(Math.abs(power))} flowing into the pack`
              : supplying
                ? `${formatPower(power)} drawn from the pack`
                : 'No current in or out of the pack'}
        </p>
      )}
    </div>
  )
}

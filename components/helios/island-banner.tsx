'use client'

import { ZapOff, CloudLightning } from 'lucide-react'
import { formatNumber, formatPower } from '@/lib/helios/format'
import { cn } from '@/lib/utils'
import { useLive } from './live-provider'

/**
 * Cinematic moment: when the grid is lost (Island Mode) or a storm is being
 * prepared for, a full-width banner drops in over the overview — a brief
 * crimson flash across the page, then a slowly breathing alarm panel with
 * the live battery state. It is purely presentational: it reads the same
 * live state as everything else and changes nothing.
 */
export function IslandBanner() {
  const { state } = useLive()
  const mode = state.ai?.mode ?? state.meta.mode
  const gridConnected = state.grid?.connected ?? true
  const island = mode === 'ISLAND' || !gridConnected
  const storm = !island && mode === 'STORM_PREP'

  if (!island && !storm) return null

  const soc = state.battery?.soc
  const essential = state.load?.essential_power

  return (
    <>
      {island && <div key={mode} className="mode-flash" aria-hidden="true" />}
      <div
        key={`${mode}-${gridConnected}`}
        className={cn(
          'mode-in relative overflow-hidden rounded-2xl border px-6 py-5 md:px-8',
          island
            ? 'alarm-live border-[#ff3366]/50 bg-[#ff3366]/[0.12]'
            : 'alarm-amber border-[#ff5c00]/50 bg-[#ff5c00]/[0.12]',
        )}
        role="status"
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-4">
            <span
              className={cn(
                'mt-1 flex size-10 shrink-0 items-center justify-center rounded-full border',
                island ? 'border-[#ff3366]/60 text-[#ff3366]' : 'border-[#ff5c00]/60 text-[#ff5c00]',
              )}
            >
              {island ? <ZapOff className="size-5" strokeWidth={1.8} /> : <CloudLightning className="size-5" strokeWidth={1.8} />}
            </span>
            <div className="flex flex-col gap-1">
              <p
                className={cn(
                  'font-display text-[26px] font-light leading-none tracking-tight md:text-[30px]',
                  island ? 'text-[#ff3366]' : 'text-[#ff5c00]',
                )}
              >
                {island ? 'Island Mode — grid lost' : 'Storm prep — charging to 95%'}
              </p>
              <p className="text-[14px] text-muted-foreground">
                {island
                  ? 'The microgrid is on its own. Battery on essentials, non-essential loads shed.'
                  : 'Pre-charging the battery and shedding loads before the storm arrives.'}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-baseline gap-6 pl-14 md:pl-0">
            <p className="flex flex-col">
              <span className="font-mono text-[11px] tracking-[0.12em] text-subtle">BATTERY</span>
              <span className="tabular font-mono text-[24px] leading-none text-foreground">
                {soc === undefined || soc === null ? '—' : `${formatNumber(soc, 0)}%`}
              </span>
            </p>
            <p className="flex flex-col">
              <span className="font-mono text-[11px] tracking-[0.12em] text-subtle">ESSENTIALS</span>
              <span className="tabular font-mono text-[24px] leading-none text-foreground">
                {essential === undefined || essential === null ? '—' : formatPower(essential)}
              </span>
            </p>
          </div>
        </div>
      </div>
    </>
  )
}

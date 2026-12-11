'use client'

import { useState } from 'react'
import { AlertCircle, Check, Loader2 } from 'lucide-react'
import { api, DEMO_MODES } from '@/lib/helios/api'
import { formatMode } from '@/lib/helios/format'
import { cn } from '@/lib/utils'
import { useLive } from './live-provider'

export function ModeControls({ className }: { className?: string }) {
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
    <div className={cn('flex flex-col gap-4', className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[14px] text-muted-foreground">
          Demo scenarios ·{' '}
          <span className="text-foreground">{formatMode(current ?? state.meta.mode)}</span>
        </p>
        <p className="font-mono text-[11px] tracking-[0.12em] text-subtle">
          BATTERY TARGET {state.ai?.battery_target_soc ?? 90}%
        </p>
      </div>

      <div className="stagger grid grid-cols-2 gap-2 lg:grid-cols-4">
        {DEMO_MODES.map((scenario) => {
          const active = current === scenario.mode
          const working = busy === scenario.action
          return (
            <button
              key={scenario.action}
              type="button"
              onClick={() => run(scenario.action)}
              disabled={disabled}
              aria-pressed={active}
              className={cn(
                'group flex flex-col gap-1 rounded-xl border px-4 py-3 text-left text-[#111111] transition-[background-color,border-color,box-shadow,transform] duration-300',
                active
                  ? scenario.mode === 'ISLAND'
                    ? 'alarm-live border-[#ff3366] bg-white'
                    : 'glow-live border-[#ff5c00] bg-white'
                  : 'border-black/10 bg-white hover:-translate-y-0.5 hover:border-black/20 hover:shadow-[0_12px_28px_-16px_rgb(0_0_0/0.6)]',
                disabled && 'cursor-not-allowed opacity-60',
              )}
            >
              <span className="flex items-center gap-1.5 text-[15px] leading-tight">
                {working ? (
                  <Loader2 className="size-3.5 animate-spin text-terracotta" strokeWidth={2} aria-hidden="true" />
                ) : applied === scenario.mode ? (
                  <Check className="size-3.5 text-success" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <span className="relative flex size-1.5 items-center justify-center">
                    <span
                      className={cn(
                        'size-1.5 rounded-full',
                        active ? (scenario.mode === 'ISLAND' ? 'bg-[#ff3366]' : 'bg-terracotta') : 'bg-black/20',
                      )}
                    />
                    {active && (
                      <span className="ring-live" style={{ color: scenario.mode === 'ISLAND' ? '#ff3366' : 'var(--accent)' }} />
                    )}
                  </span>
                )}
                {scenario.label}
              </span>
              <span className="text-[12px] leading-snug text-subtle">{scenario.hint}</span>
            </button>
          )
        })}
      </div>

      {error && (
        <p role="alert" className="flex items-center gap-1.5 text-[13px] text-destructive">
          <AlertCircle className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  )
}

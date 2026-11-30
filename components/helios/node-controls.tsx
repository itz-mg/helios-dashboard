'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { api } from '@/lib/helios/api'
import type { NodeSlug } from '@/lib/helios/types'
import { cn } from '@/lib/utils'
import { useLive } from './live-provider'

type Toggle = { action: string; label: string; description: string; on: boolean; disabled?: boolean }

export function NodeControls({ node }: { node: NodeSlug }) {
  const { state, status } = useLive()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const toggles: Toggle[] = []

  if (node === 'load') {
    toggles.push(
      {
        action: 'essential',
        label: 'Essential loads',
        description: 'Lighting, fridge and gateway — the last bank to be shed.',
        on: Boolean(state.load?.essential_on),
      },
      {
        action: 'nonessential',
        label: 'Non-essential loads',
        description: 'Comfort loads the optimiser sheds first during storm or island mode.',
        on: Boolean(state.load?.nonessential_on),
        disabled: state.ai?.mode === 'ISLAND' || state.ai?.mode === 'STORM_PREP',
      },
    )
  } else if (node === 'battery') {
    toggles.push({
      action: 'relay',
      label: 'Battery relay',
      description: 'Open the relay to isolate storage from the 12 V bus.',
      on: (state.battery?.relay_state ?? 'closed').toLowerCase() === 'closed',
    })
  } else if (node === 'solar') {
    toggles.push({
      action: 'mppt',
      label: 'MPPT tracking',
      description: 'Disable to run the panel at a fixed duty cycle (roughly half the harvest).',
      on: state.solar?.mppt_enabled ?? (state.solar?.relay_state ?? 'closed').toLowerCase() === 'closed',
    })
  }

  if (!toggles.length) {
    return (
      <p className="text-[13px] text-subtle">The grid substation has no operator controls — it is driven by the utility.</p>
    )
  }

  const toggle = async (item: Toggle) => {
    setBusy(item.action)
    setError(null)
    try {
      if (item.action === 'relay') {
        await api.nodeCommand('battery', 'relay', { state: item.on ? 'OPEN' : 'CLOSED' })
      } else {
        await api.nodeCommand(node, item.action, { state: !item.on })
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The command was rejected.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <dl className="border-t">
        {toggles.map((item) => (
          <div key={item.action} className="flex items-start justify-between gap-6 border-b py-4">
            <div className="flex flex-col gap-0.5">
              <dt className="text-[15px]">{item.label}</dt>
              <dd className="max-w-[46ch] text-[13px] text-muted-foreground">{item.description}</dd>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={item.on}
              aria-label={`${item.label}: ${item.on ? 'on' : 'off'}`}
              disabled={busy !== null || status === 'offline' || item.disabled}
              onClick={() => toggle(item)}
              className={cn(
                'relative mt-0.5 flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors',
                item.on ? 'border-terracotta bg-terracotta/20' : 'border-border-strong bg-secondary',
                (busy !== null || status === 'offline' || item.disabled) && 'cursor-not-allowed opacity-50',
              )}
            >
              <span
                className={cn(
                  'absolute size-4 rounded-full transition-transform',
                  item.on ? 'translate-x-[22px] bg-terracotta' : 'translate-x-[3px] bg-border-strong',
                )}
                aria-hidden="true"
              />
              {busy === item.action && (
                <Loader2 className="absolute right-[-22px] size-3.5 animate-spin text-subtle" aria-hidden="true" />
              )}
            </button>
          </div>
        ))}
      </dl>
      {error && (
        <p role="alert" className="text-[13px] text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

'use client'

import { useEffect } from 'react'
import { useLive } from './live-provider'

export type Crisis = 'island' | 'storm' | 'offline' | null

/**
 * The dashboard's crisis state, from live telemetry:
 * - island: the grid is lost (Island Mode) — a power outage.
 * - storm: storm prep is running — a warning, not yet a crisis.
 * - offline: the backend is unreachable — no data at all.
 * Island wins over storm, and both win over offline.
 */
export function useCrisis(): Crisis {
  const { state, status } = useLive()
  const mode = state.ai?.mode ?? state.meta.mode
  const gridConnected = state.grid?.connected ?? true
  if (mode === 'ISLAND' || !gridConnected) return 'island'
  if (mode === 'STORM_PREP') return 'storm'
  if (status === 'offline') return 'offline'
  return null
}

/**
 * Syncs the current crisis onto <body> so the whole page can go dramatic:
 * a red wash, a darkened panel, a crimson sun ring. Mounted on the overview;
 * it cleans up when the page unmounts.
 */
export function CrisisBodySync() {
  const crisis = useCrisis()
  useEffect(() => {
    document.body.classList.toggle('crisis-island', crisis === 'island')
    document.body.classList.toggle('crisis-storm', crisis === 'storm')
    document.body.classList.toggle('crisis-offline', crisis === 'offline')
    return () => {
      document.body.classList.remove('crisis-island', 'crisis-storm', 'crisis-offline')
    }
  }, [crisis])
  return null
}

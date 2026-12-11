'use client'

import { useEffect, useRef, useState } from 'react'
import { useLive } from './live-provider'
import type { SystemState } from '@/lib/helios/types'

/**
 * Keeps the last N values of a live measurement, one per telemetry packet
 * (about 2 Hz), for the mini bar charts and sparklines on the overview.
 * A sample is kept whenever the value changes, and at least once a second
 * even when it holds steady, so a flat line still draws as a chart.
 */
export function useSamples(select: (state: SystemState) => number | null, count = 16): number[] {
  const { state } = useLive()
  const [samples, setSamples] = useState<number[]>([])
  const lastRef = useRef<{ value: number | null; at: number }>({ value: null, at: 0 })

  useEffect(() => {
    const value = select(state)
    if (value === null || !Number.isFinite(value)) return
    const now = Date.now()
    const last = lastRef.current
    if (last.value === value && now - last.at < 1000) return
    lastRef.current = { value, at: now }
    setSamples((prev) => [...prev.slice(-(count - 1)), value])
  }, [state, count])

  return samples
}

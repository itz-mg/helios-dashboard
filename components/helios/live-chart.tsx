'use client'

import { useEffect, useRef, useState } from 'react'
import {
  Chart,
  Filler,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
  type ChartConfiguration,
} from 'chart.js'
import { api } from '@/lib/helios/api'
import { formatClock, formatTime } from '@/lib/helios/format'
import type { HistoryPoint, NodeSlug } from '@/lib/helios/types'
import { cn } from '@/lib/utils'
import { useLive } from './live-provider'

Chart.register(LineController, LineElement, PointElement, LinearScale, Filler, Tooltip)

const ACCENT = '#ffb800'
const ACCENT_FILL = 'rgba(255, 184, 0, 0.10)'
const GRID = 'rgba(241, 245, 249, 0.08)'
const SUBTLE = '#64748b'
const MONO = '"IBM Plex Mono", ui-monospace, SFMono-Regular, monospace'

const RANGE_MS: Record<string, number> = {
  '1h': 3600000,
  '6h': 21600000,
  '24h': 86400000,
  '7d': 604800000,
  '30d': 2592000000,
}

export function LiveChart({
  node,
  range = '24h',
  unit,
  label,
  height = 280,
  live = true,
  yMax,
  className,
}: {
  node: NodeSlug
  range?: string
  unit?: string
  label: string
  height?: number
  live?: boolean
  yMax?: number
  className?: string
}) {
  const { state, status } = useLive()
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const chartRef = useRef<Chart<'line'> | null>(null)
  const [points, setPoints] = useState<HistoryPoint[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [source, setSource] = useState<'influxdb' | 'memory' | null>(null)

  /* ---------------------------------------------------------------- fetch */
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)

    api
      .history(node, range)
      .then((response) => {
        if (cancelled) return
        setPoints(response.points ?? [])
        setSource(response.source)
        setLoading(false)
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        setError(cause instanceof Error ? cause.message : 'History is unavailable.')
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [node, range])

  /* ----------------------------------------------------------------- chart */
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const config: ChartConfiguration<'line'> = {
      type: 'line',
      data: {
        datasets: [
          {
            data: [],
            borderColor: ACCENT,
            backgroundColor: ACCENT_FILL,
            borderWidth: 1.5,
            fill: true,
            pointRadius: 0,
            pointHoverRadius: 3,
            pointHoverBackgroundColor: ACCENT,
            tension: 0.32,
            spanGaps: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        parsing: false,
        normalized: true,
        interaction: { mode: 'nearest', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            displayColors: false,
            backgroundColor: '#101c31',
            padding: 8,
            cornerRadius: 4,
            titleFont: { family: MONO, size: 10 },
            bodyFont: { family: MONO, size: 11 },
            callbacks: {
              title: (items) => (items.length ? formatClock(items[0].parsed.x as number) : ''),
              label: (item) => `${Number(item.parsed.y).toFixed(1)}${unit ? ` ${unit}` : ''}`,
            },
          },
        },
        scales: {
          x: {
            type: 'linear',
            grid: { display: false },
            border: { display: false },
            ticks: {
              maxTicksLimit: 5,
              color: SUBTLE,
              font: { family: MONO, size: 10 },
              callback: (value) => formatTime(Number(value)),
            },
          },
          y: {
            grid: { color: GRID, drawTicks: false },
            border: { display: false },
            suggestedMax: yMax,
            ticks: {
              maxTicksLimit: 4,
              color: SUBTLE,
              font: { family: MONO, size: 10 },
              callback: (value) => `${Number(value)}`,
            },
          },
        },
      },
    }

    const chart = new Chart(canvas, config)
    chartRef.current = chart

    return () => {
      chart.destroy()
      chartRef.current = null
    }
    // The chart instance is created once; data is pushed in the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /* ------------------------------------------------------------ live append */
  const latest = state[node]
  useEffect(() => {
    if (!live || !latest) return
    const record = latest as unknown as Record<string, number | undefined>
    const value = Number(node === 'battery' ? record.soc : record.power)
    const t = latest.timestamp ? Date.parse(latest.timestamp) : Date.now()
    if (!Number.isFinite(value) || !Number.isFinite(t)) return

    setPoints((previous) => {
      const last = previous[previous.length - 1]
      if (last && t <= last.t) return previous
      const next = last ? [...previous, { t, v: value }] : previous
      const windowMs = RANGE_MS[range] ?? RANGE_MS['24h']
      const cutoff = Date.now() - windowMs
      let start = 0
      while (start < next.length && next[start].t < cutoff) start += 1
      const trimmed = start > 0 ? next.slice(start) : next
      return trimmed.length > 900 ? trimmed.slice(trimmed.length - 900) : trimmed
    })
  }, [latest, live, node, range])

  /* ---------------------------------------------------------------- render */
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    chart.data.datasets[0].data = points.map((point) => ({ x: point.t, y: point.v }))
    chart.update('none')
  }, [points])

  const first = points[0]?.t
  const last = points[points.length - 1]?.t

  return (
    <figure className={cn('chart-stage flex flex-col gap-3', className)} aria-label={label}>
      <div className="chart-3d relative border-b" style={{ height }}>
        <canvas ref={canvasRef} role="img" aria-label={`${label} time series`} />

        {points.length === 0 && !loading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-center">
            <p className="bg-background px-3 font-serif text-[18px] italic text-muted-foreground">Nothing to plot yet</p>
            <p className="max-w-[42ch] bg-background px-3 text-[13px] text-subtle">
              {error ?? 'Start the backend with "npm run server" and points will appear here.'}
            </p>
          </div>
        )}

        {loading && (
          <div className="absolute inset-0 flex items-center justify-center">
            <p className="bg-background px-3 font-serif text-[16px] italic text-subtle">Loading history…</p>
          </div>
        )}

        <span className="absolute -top-0.5 left-0 bg-background pr-2 font-mono text-[11px] text-subtle">{unit}</span>
        {status !== 'offline' && source === 'memory' && (
          <span className="absolute right-0 top-0 bg-background pl-2 font-mono text-[10px] tracking-[0.1em] text-subtle">
            IN-MEMORY
          </span>
        )}
      </div>

      <div className="flex justify-between font-mono text-[11px] text-subtle" aria-hidden="true">
        <span>{first ? formatTime(first) : '—'}</span>
        <span>{last ? formatTime(last) : '—'}</span>
      </div>
    </figure>
  )
}

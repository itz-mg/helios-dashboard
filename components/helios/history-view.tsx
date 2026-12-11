'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/helios/api'
import { formatNumber, formatPower } from '@/lib/helios/format'
import type { HistoryResponse, NodeSlug } from '@/lib/helios/types'
import { nodes } from '@/lib/nodes'
import { cn } from '@/lib/utils'
import { LiveChart } from './live-chart'
import { Reading } from './page'

const RANGES = [
  { label: '1 hour', value: '1h' },
  { label: '6 hours', value: '6h' },
  { label: '24 hours', value: '24h' },
  { label: '7 days', value: '7d' },
  { label: '30 days', value: '30d' },
]

function Segmented({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: { label: string; value: string }[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'rounded-md px-3 py-1.5 text-[14px] transition-colors',
            value === option.value
              ? 'bg-foreground/[0.07] text-foreground'
              : 'text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function HistoryView() {
  const [slug, setSlug] = useState<NodeSlug>(nodes[0].slug)
  const [range, setRange] = useState('24h')
  const [stats, setStats] = useState<HistoryResponse['stats']>(null)
  const [source, setSource] = useState<HistoryResponse['source'] | null>(null)
  const [failed, setFailed] = useState(false)

  const node = nodes.find((item) => item.slug === slug) ?? nodes[0]
  const rangeLabel = RANGES.find((item) => item.value === range)?.label ?? range
  const isBattery = node.slug === 'battery'

  useEffect(() => {
    let cancelled = false
    api
      .history(slug, range)
      .then((response) => {
        if (cancelled) return
        setStats(response.stats)
        setSource(response.source)
        setFailed(false)
      })
      .catch(() => {
        if (cancelled) return
        setStats(null)
        setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [slug, range])

  const average = isBattery ? formatNumber(stats?.average, 0) : stats ? formatPower(stats.average) : undefined
  const peak = isBattery ? formatNumber(stats?.peak, 0) : stats ? formatPower(stats.peak) : undefined
  const third = isBattery
    ? stats
      ? `${formatNumber(stats.min, 0)}%`
      : undefined
    : stats
      ? `${formatNumber(stats.energyWh, 1)} Wh`
      : undefined

  return (
    <div className="flex flex-col gap-12">
      <div className="flex flex-col gap-4 border-b pb-6 md:flex-row md:items-center md:justify-between">
        <Segmented
          label="Measurement"
          options={nodes.map((item) => ({ label: item.short, value: item.slug }))}
          value={slug}
          onChange={(value) => setSlug(value as NodeSlug)}
        />
        <Segmented label="Time range" options={RANGES} value={range} onChange={setRange} />
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-[22px] font-light leading-tight tracking-[-0.01em]">
            {node.name}, last {rangeLabel}
          </h2>
          {source && (
            <span className="font-mono text-[10px] tracking-[0.12em] text-subtle">
              {source === 'influxdb' ? 'INFLUXDB' : 'IN-MEMORY BUFFER'}
            </span>
          )}
        </div>
        <div className="panel rounded-2xl border p-6 md:p-8">
          <LiveChart
            node={slug}
            range={range}
            unit={node.primaryUnit}
            label={`${node.name} over the last ${rangeLabel}`}
            height={340}
            className="mt-4"
          />
        </div>
      </div>

      <section aria-label="Summary" className="deck grid grid-cols-1 border-t sm:grid-cols-3">
        <div className="border-b py-8 sm:border-b-0 sm:pr-8">
          <Reading
            label="Average"
            unit={node.primaryUnit}
            value={average}
            note={failed ? 'The backend is offline' : `Mean over the last ${rangeLabel}`}
          />
        </div>
        <div className="border-b py-8 sm:border-b-0 sm:border-l sm:px-8">
          <Reading
            label="Peak"
            unit={node.primaryUnit}
            value={peak}
            note={failed ? 'The backend is offline' : `Highest reading in the last ${rangeLabel}`}
          />
        </div>
        <div className="py-8 sm:border-l sm:pl-8">
          <Reading
            label={isBattery ? 'Lowest' : 'Energy'}
            value={third}
            note={
              isBattery
                ? 'Deepest discharge of the window'
                : `Power integrated over the last ${rangeLabel}`
            }
          />
        </div>
      </section>
    </div>
  )
}

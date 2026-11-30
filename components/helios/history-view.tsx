'use client'

import { useState } from 'react'
import { ChartFrame, Reading } from '@/components/helios/page'
import { nodes } from '@/lib/nodes'
import { cn } from '@/lib/utils'

const ranges = ['1 hour', '6 hours', '24 hours', '7 days', '30 days']

function Segmented({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: string[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={cn(
            'rounded-md px-3 py-1.5 text-[14px] transition-colors',
            value === option
              ? 'bg-foreground/[0.07] text-foreground'
              : 'text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground',
          )}
        >
          {option}
        </button>
      ))}
    </div>
  )
}

export function HistoryView() {
  const [measurement, setMeasurement] = useState(nodes[0].short)
  const [range, setRange] = useState('24 hours')
  const node = nodes.find((item) => item.short === measurement) ?? nodes[0]

  return (
    <div className="flex flex-col gap-12">
      <div className="flex flex-col gap-4 border-b pb-6 md:flex-row md:items-center md:justify-between">
        <Segmented label="Measurement" options={nodes.map((item) => item.short)} value={measurement} onChange={setMeasurement} />
        <Segmented label="Time range" options={ranges} value={range} onChange={setRange} />
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="font-serif text-[22px] leading-tight tracking-[-0.01em]">
          {node.name}, {range === '1 hour' ? 'last hour' : `last ${range}`}
        </h2>
        <ChartFrame label={`${node.name} over the last ${range}`} unit={node.primaryUnit} className="mt-4 [&>div:first-child]:min-h-80" />
      </div>

      <section aria-label="Summary" className="grid grid-cols-1 border-t sm:grid-cols-3">
        <div className="border-b py-8 sm:border-b-0 sm:pr-8">
          <Reading label="Average" unit={node.primaryUnit} note={`Mean over the selected ${range}`} />
        </div>
        <div className="border-b py-8 sm:border-b-0 sm:border-l sm:px-8">
          <Reading label="Peak" unit={node.primaryUnit} note={`Highest reading in the ${range}`} />
        </div>
        <div className="py-8 sm:border-l sm:pl-8">
          <Reading label="Energy" unit="Wh" note={`Power integrated over the ${range}`} />
        </div>
      </section>
    </div>
  )
}

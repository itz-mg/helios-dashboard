'use client'

import { getNode, type ReadingKind } from '@/lib/nodes'
import { formatAgo, formatClock, formatNumber, splitPower } from '@/lib/helios/format'
import { cn } from '@/lib/utils'
import { BatteryCharge } from './battery-charge'
import { LiveChart } from './live-chart'
import { LiveReading } from './live-reading'
import { ConnectionStatus } from './live-status'
import { NodeControls } from './node-controls'
import { useLive } from './live-provider'
import { PageContainer, PageHeader, SectionTitle, TextLink } from './page'

function formatMetric(raw: unknown, kind: ReadingKind = 'number', digits = 1): { value: string; unit?: string } {
  if (raw === null || raw === undefined) return { value: '—' }
  if (kind === 'state') {
    if (typeof raw === 'boolean') return { value: raw ? 'On' : 'Off' }
    const text = String(raw)
    return { value: text.charAt(0).toUpperCase() + text.slice(1) }
  }
  if (kind === 'fraction') {
    return { value: formatNumber(Number(raw) * 100, 0), unit: '%' }
  }
  if (kind === 'percent') return { value: formatNumber(Number(raw), 0), unit: '%' }
  if (kind === 'power') {
    const power = splitPower(Number(raw), digits)
    return { value: power.value, unit: power.unit }
  }
  if (kind === 'signed-power') {
    const numeric = Number(raw)
    const magnitude = splitPower(Math.abs(numeric), digits)
    return { value: `${numeric > 0 ? '+' : numeric < 0 ? '−' : ''}${magnitude.value}`, unit: magnitude.unit }
  }
  return { value: formatNumber(Number(raw), digits) }
}

export function NodeDetail({ slug }: { slug: string }) {
  const node = getNode(slug)
  const { state, status } = useLive()
  if (!node) return null

  const telemetry = state[node.slug] as Record<string, unknown> | null
  const lastSeen = typeof telemetry?.timestamp === 'string' ? telemetry.timestamp : null

  return (
    <PageContainer className="flex flex-col gap-16 md:gap-20">
      <PageHeader
        eyebrow={`Node ${node.index} · ${node.role}`}
        title={node.name}
        description={node.description}
        aside={<ConnectionStatus />}
      />

      <section
        aria-label={`${node.name} measurements`}
        className="slab flex flex-col gap-12 rounded-xl border bg-surface/70 p-6 md:p-8"
      >
        <LiveReading
          node={node.slug}
          metric={node.primaryMetric}
          kind={node.primaryKind}
          label={node.primaryLabel}
          unit={node.primaryUnit}
          size="xl"
        />

        {node.slug === 'battery' && <BatteryCharge className="max-w-sm" />}

        <dl className="deck grid grid-cols-1 border-t sm:grid-cols-2">
          {node.measurements.map((measurement, index) => {
            const formatted = formatMetric(telemetry?.[measurement.metric], measurement.kind, measurement.digits ?? 1)
            return (
              <div
                key={measurement.label}
                className={`flex items-baseline justify-between gap-6 border-b py-4 ${index % 2 === 0 ? 'sm:pr-8' : 'sm:border-l sm:pl-8'}`}
              >
                <dt className="text-[14px] text-muted-foreground">{measurement.label}</dt>
                <dd className="tabular flex items-baseline gap-1.5 font-mono text-[18px]">
                  <span className={formatted.value === '—' ? 'text-border-strong' : 'text-foreground'}>{formatted.value}</span>
                  {(formatted.unit ?? measurement.unit) && (
                    <span className="text-[12px] text-subtle">{formatted.unit ?? measurement.unit}</span>
                  )}
                </dd>
              </div>
            )
          })}
        </dl>
      </section>

      <section className="flex flex-col gap-6">
        <SectionTitle
          title="Operator controls"
          hint="Commands are published to helios/&lt;node&gt;/cmd/&lt;action&gt; and applied by the optimiser."
        />
        <NodeControls node={node.slug} />
      </section>

      <section className="flex flex-col gap-8">
        <SectionTitle
          title="Recent history"
          hint="The last 24 hours of this node."
          action={<TextLink href="/history">Open history</TextLink>}
        />
        <div className="panel rounded-2xl border p-6 md:p-8">
          <LiveChart node={node.slug} range="24h" unit={node.primaryUnit} label={`${node.name} history`} height={300} />
        </div>
      </section>

      <section className="flex flex-col gap-6">
        <SectionTitle title="About this node" />
        <dl className="deck grid grid-cols-1 border-t sm:grid-cols-2">
          {[
            ...node.details,
            {
              label: 'Data source',
              value:
                status === 'offline'
                  ? 'Backend offline'
                  : state.meta.source === 'hardware'
                    ? 'MQTT · live hardware'
                    : state.meta.source === 'simulation'
                      ? 'Simulation engine'
                      : 'Waiting',
            },
            {
              label: 'Last communication',
              value: lastSeen ? `${formatClock(lastSeen)} · ${formatAgo(lastSeen)}` : '—',
            },
          ].map((detail, index) => (
            <div
              key={detail.label}
              className={cn(
                'flex items-baseline justify-between gap-6 border-b py-4',
                index % 2 === 0 ? 'sm:pr-8' : 'sm:border-l sm:pl-8',
              )}
            >
              <dt className="text-[14px] text-muted-foreground">{detail.label}</dt>
              <dd className="text-[14px]">{detail.value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </PageContainer>
  )
}

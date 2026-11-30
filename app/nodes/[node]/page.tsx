import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import {
  ChartFrame,
  ConnectionStatus,
  PageContainer,
  PageHeader,
  Reading,
  SectionTitle,
  TextLink,
} from '@/components/helios/page'
import { getNode, nodes } from '@/lib/nodes'

type Params = { params: Promise<{ node: string }> }

export function generateStaticParams() {
  return nodes.map((node) => ({ node: node.slug }))
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { node } = await params
  const definition = getNode(node)
  return { title: definition?.name ?? 'Node' }
}

export default async function NodePage({ params }: Params) {
  const { node: slug } = await params
  const node = getNode(slug)
  if (!node) notFound()

  return (
    <PageContainer className="flex flex-col gap-16 md:gap-20">
      <PageHeader
        eyebrow={`Node ${node.index} · ${node.role}`}
        title={node.name}
        description={node.description}
        aside={<ConnectionStatus />}
      />

      <section aria-label={`${node.name} measurements`} className="flex flex-col gap-12">
        <Reading label={node.primaryLabel} unit={node.primaryUnit} size="xl" />

        <dl className="grid grid-cols-1 border-t sm:grid-cols-2">
          {node.measurements.map((measurement, index) => (
            <div
              key={measurement.label}
              className={`flex items-baseline justify-between gap-6 border-b py-4 ${index % 2 === 0 ? 'sm:pr-8' : 'sm:border-l sm:pl-8'}`}
            >
              <dt className="text-[14px] text-muted-foreground">{measurement.label}</dt>
              <dd className="tabular flex items-baseline gap-1.5 font-mono text-[18px] text-border-strong">
                —{measurement.unit && <span className="text-[12px] text-subtle">{measurement.unit}</span>}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="flex flex-col gap-8">
        <SectionTitle
          title="Recent history"
          hint="The last 24 hours of this node."
          action={<TextLink href="/history">Open history</TextLink>}
        />
        <ChartFrame label={`${node.name} history`} unit={node.primaryUnit} />
      </section>

      <section className="flex flex-col gap-6">
        <SectionTitle title="About this node" />
        <dl className="grid grid-cols-1 border-t sm:grid-cols-2">
          {[...node.details, { label: 'Data source', value: 'Not connected' }, { label: 'Last communication', value: '—' }].map(
            (detail, index) => (
              <div
                key={detail.label}
                className={`flex items-baseline justify-between gap-6 border-b py-4 ${index % 2 === 0 ? 'sm:pr-8' : 'sm:border-l sm:pl-8'}`}
              >
                <dt className="text-[14px] text-muted-foreground">{detail.label}</dt>
                <dd className="text-[14px]">{detail.value}</dd>
              </div>
            ),
          )}
        </dl>
      </section>
    </PageContainer>
  )
}

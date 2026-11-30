import Link from 'next/link'
import { getNode, type NodeSlug } from '@/lib/nodes'
import { cn } from '@/lib/utils'

function FlowNode({ slug, stem }: { slug: NodeSlug; stem: 'below' | 'above' }) {
  const node = getNode(slug)!
  const Icon = node.icon
  const stemEl = (
    <span className="flex flex-col items-center" aria-hidden="true">
      <span className="h-12 w-px bg-border-strong" />
    </span>
  )
  return (
    <div className="flex flex-col items-center">
      {stem === 'above' && stemEl}
      <Link
        href={`/nodes/${node.slug}`}
        className="group flex w-56 flex-col items-center gap-2 rounded-lg px-4 py-4 text-center transition-colors hover:bg-foreground/[0.03]"
      >
        <Icon className="size-5 text-muted-foreground transition-colors group-hover:text-terracotta" strokeWidth={1.4} aria-hidden="true" />
        <span className="font-serif text-[22px] leading-tight tracking-[-0.01em]">{node.name}</span>
        <span className="flex items-center gap-2 text-[13px] text-subtle">
          {node.role}
          <span aria-hidden="true">·</span>
          Awaiting data
        </span>
      </Link>
      {stem === 'below' && stemEl}
    </div>
  )
}

function MobileNode({ slug }: { slug: NodeSlug }) {
  const node = getNode(slug)!
  const Icon = node.icon
  return (
    <li className="relative">
      <span
        className="absolute -left-[22px] top-1/2 size-[7px] -translate-y-1/2 rounded-full border border-border-strong bg-background"
        aria-hidden="true"
      />
      <Link href={`/nodes/${node.slug}`} className="flex items-center gap-4 py-4">
        <Icon className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.4} aria-hidden="true" />
        <span className="flex flex-col">
          <span className="font-serif text-[20px] leading-tight tracking-[-0.01em]">{node.name}</span>
          <span className="text-[13px] text-subtle">
            {node.role} · Awaiting data
          </span>
        </span>
      </Link>
    </li>
  )
}

export function EnergyFlow({ className }: { className?: string }) {
  return (
    <section aria-labelledby="flow-heading" className={cn('flex flex-col', className)}>
      <h2 id="flow-heading" className="sr-only">
        Energy flow across the microgrid
      </h2>

      <div className="hidden md:block">
        <div className="grid grid-cols-2">
          <FlowNode slug="solar" stem="below" />
          <FlowNode slug="grid" stem="below" />
        </div>

        <div className="relative flex h-px items-center" aria-hidden="true">
          <span className="absolute inset-x-[10%] border-t border-dashed border-border-strong" />
          <span className="absolute left-1/4 size-[7px] -translate-x-1/2 rounded-full border border-border-strong bg-background" />
          <span className="absolute left-3/4 size-[7px] -translate-x-1/2 rounded-full border border-border-strong bg-background" />
          <span className="absolute left-1/2 -translate-x-1/2 bg-background px-4 font-mono text-[11px] tracking-[0.12em] text-subtle">
            12 V DC BUS
          </span>
        </div>

        <div className="grid grid-cols-2">
          <FlowNode slug="battery" stem="above" />
          <FlowNode slug="load" stem="above" />
        </div>
      </div>

      <div className="md:hidden">
        <p className="mb-2 font-mono text-[11px] tracking-[0.12em] text-subtle">12 V DC BUS</p>
        <ul className="ml-[3px] flex flex-col border-l border-dashed border-border-strong pl-[22px]">
          <MobileNode slug="solar" />
          <MobileNode slug="battery" />
          <MobileNode slug="load" />
          <MobileNode slug="grid" />
        </ul>
      </div>

      <p className="mt-8 text-center text-[13px] text-subtle">
        Power direction appears here once telemetry is connected.
      </p>
    </section>
  )
}

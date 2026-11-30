import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { cn } from '@/lib/utils'

export function PageContainer({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('mx-auto w-full max-w-[1200px] px-6 pb-24 pt-10 md:px-12 md:pt-14 lg:px-16', className)}>
      {children}
    </div>
  )
}

export function PageHeader({
  eyebrow,
  title,
  description,
  aside,
}: {
  eyebrow?: string
  title: string
  description?: string
  aside?: React.ReactNode
}) {
  return (
    <header className="fade-in flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
      <div className="flex max-w-xl flex-col gap-3">
        {eyebrow && <p className="text-[13px] text-subtle">{eyebrow}</p>}
        <h1 className="text-balance font-serif text-[34px] font-normal leading-[1.1] tracking-[-0.02em] md:text-[42px]">
          {title}
        </h1>
        {description && <p className="max-w-[46ch] text-[16px] leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      {aside}
    </header>
  )
}

export function SectionTitle({ title, hint, action }: { title: string; hint?: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-6">
      <div className="flex flex-col gap-1">
        <h2 className="font-serif text-[22px] font-normal leading-tight tracking-[-0.01em]">{title}</h2>
        {hint && <p className="text-[14px] text-muted-foreground">{hint}</p>}
      </div>
      {action}
    </div>
  )
}

export function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="group inline-flex items-center gap-1.5 text-[14px] text-terracotta-ink underline-offset-4 hover:underline"
    >
      {children}
      <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" strokeWidth={1.7} />
    </Link>
  )
}

export function ConnectionStatus({ className }: { className?: string }) {
  return (
    <dl className={cn('flex flex-col gap-1 text-[13px] md:items-end', className)}>
      <div className="flex items-center gap-2">
        <span className="size-1.5 rounded-full bg-border-strong" aria-hidden="true" />
        <dt className="sr-only">Connection</dt>
        <dd className="text-muted-foreground">Telemetry not connected</dd>
      </div>
      <div className="flex gap-1.5 text-subtle">
        <dt>Last update</dt>
        <dd className="tabular">—</dd>
      </div>
    </dl>
  )
}

export function Reading({
  label,
  unit,
  value,
  note = 'No measurement yet',
  size = 'md',
}: {
  label: string
  unit?: string
  value?: string
  note?: string
  size?: 'md' | 'lg' | 'xl'
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[14px] text-muted-foreground">{label}</p>
      <p
        className={cn(
          'tabular flex items-baseline gap-2 font-mono font-normal leading-none tracking-tight',
          size === 'md' && 'text-[34px]',
          size === 'lg' && 'text-[40px] md:text-[44px]',
          size === 'xl' && 'text-[56px] md:text-[72px]',
        )}
      >
        <span className={value ? 'text-foreground' : 'text-border-strong'}>{value ?? '—'}</span>
        {unit && <span className="text-[15px] text-subtle">{unit}</span>}
      </p>
      <p className="text-[13px] text-subtle">{note}</p>
    </div>
  )
}

export function ChartFrame({
  unit,
  label,
  className,
}: {
  unit?: string
  label: string
  className?: string
}) {
  return (
    <figure className={cn('flex flex-col gap-3', className)} aria-label={label}>
      <div className="relative min-h-56 flex-1 border-b">
        {[0, 1, 2, 3].map((line) => (
          <div
            key={line}
            className="absolute inset-x-0 border-t border-dashed border-border"
            style={{ top: `${line * 33.33}%` }}
            aria-hidden="true"
          />
        ))}
        {unit && <span className="absolute -top-0.5 left-0 bg-background pr-2 font-mono text-[11px] text-subtle">{unit}</span>}
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-center">
          <p className="bg-background px-3 font-serif text-[18px] italic text-muted-foreground">Nothing to plot yet</p>
          <p className="bg-background px-3 text-[13px] text-subtle">
            A line appears here once this measurement is recorded.
          </p>
        </div>
      </div>
      <div className="flex justify-between font-mono text-[11px] text-subtle" aria-hidden="true">
        {['—', '—', '—', '—', '—'].map((tick, index) => (
          <span key={index}>{tick}</span>
        ))}
      </div>
    </figure>
  )
}

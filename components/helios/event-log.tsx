'use client'

import { formatClock } from '@/lib/helios/format'
import { cn } from '@/lib/utils'
import { useLive } from './live-provider'

const SEVERITY_DOT: Record<string, string> = {
  info: 'bg-border-strong',
  warning: 'bg-warning',
  critical: 'bg-destructive',
}

export function EventLog({ limit = 6, className }: { limit?: number; className?: string }) {
  const { events, status } = useLive()
  const visible = events.slice(0, limit)

  if (status === 'offline') {
    return <p className={cn('text-[14px] text-subtle', className)}>The event timeline is unavailable while the backend is offline.</p>
  }

  if (!visible.length) {
    return <p className={cn('text-[14px] text-subtle', className)}>No system events yet.</p>
  }

  return (
    <ol className={cn('stagger border-t', className)}>
      {visible.map((event) => (
        <li key={event.id} className="depth-row flex items-start gap-4 border-b py-3.5">
          <span className="w-16 shrink-0 pt-0.5 font-mono text-[11px] tabular text-subtle">{formatClock(event.timestamp)}</span>
          <span className="pt-1.5">
            <span
              className={cn(
                'block size-1.5 rounded-full',
                SEVERITY_DOT[event.severity] ?? 'bg-border-strong',
                event.severity !== 'info' && 'motion-safe:animate-pulse',
              )}
              aria-hidden="true"
            />
          </span>
          <span className="flex flex-col gap-0.5">
            <span className="text-[14px] leading-snug">{event.message}</span>
            <span className="text-[12px] text-subtle">
              {event.type} · {event.actor}
            </span>
          </span>
        </li>
      ))}
    </ol>
  )
}

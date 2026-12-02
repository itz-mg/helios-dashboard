'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Activity, LayoutGrid, Menu, MessageCircle, Settings, Sun, X, type LucideIcon } from 'lucide-react'
import { nodes } from '@/lib/nodes'
import { cn } from '@/lib/utils'
import { LiveProvider, useLive } from './live-provider'
import { StatusDot } from './live-status'

type NavItem = { href: string; label: string; icon: LucideIcon }

const primary: NavItem[] = [{ href: '/', label: 'Overview', icon: LayoutGrid }]
const nodeItems: NavItem[] = nodes.map((node) => ({
  href: `/nodes/${node.slug}`,
  label: node.name,
  icon: node.icon,
}))
const analysis: NavItem[] = [
  { href: '/history', label: 'History', icon: Activity },
  { href: '/ai', label: 'Ask HELIOS', icon: MessageCircle },
]

function Wordmark() {
  return (
    <Link href="/" className="group relative flex items-center gap-2.5" aria-label="HELIOS home">
      <span className="relative flex size-[18px] items-center justify-center">
        <span className="orb-ring" aria-hidden="true" />
        <span className="orb-ring orb-ring-2" aria-hidden="true" />
        <span className="halo" aria-hidden="true" />
        <Sun
          className="relative size-[18px] text-terracotta motion-safe:animate-[helios-turn_26s_linear_infinite]"
          strokeWidth={1.5}
          aria-hidden="true"
        />
      </span>
      <span className="font-serif text-[22px] leading-none tracking-tight">Helios</span>
    </Link>
  )
}

function NavLink({ item, active, onNavigate }: { item: NavItem; active: boolean; onNavigate: () => void }) {
  const Icon = item.icon
  const nameplate = item.href === '/ai'
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'nav-link relative flex items-center gap-3 rounded-md px-3 py-2 text-[14px]',
        active
          ? 'bg-foreground/[0.07] text-foreground'
          : 'text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground',
        nameplate && 'nameplate text-foreground',
        nameplate && active && 'nameplate-active',
      )}
    >
      {nameplate && <span className="nameplate-sheen" aria-hidden="true" />}
      {active && (
        <span
          className="absolute -left-1 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-terracotta motion-safe:animate-[helios-breathe_3.4s_ease-in-out_infinite]"
          style={{ transformOrigin: 'center' }}
          aria-hidden="true"
        />
      )}
      <Icon className="size-4 shrink-0" strokeWidth={1.6} aria-hidden="true" />
      <span className={cn(nameplate && 'nameplate-label')}>{item.label}</span>
    </Link>
  )
}

function NavGroup({
  label,
  items,
  pathname,
  onNavigate,
}: {
  label?: string
  items: NavItem[]
  pathname: string
  onNavigate: () => void
}) {
  return (
    <div className="flex flex-col gap-0.5">
      {label && <p className="px-3 pb-1 text-[12px] text-subtle">{label}</p>}
      {items.map((item) => (
        <NavLink
          key={item.href}
          item={item}
          active={item.href === '/' ? pathname === '/' : pathname.startsWith(item.href)}
          onNavigate={onNavigate}
        />
      ))}
    </div>
  )
}

/** Sidebar connection line, driven by the live telemetry stream. */
function SidebarStatus() {
  const { status, state } = useLive()
  const label =
    status === 'offline'
      ? 'Backend offline'
      : status === 'connecting'
        ? 'Connecting…'
        : status === 'polling'
          ? 'Polling backend'
          : state.meta.source === 'hardware'
            ? 'Live hardware'
            : 'Simulated telemetry'

  return (
    <p className="flex items-center gap-2 px-3 text-[12px] text-subtle">
      <StatusDot tone={status === 'offline' ? 'down' : status === 'connecting' ? 'idle' : 'up'} />
      {label}
    </p>
  )
}

/** A hair-thin light travelling along the top of the content while data is live. */
function LiveSeam() {
  const { status } = useLive()
  return (
    <div
      aria-hidden="true"
      className={cn(
        'seam pointer-events-none fixed inset-x-0 top-14 z-30 h-px transition-opacity duration-700 lg:left-60 lg:top-0',
        status === 'live' || status === 'polling' ? 'opacity-70' : 'opacity-0',
      )}
    />
  )
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <LiveProvider>
      <Shell>{children}</Shell>
    </LiveProvider>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    setOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const close = () => setOpen(false)

  return (
    <div className="min-h-dvh">
      <div className="depth-floor" aria-hidden="true" />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-foreground focus:px-3 focus:py-2 focus:text-background"
      >
        Skip to content
      </a>

      <header className="fixed inset-x-0 top-0 z-30 flex h-14 items-center justify-between border-b bg-background/90 px-4 backdrop-blur lg:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open navigation"
          aria-expanded={open}
          className="-ml-2 flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-foreground/[0.05]"
        >
          <Menu className="size-5" strokeWidth={1.6} />
        </button>
        <Wordmark />
        <span className="size-9" aria-hidden="true" />
      </header>

      <div
        onClick={close}
        aria-hidden="true"
        className={cn(
          'fixed inset-0 z-40 bg-foreground/20 transition-opacity lg:hidden',
          open ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      />

      <aside
        aria-label="Primary"
        className={cn(
          'sidebar fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r bg-secondary px-4 pb-5 pt-6 transition-[transform,visibility] duration-200 lg:w-60 lg:visible lg:translate-x-0',
          open ? 'visible translate-x-0' : 'invisible -translate-x-full',
        )}
      >
        <span className="sidebar-beam" aria-hidden="true" />
        <div className="flex items-center justify-between px-3">
          <Wordmark />
          <button
            type="button"
            onClick={close}
            aria-label="Close navigation"
            className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-foreground/[0.05] lg:hidden"
          >
            <X className="size-4" strokeWidth={1.6} />
          </button>
        </div>

        <nav aria-label="Main" className="mt-10 flex flex-1 flex-col gap-7 overflow-y-auto">
          <NavGroup items={primary} pathname={pathname} onNavigate={close} />
          <NavGroup label="Nodes" items={nodeItems} pathname={pathname} onNavigate={close} />
          <NavGroup label="Explore" items={analysis} pathname={pathname} onNavigate={close} />
        </nav>

        <div className="flex flex-col gap-3 border-t pt-4">
          <NavLink
            item={{ href: '/settings', label: 'Settings', icon: Settings }}
            active={pathname.startsWith('/settings')}
            onNavigate={close}
          />
          <SidebarStatus />
        </div>
      </aside>

      <main id="main" className="stage min-h-dvh pt-14 lg:pl-60 lg:pt-0">
        <LiveSeam />
        {children}
      </main>
    </div>
  )
}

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

/** Tesla-style top bar: one row, short labels, nothing else competing. */
const topNav: NavItem[] = [
  { href: '/', label: 'Overview', icon: LayoutGrid },
  ...nodes.map((node) => ({ href: `/nodes/${node.slug}`, label: node.short, icon: node.icon })),
  { href: '/history', label: 'History', icon: Activity },
  { href: '/ai', label: 'Ask HELIOS', icon: MessageCircle },
]

function Wordmark() {
  return (
    <Link href="/" className="group relative flex shrink-0 items-center gap-2.5" aria-label="HELIOS home">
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
      <span className="font-display text-[22px] leading-none tracking-tight">Helios</span>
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
        'nav-link relative flex items-center gap-2 rounded-md px-3 py-2 text-[14px]',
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
    <p className="flex items-center gap-2 text-[12px] text-subtle">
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
        'seam pointer-events-none fixed inset-x-0 top-16 z-30 h-px transition-opacity duration-700',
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
  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href))

  return (
    <div className="min-h-dvh">
      <div className="depth-floor" aria-hidden="true" />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-foreground focus:px-3 focus:py-2 focus:text-background"
      >
        Skip to content
      </a>

      <header className="fixed inset-x-0 top-0 z-40 border-b bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-[1200px] items-center justify-between gap-4 px-6 md:px-12 lg:px-16">
          <Wordmark />

          <nav aria-label="Main" className="hidden items-center gap-0.5 lg:flex">
            {topNav.map((item) => (
              <NavLink key={item.href} item={item} active={isActive(item.href)} onNavigate={close} />
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <span className="hidden xl:block">
              <SidebarStatus />
            </span>
            <Link
              href="/settings"
              aria-label="Settings"
              aria-current={pathname.startsWith('/settings') ? 'page' : undefined}
              className={cn(
                'flex size-9 items-center justify-center rounded-md transition-colors',
                pathname.startsWith('/settings')
                  ? 'bg-foreground/[0.07] text-foreground'
                  : 'text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground',
              )}
            >
              <Settings className="size-4" strokeWidth={1.6} aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={() => setOpen((value) => !value)}
              aria-label={open ? 'Close navigation' : 'Open navigation'}
              aria-expanded={open}
              className="flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-foreground/[0.05] lg:hidden"
            >
              {open ? <X className="size-5" strokeWidth={1.6} /> : <Menu className="size-5" strokeWidth={1.6} />}
            </button>
          </div>
        </div>

        {open && (
          <nav aria-label="Mobile" className="border-t px-6 pb-4 pt-2 lg:hidden">
            <div className="flex flex-col gap-0.5">
              {topNav.map((item) => (
                <NavLink key={item.href} item={item} active={isActive(item.href)} onNavigate={close} />
              ))}
              <NavLink
                item={{ href: '/settings', label: 'Settings', icon: Settings }}
                active={pathname.startsWith('/settings')}
                onNavigate={close}
              />
            </div>
            <div className="mt-3 border-t pt-3">
              <SidebarStatus />
            </div>
          </nav>
        )}
      </header>

      <main id="main" className="stage min-h-dvh pt-16">
        <LiveSeam />
        {children}
      </main>
    </div>
  )
}

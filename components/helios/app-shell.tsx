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

/**
 * Top bar, like the reference picture: a dark pill of tabs floating on the
 * black screen — Overview, the four nodes, History, Ask HELIOS — with the
 * wordmark on the left and a square settings button on the right.
 */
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
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[14px] whitespace-nowrap transition-colors',
        active ? 'bg-white/15 text-white' : 'text-white/60 hover:text-white',
      )}
    >
      <Icon className="size-4 shrink-0" strokeWidth={1.6} aria-hidden="true" />
      {item.label}
    </Link>
  )
}

/** Sidebar connection line, driven by the live telemetry stream. */
function SidebarStatus() {
  const { status, state } = useLive()
  const mode = state.ai?.mode ?? state.meta.mode
  const island = mode === 'ISLAND' || !(state.grid?.connected ?? true)
  const label = island
    ? 'Grid lost · Island Mode'
    : status === 'offline'
      ? 'Backend offline'
      : status === 'connecting'
        ? 'Connecting…'
        : status === 'polling'
          ? 'Polling backend'
          : state.meta.source === 'hardware'
            ? 'Live hardware'
            : 'Simulated telemetry'

  return (
    <p className="flex items-center gap-2 text-[12px] text-white/50">
      <StatusDot tone={island || status === 'offline' ? 'down' : status === 'connecting' ? 'idle' : 'up'} />
      {label}
    </p>
  )
}

/** A hair-thin light travelling along the top of the content while data is live. */
function LiveSeam() {
  const { status, state } = useLive()
  const mode = state.ai?.mode ?? state.meta.mode
  const island = mode === 'ISLAND' || !(state.grid?.connected ?? true)
  return (
    <div
      aria-hidden="true"
      className={cn(
        'seam pointer-events-none fixed inset-x-0 top-16 z-30 h-px transition-opacity duration-700',
        island && 'seam-crisis',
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

  // /control and /control-phone are standalone pages reached only by their
  // URLs — no nav bar, no top padding: the board owns the whole screen.
  if (pathname === '/control' || pathname === '/control-phone') {
    return (
      <div className="min-h-dvh bg-black">
        <main id="main" className="relative z-10 min-h-dvh">
          {children}
        </main>
      </div>
    )
  }

  return (
    <div className="min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:text-black"
      >
        Skip to content
      </a>

      {/* The 3D sky runs behind the whole page, including behind this bar:
          the header is a gradient that fades to transparent at its bottom
          edge, so the sky shows through and melts into the nav — while the
          dark top and the backdrop blur keep the wordmark, tabs, status
          and icons readable. */}
      <header className="fixed inset-x-0 top-0 z-40 bg-gradient-to-b from-black/85 via-black/50 to-transparent backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-[1200px] items-center justify-between gap-4 px-6 md:px-12 lg:px-16">
          <Wordmark />

          <nav aria-label="Main" className="hidden items-center gap-0.5 rounded-full bg-white/10 p-1 lg:flex">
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
                'flex size-9 items-center justify-center rounded-lg transition-colors',
                pathname.startsWith('/settings')
                  ? 'bg-white/15 text-white'
                  : 'bg-white/10 text-white/70 hover:bg-white/15 hover:text-white',
              )}
            >
              <Settings className="size-4" strokeWidth={1.6} aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={() => setOpen((value) => !value)}
              aria-label={open ? 'Close navigation' : 'Open navigation'}
              aria-expanded={open}
              className="flex size-9 items-center justify-center rounded-lg bg-white/10 text-white/70 hover:bg-white/15 hover:text-white lg:hidden"
            >
              {open ? <X className="size-5" strokeWidth={1.6} /> : <Menu className="size-5" strokeWidth={1.6} />}
            </button>
          </div>
        </div>

        {open && (
          <nav aria-label="Mobile" className="border-t border-white/10 bg-[#0a0a0a] px-6 pb-4 pt-2 lg:hidden">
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
            <div className="mt-3 border-t border-white/10 pt-3">
              <SidebarStatus />
            </div>
          </nav>
        )}
      </header>

      <main id="main" className="stage relative z-10 min-h-dvh pt-16">
        <LiveSeam />
        {children}
      </main>
    </div>
  )
}

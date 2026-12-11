import type { Metadata } from 'next'
import { ControlBoard } from '@/components/helios/control-board'

export const metadata: Metadata = {
  title: 'HELIOS Control',
  description: 'One-screen control board: live data flow, system health and scenario simulation.',
  robots: { index: false, follow: false },
}

// Dynamic on purpose: the shell reads the pathname to hide the nav on this
// route, and a statically prerendered shell would hydrate with the wrong
// branch (the nav) and throw a hydration mismatch.
export const dynamic = 'force-dynamic'

/**
 * The control board lives only at this URL — it is not in the nav.
 * Open it on a phone or tablet and the whole system fits on one screen:
 * data flow, backend, services, all four nodes, a live power strip, the
 * latest event, and the scenario pad (Sunny / Storm / Outage / Peak).
 */
export default function ControlPage() {
  return <ControlBoard />
}

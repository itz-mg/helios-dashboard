import type { Metadata } from 'next'
import { ControlPhoneBoard } from '@/components/helios/control-phone-board'

export const metadata: Metadata = {
  title: 'HELIOS Control · Phone',
  description: 'Phone-optimised landscape control board: live data flow, system health and scenario simulation in one view.',
  robots: { index: false, follow: false },
}

// Dynamic on purpose: the shell reads the pathname to hide the nav on this
// route, and a statically prerendered shell would hydrate with the wrong
// branch (the nav) and throw a hydration mismatch.
export const dynamic = 'force-dynamic'

/**
 * The phone board lives only at this URL — it is not in the nav.
 * Hold the phone sideways: two rows, six columns, everything in one view
 * with no scrolling, and tall scenario buttons you can tap without looking.
 * In portrait it asks you to rotate (dismissible).
 */
export default function ControlPhonePage() {
  return <ControlPhoneBoard />
}

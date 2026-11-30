import type { Metadata } from 'next'
import { SettingsLive } from '@/components/helios/settings-live'

export const metadata: Metadata = { title: 'Settings' }

export default function SettingsPage() {
  return <SettingsLive />
}

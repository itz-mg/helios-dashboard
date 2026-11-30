import type { Metadata } from 'next'
import { AiChat } from '@/components/helios/ai-chat'

export const metadata: Metadata = { title: 'Ask HELIOS' }

export default function AiPage() {
  return <AiChat />
}

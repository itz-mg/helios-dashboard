import type { Metadata } from 'next'
import { HistoryView } from '@/components/helios/history-view'
import { PageContainer, PageHeader, TextLink } from '@/components/helios/page'

export const metadata: Metadata = { title: 'History' }

export default function HistoryPage() {
  return (
    <PageContainer className="flex flex-col gap-14">
      <PageHeader
        eyebrow="Explore"
        title="History"
        description="Look at one measurement at a time, over the window you choose."
        aside={<TextLink href="/settings">Connect a data source</TextLink>}
      />
      <HistoryView />
    </PageContainer>
  )
}

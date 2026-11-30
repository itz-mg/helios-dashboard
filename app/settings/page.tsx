import type { Metadata } from 'next'
import { PageContainer, PageHeader, SectionTitle } from '@/components/helios/page'

export const metadata: Metadata = { title: 'Settings' }

type Row = { label: string; description: string; status: string; ok?: boolean }

const sections: { title: string; hint: string; rows: Row[] }[] = [
  {
    title: 'Data sources',
    hint: 'Where HELIOS reads live and historical measurements from.',
    rows: [
      { label: 'MQTT broker', description: 'Live telemetry from the nodes.', status: 'Not configured' },
      { label: 'Time-series database', description: 'Stored measurements used by History.', status: 'Not configured' },
    ],
  },
  {
    title: 'Assistant',
    hint: 'The conversational model behind Ask HELIOS.',
    rows: [
      { label: 'Language model', description: 'Claude, served through the Vercel AI Gateway.', status: 'Available', ok: true },
      { label: 'System data access', description: 'Lets the assistant read measurements and history.', status: 'Not connected' },
    ],
  },
  {
    title: 'System',
    hint: 'The demonstrator this console is built for.',
    rows: [
      { label: 'Gateway', description: 'Raspberry Pi 5.', status: 'Not linked' },
      { label: 'Power bus', description: 'Solar, battery, load and grid on one DC bus.', status: '12 V DC', ok: true },
    ],
  },
]

export default function SettingsPage() {
  return (
    <PageContainer className="flex max-w-[860px] flex-col gap-16">
      <PageHeader
        eyebrow="Preferences"
        title="Settings"
        description="Connections for your system. Nothing here is switched on until it genuinely is."
      />

      {sections.map((section) => (
        <section key={section.title} className="flex flex-col gap-6">
          <SectionTitle title={section.title} hint={section.hint} />
          <dl className="border-t">
            {section.rows.map((row) => (
              <div key={row.label} className="flex items-start justify-between gap-6 border-b py-5">
                <div className="flex flex-col gap-0.5">
                  <dt className="text-[15px]">{row.label}</dt>
                  <dd className="text-[14px] text-muted-foreground">{row.description}</dd>
                </div>
                <dd className="flex shrink-0 items-center gap-2 pt-0.5 text-[14px] text-muted-foreground">
                  <span
                    className={`size-1.5 rounded-full ${row.ok ? 'bg-success' : 'bg-border-strong'}`}
                    aria-hidden="true"
                  />
                  {row.status}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </PageContainer>
  )
}

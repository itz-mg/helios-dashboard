import { EnergyFlow } from '@/components/helios/energy-flow'
import { ConnectionStatus, PageContainer, PageHeader, Reading, TextLink } from '@/components/helios/page'

export default function OverviewPage() {
  return (
    <PageContainer className="flex flex-col gap-14 md:gap-16">
      <PageHeader
        eyebrow="Field demonstrator · 12V DC microgrid"
        title="Energy overview"
        aside={<ConnectionStatus />}
      />

      <section aria-labelledby="readings-heading" className="flex flex-col gap-6">
        <h2 id="readings-heading" className="sr-only">
          Current measurements
        </h2>
        <div className="grid grid-cols-1 border-y sm:grid-cols-2">
          <div className="border-b py-10 sm:py-14 sm:pr-10 md:pr-14">
            <Reading label="Solar generation" unit="W" size="xl" />
          </div>
          <div className="border-b py-10 sm:border-l sm:py-14 sm:pl-10 md:pl-14">
            <Reading label="Battery charge" unit="%" size="xl" />
          </div>
          <div className="border-b py-10 sm:border-b-0 sm:py-14 sm:pr-10 md:pr-14">
            <Reading label="Consumption" unit="W" size="xl" />
          </div>
          <div className="py-10 sm:border-l sm:py-14 sm:pl-10 md:pl-14">
            <Reading label="Grid exchange" unit="W" size="xl" />
          </div>
        </div>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[14px] text-muted-foreground">
          Live values appear here once a telemetry source is connected. Nothing on this page is simulated.
          <TextLink href="/settings">Connect a source</TextLink>
        </p>
      </section>

      <section aria-labelledby="map-heading" className="flex flex-col gap-2">
        <h2 id="map-heading" className="font-serif text-[22px] leading-tight tracking-[-0.01em]">
          System map
        </h2>
        <EnergyFlow />
      </section>
    </PageContainer>
  )
}

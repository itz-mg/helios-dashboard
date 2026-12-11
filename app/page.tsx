import { BatteryCharge } from '@/components/helios/battery-charge'
import { EnergyFlow } from '@/components/helios/energy-flow'
import { EventLog } from '@/components/helios/event-log'
import { IslandBanner } from '@/components/helios/island-banner'
import { LiveNote, LiveBadge, ConnectionStatus } from '@/components/helios/live-status'
import { SolarPanelHero } from '@/components/helios/solar-panel-hero'
import { LiveReading } from '@/components/helios/live-reading'
import { ModeControls } from '@/components/helios/mode-controls'
import { PageContainer, PageHeader, SectionTitle, TextLink } from '@/components/helios/page'

export default function OverviewPage() {
  return (
    <PageContainer className="flex flex-col gap-14 md:gap-16">
      <PageHeader
        eyebrow="Field demonstrator · 12V DC microgrid"
        title="Energy overview"
        aside={<ConnectionStatus />}
      />

      <IslandBanner />

      <SolarPanelHero />

      <section aria-labelledby="readings-heading" className="flex flex-col gap-6">
        <h2 id="readings-heading" className="sr-only">
          Current measurements
        </h2>
        <div className="stagger deck grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div
            className="panel reading-card cell-hover rounded-2xl border p-6 md:p-8"
            style={{ '--card-accent': '#ffb800' } as React.CSSProperties}
          >
            <LiveReading node="solar" metric="power" kind="power" label="Solar generation" unit="W" size="xl" digits={0} />
          </div>
          <div
            className="panel reading-card cell-hover flex flex-col gap-6 rounded-2xl border p-6 md:p-8"
            style={{ '--card-accent': '#00d4aa' } as React.CSSProperties}
          >
            <LiveReading node="battery" metric="soc" kind="percent" label="Battery charge" unit="%" size="xl" />
            <BatteryCharge className="max-w-[19rem]" />
          </div>
          <div
            className="panel reading-card cell-hover rounded-2xl border p-6 md:p-8"
            style={{ '--card-accent': '#e2e8f0' } as React.CSSProperties}
          >
            <LiveReading node="load" metric="power" kind="power" label="Consumption" unit="W" size="xl" digits={0} />
          </div>
          <div
            className="panel reading-card cell-hover rounded-2xl border p-6 md:p-8"
            style={{ '--card-accent': '#ff3366' } as React.CSSProperties}
          >
            <LiveReading node="grid" metric="power" kind="signed-power" label="Grid exchange" unit="W" size="xl" digits={0} />
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <LiveNote />
          <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-muted-foreground">
            <LiveBadge />
            Telemetry arrives over MQTT, through the built-in simulator, or both — the simulator yields the moment a real
            gateway publishes on <span className="font-mono text-[12px]">helios/#</span>.
            <TextLink href="/settings">Manage connections</TextLink>
          </p>
        </div>
      </section>

      <section aria-labelledby="scenarios-heading" className="flex flex-col gap-5">
        <h2 id="scenarios-heading" className="font-display text-[22px] font-light leading-tight tracking-[-0.01em]">
          Demo scenarios
        </h2>
        <ModeControls />
        <p className="max-w-[70ch] text-[13px] text-subtle">
          Each button publishes a mode change to <span className="font-mono text-[12px]">helios/ai/cmd/mode</span> and an LED
          scene to <span className="font-mono text-[12px]">helios/led/scene</span>, then the optimiser re-plans the battery,
          the load banks and the grid tie.
        </p>
      </section>

      <section aria-labelledby="map-heading" className="flex flex-col gap-2">
        <h2 id="map-heading" className="font-display text-[22px] font-light leading-tight tracking-[-0.01em]">
          System map
        </h2>
        <EnergyFlow />
      </section>

      <section aria-labelledby="events-heading" className="flex flex-col gap-6">
        <SectionTitle
          title="Recent events"
          hint="Every mode change, command and connection event, newest first."
          action={<TextLink href="/ai">Ask the assistant</TextLink>}
        />
        <EventLog limit={6} />
        <h3 id="events-heading" className="sr-only">
          Recent events
        </h3>
      </section>
    </PageContainer>
  )
}

import { EnergyFlow } from '@/components/helios/energy-flow'
import { EventLog } from '@/components/helios/event-log'
import { IslandBanner } from '@/components/helios/island-banner'
import { CrisisBodySync } from '@/components/helios/crisis-shell'
import { WeatherChip, WeatherSky } from '@/components/helios/weather-sky'
import { LiveNote, LiveBadge, ConnectionStatus } from '@/components/helios/live-status'
import { OverviewCards } from '@/components/helios/overview-cards'
import { SolarPanelHero } from '@/components/helios/solar-panel-hero'
import { ModeControls } from '@/components/helios/mode-controls'
import { PageContainer, PageHeader, SectionTitle, TextLink } from '@/components/helios/page'

export default function OverviewPage() {
  return (
    <PageContainer className="flex flex-col gap-14 md:gap-16 [&_h2]:drop-shadow-[0_1px_12px_rgb(0_0_0/0.55)]">
      <CrisisBodySync />
      <WeatherSky />
      <div className="[&_.text-muted-foreground]:text-white/75 [&_.text-subtle]:text-white/60 [&_dd]:drop-shadow-[0_1px_10px_rgb(0_0_0/0.6)] [&_h1]:drop-shadow-[0_2px_18px_rgb(0_0_0/0.55)] [&_p]:drop-shadow-[0_1px_10px_rgb(0_0_0/0.6)]">
        <PageHeader
          eyebrow="Field demonstrator · 12V DC microgrid"
          title="Energy overview"
          aside={
            <div className="flex flex-col items-start gap-2 md:items-end">
              <WeatherChip />
              <ConnectionStatus />
            </div>
          }
        />
      </div>

      <IslandBanner />

      <SolarPanelHero />

      <section aria-labelledby="readings-heading" className="flex flex-col gap-6">
        <h2 id="readings-heading" className="sr-only">
          Current measurements
        </h2>
        <OverviewCards />
        <div className="flex flex-col gap-2 [&_.text-muted-foreground]:text-white/75 [&_.text-subtle]:text-white/60">
          <LiveNote />
          <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-muted-foreground drop-shadow-[0_1px_10px_rgb(0_0_0/0.6)]">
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
        <p className="max-w-[70ch] text-[13px] text-white/70 drop-shadow-[0_1px_10px_rgb(0_0_0/0.6)]">
          Each button publishes a mode change to <span className="font-mono text-[12px]">helios/ai/cmd/mode</span> and an LED
          scene to <span className="font-mono text-[12px]">helios/led/scene</span>, then the optimiser re-plans the battery,
          the load banks and the grid tie.
        </p>
      </section>

      <section aria-labelledby="map-heading" className="flex flex-col gap-5">
        <h2 id="map-heading" className="font-display text-[22px] font-light leading-tight tracking-[-0.01em]">
          System map
        </h2>
        <div className="panel rounded-2xl border p-6 md:p-8">
          <EnergyFlow />
        </div>
      </section>

      <section aria-labelledby="events-heading" className="flex flex-col gap-6">
        <SectionTitle
          title="Recent events"
          hint="Every mode change, command and connection event, newest first."
          action={<TextLink href="/ai">Ask the assistant</TextLink>}
        />
        <div className="panel rounded-2xl border p-6 md:p-8">
          <EventLog limit={6} />
        </div>
        <h3 id="events-heading" className="sr-only">
          Recent events
        </h3>
      </section>
    </PageContainer>
  )
}

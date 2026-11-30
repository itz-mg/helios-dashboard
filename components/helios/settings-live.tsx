'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { api } from '@/lib/helios/api'
import { formatAgo } from '@/lib/helios/format'
import { cn } from '@/lib/utils'
import { useLive } from './live-provider'
import { PageContainer, PageHeader, SectionTitle } from './page'

type Row = { label: string; description: string; status: string; ok?: boolean; warn?: boolean }

function Rows({ rows }: { rows: Row[] }) {
  return (
    <dl className="border-t">
      {rows.map((row) => (
        <div key={row.label} className="flex items-start justify-between gap-6 border-b py-5">
          <div className="flex flex-col gap-0.5">
            <dt className="text-[15px]">{row.label}</dt>
            <dd className="max-w-[52ch] text-[14px] text-muted-foreground">{row.description}</dd>
          </div>
          <dd className="flex shrink-0 items-center gap-2 pt-0.5 text-[14px] text-muted-foreground">
            <span
              className={cn('size-1.5 rounded-full', row.ok ? 'bg-success' : row.warn ? 'bg-warning' : 'bg-border-strong')}
              aria-hidden="true"
            />
            {row.status}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export function SettingsLive() {
  const { state, status, transport } = useLive()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const meta = state.meta
  const connections = meta.connected
  const offline = status === 'offline'

  const toggleSimulation = async () => {
    setBusy(true)
    setError(null)
    try {
      await api.simulation(!meta.simulationEnabled)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The mode could not be changed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <PageContainer className="flex max-w-[860px] flex-col gap-16">
      <PageHeader
        eyebrow="Preferences"
        title="Settings"
        description="Connections for your system. Every status below is read live from the running backend."
      />

      <section className="flex flex-col gap-6">
        <SectionTitle title="Mode" hint="Choose between the built-in simulator and the real gateway." />
        <div className="flex flex-col gap-3 rounded-lg border p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-col gap-0.5">
              <p className="text-[15px]">{meta.simulationEnabled ? 'Simulation mode' : 'Live hardware mode'}</p>
              <p className="max-w-[52ch] text-[14px] text-muted-foreground">
                {meta.simulationEnabled
                  ? 'The simulator publishes 2 Hz telemetry and pauses itself automatically the moment real MQTT telemetry arrives.'
                  : 'The simulator is stopped. The dashboard waits for telemetry on helios/# from the ESP32 gateway.'}
              </p>
            </div>
            <button
              type="button"
              onClick={toggleSimulation}
              disabled={busy || offline}
              className={cn(
                'flex items-center gap-2 rounded-md border border-border-strong px-4 py-2 text-[14px] transition-colors',
                'hover:border-terracotta hover:text-terracotta-ink',
                (busy || offline) && 'cursor-not-allowed opacity-50',
              )}
            >
              {busy && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
              {meta.simulationEnabled ? 'Switch to live hardware' : 'Switch to simulation'}
            </button>
          </div>
          {error && (
            <p role="alert" className="text-[13px] text-destructive">
              {error}
            </p>
          )}
        </div>
      </section>

      <section className="flex flex-col gap-6">
        <SectionTitle title="Data sources" hint="Where HELIOS reads live and historical measurements from." />
        <Rows
          rows={[
            {
              label: 'MQTT broker',
              description: 'Live telemetry from the nodes on mqtt://localhost:1883, topic helios/#.',
              status: offline ? 'Backend offline' : connections.mqtt ? 'Connected' : 'Waiting for broker',
              ok: connections.mqtt,
              warn: !connections.mqtt && !offline,
            },
            {
              label: 'Time-series database',
              description: 'InfluxDB 2.x, bucket "telemetry" — used by History, falling back to the in-memory buffer.',
              status: offline ? 'Backend offline' : connections.influx ? 'Connected' : 'In-memory fallback',
              ok: connections.influx,
              warn: !connections.influx && !offline,
            },
          ]}
        />
      </section>

      <section className="flex flex-col gap-6">
        <SectionTitle title="Assistant" hint="The conversational model behind Ask HELIOS." />
        <Rows
          rows={[
            {
              label: 'Language model',
              description: 'llama3.1:8b served by Ollama on localhost:11434.',
              status: offline ? 'Backend offline' : connections.ollama ? 'Available' : 'Offline responder',
              ok: Boolean(connections.ollama),
              warn: !connections.ollama && !offline,
            },
            {
              label: 'System data access',
              description: 'Every prompt is prefixed with the live snapshot, predictions and recent events.',
              status: offline ? 'Backend offline' : meta.lastUpdate ? 'Grounded' : 'No snapshot yet',
              ok: Boolean(meta.lastUpdate),
            },
          ]}
        />
      </section>

      <section className="flex flex-col gap-6">
        <SectionTitle title="System" hint="The demonstrator this console is built for." />
        <Rows
          rows={[
            {
              label: 'Gateway',
              description: 'Raspberry Pi 5 publishing MQTT telemetry.',
              status: offline ? 'Backend offline' : meta.source === 'hardware' ? 'Publishing' : 'Not linked',
              ok: meta.source === 'hardware',
            },
            {
              label: 'Dashboard transport',
              description: 'WebSocket to ws://localhost:3001, with automatic HTTP polling if it is blocked.',
              status: offline ? 'Disconnected' : transport === 'websocket' ? 'WebSocket live' : 'HTTP polling',
              ok: status === 'live',
              warn: status === 'polling',
            },
            {
              label: 'Last telemetry',
              description: 'Time since the newest packet reached the backend.',
              status: meta.lastUpdate ? formatAgo(meta.lastUpdate) : '—',
              ok: Boolean(meta.lastUpdate) && status !== 'offline',
            },
            { label: 'Power bus', description: 'Solar, battery, load and grid on one DC bus.', status: '12 V DC', ok: true },
          ]}
        />
      </section>
    </PageContainer>
  )
}

'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Cable,
  Check,
  CircleAlert,
  Database,
  Eye,
  EyeOff,
  Gauge,
  Loader2,
  PlugZap,
  RotateCcw,
  Save,
  Server,
  Sparkles,
} from 'lucide-react'
import { api } from '@/lib/helios/api'
import type { HeliosSettings, SettingsResponse } from '@/lib/helios/types'
import { formatNumber } from '@/lib/helios/format'
import { cn } from '@/lib/utils'
import { useLive } from './live-provider'
import { StatusDot } from './live-status'
import { PageContainer, PageHeader } from './page'

type Target = 'mqtt' | 'influx' | 'ollama'
type TestResult =
  | { status: 'running' }
  | { status: 'done'; level: 'ok' | 'warn' | 'error'; detail: string; ms?: number }

const inputClass =
  'h-9 w-full rounded-md border border-border-strong/70 bg-background/70 px-2.5 font-mono text-[12.5px] text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] transition-[border-color,box-shadow,background-color] placeholder:font-sans placeholder:text-[11.5px] placeholder:text-subtle/80 hover:border-border-strong focus:border-terracotta focus:bg-background focus:outline-none focus:ring-2 focus:ring-terracotta/15'

/* -------------------------------------------------------------------- fields */

function Field({
  label,
  hint,
  badge,
  children,
  className,
}: {
  label: string
  hint?: string
  badge?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <label className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-[13px] text-foreground">{label}</span>
        {badge && <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-subtle">{badge}</span>}
      </span>
      {children}
      {hint && <span className="text-[11.5px] leading-snug text-subtle">{hint}</span>}
    </label>
  )
}

function TextInput({
  value,
  onChange,
  placeholder,
  disabled,
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
}) {
  return (
    <input
      type="text"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      disabled={disabled}
      spellCheck={false}
      autoComplete="off"
      className={cn(inputClass, disabled && 'cursor-not-allowed opacity-55')}
    />
  )
}

function SecretInput({
  value,
  onChange,
  stored,
  placeholder = 'Not set',
}: {
  value: string
  onChange: (value: string) => void
  stored: boolean
  placeholder?: string
}) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="relative">
      <input
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={stored ? 'Stored — leave empty to keep' : placeholder}
        autoComplete="new-password"
        spellCheck={false}
        className={cn(inputClass, 'pr-9')}
      />
      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? 'Hide value' : 'Show value'}
        className="absolute right-1.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded text-subtle transition-colors hover:bg-foreground/[0.05] hover:text-foreground"
      >
        {visible ? <EyeOff className="size-3.5" strokeWidth={1.6} /> : <Eye className="size-3.5" strokeWidth={1.6} />}
      </button>
    </div>
  )
}

function NumberInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
}: {
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
  suffix?: string
}) {
  return (
    <div className="relative">
      <input
        type="number"
        value={Number.isFinite(value) ? value : ''}
        min={min}
        max={max}
        step={step}
        onChange={(event) => onChange(Number(event.target.value))}
        className={cn(inputClass, suffix && 'pr-12')}
      />
      {suffix && (
        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 font-mono text-[10.5px] text-subtle">
          {suffix}
        </span>
      )}
    </div>
  )
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (next: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border transition-colors duration-300',
        checked ? 'border-terracotta/60 bg-terracotta/15' : 'border-border-strong bg-secondary',
      )}
    >
      <span
        className={cn(
          'absolute size-4 rounded-full shadow-sm transition-[left,background-color] duration-300',
          checked ? 'left-[21px] bg-terracotta' : 'left-[3px] bg-subtle/60',
        )}
      />
      {checked && (
        <span className="pointer-events-none absolute left-[21px] size-4 rounded-full bg-terracotta/50 blur-[4px]" aria-hidden="true" />
      )}
    </button>
  )
}

function SwitchRow({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string
  hint: string
  checked: boolean
  onChange: (next: boolean) => void
  disabled?: boolean
}) {
  return (
    <div className="flex items-start justify-between gap-6 rounded-lg border border-border/70 bg-background/45 px-4 py-3.5 sm:col-span-2">
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="text-[13px]">{label}</p>
        <p className="max-w-[60ch] text-[11.5px] leading-snug text-subtle">{hint}</p>
      </div>
      <div className={cn(disabled && 'pointer-events-none opacity-50')}>
        <Switch checked={checked} onChange={onChange} label={label} />
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------- panels */

function StatusChip({ tone, children }: { tone: 'up' | 'down' | 'idle'; children: React.ReactNode }) {
  return (
    <span className="flex shrink-0 items-center gap-2 rounded-full border border-border/80 bg-background/70 px-2.5 py-1 text-[11px] text-muted-foreground">
      <StatusDot tone={tone} />
      {children}
    </span>
  )
}

function Panel({
  icon: Icon,
  title,
  hint,
  chip,
  children,
}: {
  icon: typeof Cable
  title: string
  hint: string
  chip?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="panel relative rounded-xl border bg-surface/75 p-5 md:p-7">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md border bg-background">
            <Icon className="size-4 text-terracotta" strokeWidth={1.5} aria-hidden="true" />
          </span>
          <div className="flex flex-col gap-0.5">
            <h2 className="font-display text-[20px] font-light leading-tight tracking-[-0.01em]">{title}</h2>
            <p className="max-w-[52ch] text-[12.5px] leading-snug text-muted-foreground">{hint}</p>
          </div>
        </div>
        {chip}
      </header>
      <div className="mt-6 grid gap-x-5 gap-y-5 sm:grid-cols-2">{children}</div>
    </section>
  )
}

function TestBar({ target, result, onTest }: { target: Target; result?: TestResult; onTest: () => void }) {
  const running = result?.status === 'running'
  return (
    <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-4">
      <button
        type="button"
        onClick={onTest}
        disabled={running}
        className="group inline-flex items-center gap-2 rounded-md border border-border-strong px-3 py-1.5 text-[12.5px] transition-colors hover:border-terracotta hover:text-terracotta-ink disabled:cursor-wait disabled:opacity-60"
      >
        {running ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <PlugZap className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
        )}
        {running ? 'Testing…' : `Test ${target === 'mqtt' ? 'broker' : target === 'influx' ? 'database' : 'model'}`}
      </button>

      {result && result.status === 'done' && (
        <p
          role="status"
          className={cn(
            'fade-in flex min-w-0 items-start gap-2 text-[12px] leading-snug',
            result.level === 'ok' && 'text-success',
            result.level === 'warn' && 'text-warning',
            result.level === 'error' && 'text-destructive',
          )}
        >
          {result.level === 'ok' ? (
            <Check className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
          ) : (
            <CircleAlert className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.6} aria-hidden="true" />
          )}
          <span>
            {result.detail}
            {typeof result.ms === 'number' && <span className="text-subtle"> · {result.ms} ms</span>}
          </span>
        </p>
      )}

      {!result && <p className="text-[11.5px] text-subtle">Tests the values in the form, even before you save.</p>}
    </div>
  )
}

/* -------------------------------------------------------------------- vitals */

function Signal({ active }: { active: boolean }) {
  return (
    <span className="flex h-3 items-end gap-[2px] text-terracotta" aria-hidden="true">
      {[40, 72, 52, 100].map((height, index) => (
        <span
          key={height}
          className={cn('w-[2px] rounded-sm bg-current', active ? 'signal-bar' : 'opacity-20')}
          style={{ height: `${height}%`, animationDelay: `${index * 160}ms` }}
        />
      ))}
    </span>
  )
}

function Vitals({ data, online, transport, status }: {
  data: SettingsResponse
  online: { mqtt: boolean; influx: boolean; ollama: boolean | null }
  transport: 'websocket' | 'polling' | null
  status: string
}) {
  const items = [
    {
      label: 'MQTT broker',
      value: !data.settings.mqtt.enabled ? 'Disabled' : online.mqtt ? 'Connected' : 'Waiting',
      detail: data.settings.mqtt.url,
      tone: online.mqtt ? ('up' as const) : data.settings.mqtt.enabled ? ('idle' as const) : ('idle' as const),
      active: online.mqtt,
    },
    {
      label: 'InfluxDB',
      value: !data.settings.influx.enabled ? 'Disabled' : online.influx ? 'Archiving' : 'Memory fallback',
      detail: `${data.settings.influx.url} · ${data.settings.influx.bucket}`,
      tone: online.influx ? ('up' as const) : data.settings.influx.enabled ? ('idle' as const) : ('idle' as const),
      active: online.influx,
    },
    {
      label: 'Ollama',
      value: online.ollama === null ? 'Not probed' : online.ollama ? 'Model online' : 'Offline responder',
      detail: data.settings.ollama.model,
      tone: online.ollama ? ('up' as const) : online.ollama === false ? ('idle' as const) : ('idle' as const),
      active: Boolean(online.ollama),
    },
    {
      label: 'Dashboard',
      value: status === 'offline' ? 'Offline' : status === 'live' ? 'WebSocket live' : 'HTTP polling',
      detail: `Backend up ${Math.round(data.runtime.uptimeS / 60)} min · ${data.runtime.nodeCount} nodes`,
      tone: status === 'offline' ? ('down' as const) : ('up' as const),
      active: status === 'live' && transport === 'websocket',
    },
  ]

  return (
    <div className="panel relative overflow-hidden rounded-xl border bg-surface/80">
      <div className="grid grid-cols-2 gap-px bg-border/70 md:grid-cols-4">
        {items.map((item) => (
          <div key={item.label} className="flex flex-col gap-1.5 bg-surface/95 px-4 py-4">
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-subtle">{item.label}</p>
              <Signal active={item.active} />
            </div>
            <p className="flex items-center gap-2 text-[13px] text-foreground">
              <StatusDot tone={item.tone} pulse={item.active} />
              {item.value}
            </p>
            <p className="truncate font-mono text-[10px] text-subtle" title={item.detail}>
              {item.detail}
            </p>
          </div>
        ))}
      </div>
      <span className="seam absolute inset-x-0 bottom-0 h-px" aria-hidden="true" />
    </div>
  )
}

/* --------------------------------------------------------------------- diffs */

function diffPaths(a: HeliosSettings, b: HeliosSettings): string[] {
  const paths: string[] = []
  for (const group of Object.keys(a) as (keyof HeliosSettings)[]) {
    for (const key of Object.keys(a[group])) {
      const left = (a[group] as Record<string, unknown>)[key]
      const right = (b[group] as Record<string, unknown>)[key]
      if (JSON.stringify(left) !== JSON.stringify(right)) paths.push(`${group}.${key}`)
    }
  }
  return paths
}

/* ---------------------------------------------------------------------- page */

export function SettingsLive() {
  const { state, status, transport } = useLive()
  const meta = state.meta
  const [data, setData] = useState<SettingsResponse | null>(null)
  const [draft, setDraft] = useState<HeliosSettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [tests, setTests] = useState<Partial<Record<Target, TestResult>>>({})

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const payload = await api.settings()
      setData(payload)
      setDraft(payload.settings)
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : 'The configuration could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const changed = useMemo(() => (data && draft ? diffPaths(data.settings, draft) : []), [data, draft])
  const dirty = changed.length > 0

  const patch = useCallback(<K extends keyof HeliosSettings>(section: K, values: Partial<HeliosSettings[K]>) => {
    setDraft((current) => (current ? { ...current, [section]: { ...current[section], ...values } } : current))
  }, [])

  const save = async () => {
    if (!draft) return
    setSaving(true)
    setSaveError(null)
    try {
      const payload = await api.saveSettings(draft)
      setData(payload)
      setDraft(payload.settings)
      setNotice(payload.message ?? 'Saved and applied.')
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : 'The configuration could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  const discard = () => {
    if (!data) return
    setDraft(data.settings)
    setSaveError(null)
    setNotice(null)
    setTests({})
  }

  const reset = async () => {
    if (!window.confirm('Reset every setting to the values this backend booted with, and delete the saved overrides?')) {
      return
    }
    setSaving(true)
    setSaveError(null)
    try {
      const payload = await api.resetSettings()
      setData(payload)
      setDraft(payload.settings)
      setNotice('Reset to the .env defaults.')
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : 'The settings could not be reset.')
    } finally {
      setSaving(false)
    }
  }

  const runTest = async (target: Target) => {
    if (!draft) return
    setTests((current) => ({ ...current, [target]: { status: 'running' } }))
    try {
      const response = await api.testSetting(target, draft)
      setTests((current) => ({
        ...current,
        [target]: {
          status: 'done',
          level: response.result.level ?? (response.result.ok ? 'ok' : 'error'),
          detail: response.result.detail,
          ms: response.result.ms,
        },
      }))
    } catch (cause) {
      setTests((current) => ({
        ...current,
        [target]: {
          status: 'done',
          level: 'error',
          detail: cause instanceof Error ? cause.message : 'The test could not run.',
        },
      }))
    }
  }

  const toggleSimulator = async () => {
    setSaving(true)
    setSaveError(null)
    try {
      await api.simulation(!meta.simulationEnabled)
      setNotice(meta.simulationEnabled ? 'Switched to live hardware mode.' : 'Simulator running.')
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : 'The simulator could not be switched.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <PageContainer className="flex max-w-[980px] flex-col gap-10">
        <PageHeader eyebrow="Configuration" title="Settings" description="Loading the live configuration…" />
        <div className="panel h-28 animate-pulse rounded-xl border bg-surface/60" aria-hidden="true" />
        <div className="panel h-64 animate-pulse rounded-xl border bg-surface/40" aria-hidden="true" />
      </PageContainer>
    )
  }

  if (loadError || !data || !draft) {
    return (
      <PageContainer className="flex max-w-[980px] flex-col gap-10">
        <PageHeader
          eyebrow="Configuration"
          title="Settings"
          description="Connections, services and API for this HELIOS node. Every value is read from and written to the running backend."
        />
        <div className="flex flex-col gap-4 rounded-xl border border-destructive/30 bg-destructive/[0.03] p-6">
          <p className="flex items-center gap-2 text-[14px] text-destructive">
            <CircleAlert className="size-4" strokeWidth={1.6} aria-hidden="true" />
            {loadError ?? 'The backend did not return a configuration.'}
          </p>
          <p className="max-w-[62ch] text-[13px] text-muted-foreground">
            Start it with <span className="font-mono text-[12px]">npm run server</span> on port 3001, then load this page
            again.
          </p>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex w-fit items-center gap-2 rounded-md border border-border-strong px-3 py-1.5 text-[12.5px] hover:border-terracotta hover:text-terracotta-ink"
          >
            <RotateCcw className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
            Try again
          </button>
        </div>
      </PageContainer>
    )
  }

  const checks = data.checks
  const restartPending = data.runtime.restartRequired.length > 0 || changed.some((path) => path === 'api.host' || path === 'api.port')

  const mqttTone = meta.connected.mqtt ? 'up' : draft.mqtt.enabled ? 'idle' : 'idle'
  const influxTone = meta.connected.influx ? 'up' : 'idle'
  const ollamaTone = meta.connected.ollama ? 'up' : 'idle'

  return (
    <PageContainer className="flex max-w-[980px] flex-col gap-10 pb-40">
      <PageHeader
        eyebrow="Configuration"
        title="Settings"
        description="Edit the broker, database, model and API the backend uses. Changes are validated, saved to disk and applied to the running services."
        aside={
          <StatusChip tone={status === 'offline' ? 'down' : 'up'}>
            {status === 'offline' ? 'Backend offline' : 'Backend connected'}
          </StatusChip>
        }
      />

      <Vitals data={data} online={meta.connected} transport={transport} status={status} />

      {(notice || saveError || restartPending) && (
        <div className="fade-in flex flex-col gap-2">
          {saveError && (
            <p role="alert" className="flex items-start gap-2 text-[12.5px] text-destructive">
              <CircleAlert className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.6} aria-hidden="true" />
              {saveError}
            </p>
          )}
          {notice && (
            <p role="status" className="flex items-start gap-2 text-[12.5px] text-success">
              <Check className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
              {notice}
            </p>
          )}
          {restartPending && (
            <p className="flex items-start gap-2 text-[12.5px] text-warning">
              <CircleAlert className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.6} aria-hidden="true" />
              Listen host/port changes are saved, but only take effect after the backend restarts.
            </p>
          )}
        </div>
      )}

      {/* ------------------------------------------------------------ runtime */}
      <Panel icon={Gauge} title="Runtime" hint="How the simulator behaves when no real gateway is publishing.">
        <SwitchRow
          label="Simulator running now"
          hint={
            meta.simulationEnabled
              ? `Publishing synthetic telemetry at ${formatNumber(draft.simulation.simulatorHz, 1)} Hz. It pauses itself the moment real MQTT telemetry arrives.`
              : 'Stopped. The dashboard is waiting for telemetry on helios/# from the ESP32 gateway.'
          }
          checked={meta.simulationEnabled}
          onChange={() => void toggleSimulator()}
          disabled={saving || status === 'offline'}
        />
        <SwitchRow
          label="Start in simulation"
          hint="The boot default from .env. Used the next time the backend starts."
          checked={draft.simulation.startInSimulation}
          onChange={(value) => patch('simulation', { startInSimulation: value })}
        />
        <Field label="Simulator frequency" hint="Samples per second across all four nodes." badge="Hz" >
          <NumberInput
            value={draft.simulation.simulatorHz}
            onChange={(value) => patch('simulation', { simulatorHz: value })}
            min={0.2}
            max={10}
            step={0.5}
            suffix="Hz"
          />
        </Field>
        <Field label="Hardware grace period" hint="How long the simulator stays paused after the last real packet." badge="sec">
          <NumberInput
            value={draft.simulation.hardwareGraceMs / 1000}
            onChange={(value) => patch('simulation', { hardwareGraceMs: Math.round(value * 1000) })}
            min={0}
            max={600}
            step={5}
            suffix="s"
          />
        </Field>
      </Panel>

      {/* ---------------------------------------------------------------- mqtt */}
      <Panel
        icon={Cable}
        title="MQTT broker"
        hint="Live telemetry and every downstream command travel through this broker."
        chip={
          <StatusChip tone={mqttTone}>
            {!draft.mqtt.enabled ? 'Disabled' : meta.connected.mqtt ? 'Connected' : 'Waiting'}
          </StatusChip>
        }
      >
        <SwitchRow
          label="Use MQTT"
          hint="When off, only the simulator feeds the dashboard and no commands leave the machine."
          checked={draft.mqtt.enabled}
          onChange={(value) => patch('mqtt', { enabled: value })}
        />
        <Field label="Broker URL" hint="Mosquitto's default is mqtt://localhost:1883." badge="mqtt://">
          <TextInput value={draft.mqtt.url} onChange={(value) => patch('mqtt', { url: value })} placeholder="mqtt://localhost:1883" />
        </Field>
        <Field label="Reconnect delay" hint="Wait between reconnection attempts." badge="sec">
          <NumberInput
            value={draft.mqtt.reconnectMs / 1000}
            onChange={(value) => patch('mqtt', { reconnectMs: Math.round(value * 1000) })}
            min={1}
            max={300}
            step={1}
            suffix="s"
          />
        </Field>
        <Field label="Username" hint="Leave empty for an anonymous broker.">
          <TextInput value={draft.mqtt.username} onChange={(value) => patch('mqtt', { username: value })} placeholder="optional" />
        </Field>
        <Field label="Password" hint="Empty keeps the stored password.">
          <SecretInput
            value={draft.mqtt.password}
            onChange={(value) => patch('mqtt', { password: value })}
            stored={data.secrets.mqttPassword}
          />
        </Field>
        <div className="sm:col-span-2">
          <TestBar target="mqtt" result={tests.mqtt} onTest={() => void runTest('mqtt')} />
          <p className="mt-2 font-mono text-[10.5px] text-subtle">
            {checks.mqtt.detail} · subscribe {data.runtime.mqttTopic}
          </p>
        </div>
      </Panel>

      {/* -------------------------------------------------------------- influx */}
      <Panel
        icon={Database}
        title="InfluxDB"
        hint="Historical measurements for the History page; falls back to the in-memory buffer."
        chip={
          <StatusChip tone={influxTone}>
            {!draft.influx.enabled ? 'Disabled' : meta.connected.influx ? 'Archiving' : 'Memory fallback'}
          </StatusChip>
        }
      >
        <SwitchRow
          label="Archive to InfluxDB"
          hint="Writes each 2 Hz sample to the bucket below, and reads history back from it."
          checked={draft.influx.enabled}
          onChange={(value) => patch('influx', { enabled: value })}
        />
        <Field label="Server URL" hint="InfluxDB 2.x HTTP endpoint." badge="http://">
          <TextInput value={draft.influx.url} onChange={(value) => patch('influx', { url: value })} placeholder="http://localhost:8086" />
        </Field>
        <Field label="Bucket" hint="Measurement container for node data.">
          <TextInput value={draft.influx.bucket} onChange={(value) => patch('influx', { bucket: value })} placeholder="telemetry" />
        </Field>
        <Field label="Organisation" hint="The org that owns the bucket.">
          <TextInput value={draft.influx.org} onChange={(value) => patch('influx', { org: value })} placeholder="helios" />
        </Field>
        <Field label="API token" hint="Empty keeps the stored token.">
          <SecretInput
            value={draft.influx.token}
            onChange={(value) => patch('influx', { token: value })}
            stored={data.secrets.influxToken}
          />
        </Field>
        <div className="sm:col-span-2">
          <TestBar target="influx" result={tests.influx} onTest={() => void runTest('influx')} />
          <p className="mt-2 font-mono text-[10.5px] text-subtle">{checks.influx.detail}</p>
        </div>
      </Panel>

      {/* -------------------------------------------------------------- ollama */}
      <Panel
        icon={Sparkles}
        title="Ollama assistant"
        hint="Local language model behind Ask HELIOS. Without it, a data-grounded responder answers instead."
        chip={
          <StatusChip tone={ollamaTone}>
            {meta.connected.ollama === null ? 'Not probed' : meta.connected.ollama ? 'Model online' : 'Offline responder'}
          </StatusChip>
        }
      >
        <Field label="Server URL" hint="Ollama listens on 11434 by default." badge="http://">
          <TextInput value={draft.ollama.url} onChange={(value) => patch('ollama', { url: value })} placeholder="http://localhost:11434" />
        </Field>
        <Field label="Model" hint="Any model you have pulled, e.g. llama3.1:8b.">
          <TextInput value={draft.ollama.model} onChange={(value) => patch('ollama', { model: value })} placeholder="llama3.1:8b" />
        </Field>
        <Field label="Answer timeout" hint="How long to wait for a generation before falling back." badge="sec">
          <NumberInput
            value={draft.ollama.timeoutMs / 1000}
            onChange={(value) => patch('ollama', { timeoutMs: Math.round(value * 1000) })}
            min={2}
            max={300}
            step={5}
            suffix="s"
          />
        </Field>
        <div className="sm:col-span-2">
          <TestBar target="ollama" result={tests.ollama} onTest={() => void runTest('ollama')} />
          <p className="mt-2 font-mono text-[10.5px] text-subtle">{checks.ollama.detail}</p>
        </div>
      </Panel>

      {/* ----------------------------------------------------------------- api */}
      <Panel
        icon={Server}
        title="API & network"
        hint="Where the backend listens, and which dashboards may call it directly."
        chip={restartPending ? <StatusChip tone="idle">Restart required</StatusChip> : undefined}
      >
        <Field label="Listen host" hint="0.0.0.0 accepts LAN and preview traffic." badge="restart">
          <TextInput value={draft.api.host} onChange={(value) => patch('api', { host: value })} placeholder="0.0.0.0" />
        </Field>
        <Field label="Listen port" hint="The dashboard proxy expects 3001." badge="restart">
          <NumberInput
            value={draft.api.port}
            onChange={(value) => patch('api', { port: value })}
            min={1}
            max={65535}
            step={1}
          />
        </Field>
        <Field
          label="Allowed CORS origins"
          hint="Comma-separated. Localhost is always accepted; add preview and custom domains here."
          className="sm:col-span-2"
        >
          <OriginsInput value={draft.api.corsOrigins} onChange={(value) => patch('api', { corsOrigins: value })} />
        </Field>
        <div className="sm:col-span-2 rounded-lg border border-border/70 bg-background/45 px-4 py-3.5">
          <dl className="grid gap-x-6 gap-y-1.5 text-[11.5px] sm:grid-cols-2">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-subtle">Saved overrides</dt>
              <dd className="font-mono text-[11px]">{data.runtime.configFile}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-subtle">.env present</dt>
              <dd className="font-mono text-[11px]">{data.runtime.envFile ? 'yes' : 'no'}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-subtle">REST base</dt>
              <dd className="font-mono text-[11px]">/api → :{data.settings.api.port}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-subtle">Telemetry topic</dt>
              <dd className="font-mono text-[11px]">{data.runtime.mqttTopic}</dd>
            </div>
          </dl>
        </div>
      </Panel>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t pt-6">
        <div className="flex flex-col gap-1">
          <p className="text-[12.5px] text-muted-foreground">
            Secrets are stored in <span className="font-mono text-[11.5px]">{data.runtime.configFile}</span> on the backend.
          </p>
          <p className="text-[11.5px] text-subtle">Passwords and tokens are never sent back to the browser.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-2 rounded-md border border-border-strong px-3 py-1.5 text-[12.5px] transition-colors hover:border-terracotta hover:text-terracotta-ink"
          >
            <RotateCcw className="size-3.5" strokeWidth={1.6} aria-hidden="true" />
            Reload
          </button>
          <button
            type="button"
            onClick={() => void reset()}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-md border border-border-strong px-3 py-1.5 text-[12.5px] transition-colors hover:border-destructive hover:text-destructive disabled:opacity-60"
          >
            Reset to .env
          </button>
        </div>
      </div>

      {dirty && (
        <div className="fixed inset-x-0 bottom-0 z-30 px-4 pb-4">
          <div className="panel mx-auto flex max-w-[860px] flex-wrap items-center justify-between gap-3 rounded-xl border bg-surface/95 px-4 py-3 shadow-[0_24px_70px_-28px_rgba(41,40,36,0.45)] backdrop-blur">
            <div className="flex items-center gap-2.5">
              <span className="relative flex size-2 items-center justify-center">
                <span className="size-2 rounded-full bg-terracotta" />
                <span className="ring-live text-terracotta" style={{ color: 'var(--accent)' }} />
              </span>
              <p className="text-[13px]">Unsaved configuration</p>
              <p className="hidden text-[12px] text-subtle sm:block">
                {changed.length} field{changed.length === 1 ? '' : 's'} changed
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={discard}
                disabled={saving}
                className="rounded-md px-3 py-1.5 text-[12.5px] text-muted-foreground transition-colors hover:text-foreground disabled:opacity-60"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={() => void save()}
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-md bg-foreground px-4 py-2 text-[12.5px] text-background transition-colors hover:bg-foreground/90 disabled:opacity-70"
              >
                {saving ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="size-3.5" strokeWidth={1.7} aria-hidden="true" />
                )}
                {saving ? 'Applying…' : 'Apply changes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </PageContainer>
  )
}

/* ------------------------------------------------------------- origins input */

function OriginsInput({ value, onChange }: { value: string[]; onChange: (next: string[]) => void }) {
  const joined = value.join(', ')
  const [text, setText] = useState(joined)

  useEffect(() => {
    setText(joined)
  }, [joined])

  return (
    <input
      type="text"
      value={text}
      onChange={(event) => {
        const next = event.target.value
        setText(next)
        onChange(
          next
            .split(',')
            .map((origin) => origin.trim())
            .filter(Boolean),
        )
      }}
      placeholder="https://helios.example.com"
      spellCheck={false}
      autoComplete="off"
      className={inputClass}
    />
  )
}

'use client'

import { memo, useEffect, useRef, useState, type ComponentProps } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { ArrowUp, Loader2, Plus } from 'lucide-react'
import { api } from '@/lib/helios/api'
import { formatAgo, formatMode, formatNumber, formatPower } from '@/lib/helios/format'
import { cn } from '@/lib/utils'
import { useLive } from './live-provider'
import { StatusDot } from './live-status'

const markdownComponents = {
  p: (props: ComponentProps<'p'>) => <p className="mb-4 last:mb-0" {...props} />,
  ul: (props: ComponentProps<'ul'>) => <ul className="mb-4 list-disc space-y-1.5 pl-5 marker:text-subtle" {...props} />,
  ol: (props: ComponentProps<'ol'>) => <ol className="mb-4 list-decimal space-y-1.5 pl-5 marker:text-subtle" {...props} />,
  h1: (props: ComponentProps<'h1'>) => <h3 className="mb-3 mt-6 font-serif text-[22px] leading-tight" {...props} />,
  h2: (props: ComponentProps<'h2'>) => <h3 className="mb-3 mt-6 font-serif text-[20px] leading-tight" {...props} />,
  h3: (props: ComponentProps<'h3'>) => <h3 className="mb-2 mt-5 font-medium" {...props} />,
  strong: (props: ComponentProps<'strong'>) => <strong className="font-medium" {...props} />,
  a: (props: ComponentProps<'a'>) => <a className="text-terracotta-ink underline underline-offset-4" {...props} />,
  code: (props: ComponentProps<'code'>) => (
    <code className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[13px]" {...props} />
  ),
  pre: (props: ComponentProps<'pre'>) => (
    <pre className="mb-4 overflow-x-auto rounded-lg border bg-surface p-4 font-mono text-[13px] leading-relaxed text-[#111111] [&_code]:bg-transparent [&_code]:p-0" {...props} />
  ),
  table: (props: ComponentProps<'table'>) => (
    <div className="mb-4 overflow-x-auto">
      <table className="w-full border-collapse text-[14px]" {...props} />
    </div>
  ),
  th: (props: ComponentProps<'th'>) => <th className="border-b px-3 py-2 text-left font-medium text-muted-foreground" {...props} />,
  td: (props: ComponentProps<'td'>) => <td className="tabular border-b px-3 py-2" {...props} />,
  blockquote: (props: ComponentProps<'blockquote'>) => (
    <blockquote className="mb-4 border-l-2 border-border-strong pl-4 text-muted-foreground" {...props} />
  ),
}

type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  text: string
  sources?: string[]
  fallback?: boolean
  provider?: string
}

const QUICK_ACTIONS = [
  {
    label: 'Battery Health',
    prompt: 'How is the battery health right now? Quote the exact state of charge, voltage, current and health score.',
  },
  {
    label: 'Savings',
    prompt: 'How much are we saving right now and why? Include the live tariff and grid exchange.',
  },
  {
    label: 'Tomorrow',
    prompt: 'What does the forecast look like for tomorrow, and what does the optimiser plan to do about it?',
  },
  {
    label: 'Last Decision',
    prompt: 'What was the last decision the AI made, and what was the reasoning behind it?',
  },
  {
    label: 'Forecast',
    prompt: 'Show me the six-hour solar, load and tariff forecast with the numbers.',
  },
] as const

const MessageList = memo(function MessageList({ messages, busy }: { messages: ChatMessage[]; busy: boolean }) {
  return (
    <div className="flex flex-col gap-10 py-8" role="log" aria-live="polite" aria-label="Conversation">
      {messages.map((message) =>
        message.role === 'user' ? (
          <div key={message.id} className="fade-in flex justify-end">
            <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-secondary px-4 py-3 text-[15px] leading-relaxed">
              {message.text}
            </p>
          </div>
        ) : (
          <div key={message.id} className="fade-in flex flex-col gap-3 text-[16px] leading-[1.7]">
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
              {message.text}
            </ReactMarkdown>
            <div className="flex flex-wrap items-center gap-2">
              {!message.text.includes('Sources:') &&
                message.sources?.map((source) => (
                  <span
                    key={source}
                    className="rounded-full border border-border-strong px-2 py-0.5 font-mono text-[10px] tracking-[0.08em] text-subtle"
                  >
                    {source}
                  </span>
                ))}
              {message.fallback && (
                <span className="rounded-full border border-warning/40 px-2 py-0.5 font-mono text-[10px] tracking-[0.08em] text-warning">
                  GROUNDED OFFLINE RESPONDER
                </span>
              )}
              {message.provider === 'ollama' && (
                <span className="rounded-full border border-border-strong px-2 py-0.5 font-mono text-[10px] tracking-[0.08em] text-subtle">
                  LLAMA 3.1 · LOCAL
                </span>
              )}
            </div>
          </div>
        ),
      )}
      {busy && <p className="font-serif text-[16px] italic text-subtle motion-safe:animate-pulse">Thinking…</p>}
    </div>
  )
})

function ContextRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b py-2 text-[13px]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular font-mono text-[12px] text-foreground">{value}</dd>
    </div>
  )
}

function LiveContext() {
  const { state, status } = useLive()
  const { solar, battery, load, grid, ai, meta } = state

  return (
    <aside
      aria-label="Live system context"
      className="hidden w-[268px] shrink-0 flex-col gap-4 overflow-y-auto border-l bg-secondary/40 px-5 py-6 xl:flex"
    >
      <div className="flex items-center justify-between">
        <h2 className="font-mono text-[10px] tracking-[0.14em] text-subtle">LIVE CONTEXT</h2>
        <StatusDot tone={status === 'offline' ? 'down' : status === 'connecting' ? 'idle' : 'up'} />
      </div>

      <p className="text-[13px] leading-relaxed text-muted-foreground">
        {status === 'offline'
          ? 'The backend is offline, so no readings are available.'
          : meta.source === 'hardware'
            ? 'Readings below come from the ESP32 gateway over MQTT.'
            : 'Readings below come from the built-in simulation engine.'}
      </p>

      <dl className="border-t">
        <ContextRow label="Mode" value={formatMode(ai?.mode ?? meta.mode)} />
        <ContextRow label="Solar" value={formatPower(solar?.power)} />
        <ContextRow label="Irradiance" value={`${formatNumber(solar?.irradiance, 0)} W/m²`} />
        <ContextRow label="Battery" value={`${formatNumber(battery?.soc, 0)} % SOC`} />
        <ContextRow label="Battery power" value={formatPower(battery?.power)} />
        <ContextRow label="Load" value={formatPower(load?.power)} />
        <ContextRow
          label="Grid"
          value={grid?.connected === false ? 'lost' : `${formatPower(grid?.power)} ${grid?.status ?? ''}`.trim()}
        />
        <ContextRow label="Tariff" value={`€${formatNumber(grid?.tariff, 2)}/kWh`} />
        <ContextRow label="Health" value={`${formatNumber(ai?.health_score, 0)}/100`} />
        <ContextRow label="Savings" value={`${formatNumber(ai?.savings_pct, 1)} %`} />
        <ContextRow label="Next action" value={ai?.next_action ?? '—'} />
      </dl>

      <p className="text-[11px] text-subtle">Updated {meta.lastUpdate ? formatAgo(meta.lastUpdate) : '—'}</p>
    </aside>
  )
}

export function AiChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const { status, state } = useLive()
  const started = messages.length > 0

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, busy])

  const submit = async (text: string) => {
    const question = text.trim()
    if (!question || busy) return

    setInput('')
    setError(null)
    const history = messages.map((message) => ({ role: message.role, content: message.text }))
    setMessages((previous) => [...previous, { id: `u-${Date.now()}`, role: 'user', text: question }])
    setBusy(true)

    try {
      const response = await api.query(question, history)
      setMessages((previous) => [
        ...previous,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: response.answer,
          sources: response.sources,
          fallback: response.fallback,
          provider: response.provider,
        },
      ])
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The assistant could not answer that question.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] lg:h-dvh">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-14 shrink-0 items-center justify-between px-6 md:px-12">
          <p className="font-mono text-[10px] tracking-[0.14em] text-subtle">
            {status === 'offline' ? 'BACKEND OFFLINE' : state.meta.source === 'hardware' ? 'GROUNDED IN LIVE HARDWARE' : 'GROUNDED IN SIMULATED TELEMETRY'}
          </p>
          {started && (
            <button
              type="button"
              onClick={() => {
                setMessages([])
                setError(null)
              }}
              className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[14px] text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground"
            >
              <Plus className="size-4" strokeWidth={1.6} aria-hidden="true" />
              New conversation
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-6 md:px-12">
          <div className="mx-auto flex min-h-full w-full max-w-[800px] flex-col">
            {!started ? (
              <div className="my-auto flex flex-col items-center justify-center gap-8 py-10">
                <h1 className="sr-only">Ask HELIOS</h1>
                <div className="relative flex items-center justify-center">
                  <span
                    className="halo size-56 md:size-72"
                    style={{ borderRadius: '999px', opacity: 0.5 }}
                    aria-hidden="true"
                  />
                  <video
                    src="/helios-logo.webm"
                    autoPlay
                    loop
                    muted
                    playsInline
                    preload="auto"
                    aria-hidden="true"
                    className="relative size-48 object-contain md:size-64"
                  />
                </div>
                <div className="flex max-w-[560px] flex-col items-center gap-3 text-center">
                  <p className="font-serif text-[22px] leading-tight tracking-[-0.01em]">Ask about your energy system</p>
                  <p className="text-[14px] leading-relaxed text-muted-foreground">
                    HELIOS AI reads the live snapshot before every answer, so questions about the battery, savings, forecasts
                    and the last optimiser decision come back with exact numbers.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {QUICK_ACTIONS.map((action) => (
                    <button
                      key={action.label}
                      type="button"
                      disabled={busy}
                      onClick={() => submit(action.prompt)}
                      className="rounded-full border border-border-strong px-3.5 py-1.5 text-[13px] text-muted-foreground transition-[color,border-color,transform,box-shadow] duration-300 hover:-translate-y-0.5 hover:border-terracotta hover:text-foreground hover:shadow-[0_6px_18px_-14px_var(--accent)] disabled:opacity-50"
                    >
                      {action.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div ref={endRef}>
                <MessageList messages={messages} busy={busy} />
              </div>
            )}
          </div>
        </div>

        <div className="shrink-0 px-6 pb-5 pt-2 md:px-12">
          <form
            onSubmit={(event) => {
              event.preventDefault()
              submit(input)
            }}
            className="mx-auto flex w-full max-w-[800px] flex-col gap-3"
          >
            {started && (
              <div className="flex flex-wrap gap-1.5">
                {QUICK_ACTIONS.map((action) => (
                  <button
                    key={action.label}
                    type="button"
                    disabled={busy}
                    onClick={() => submit(action.prompt)}
                    className="rounded-full border border-border px-2.5 py-1 text-[12px] text-muted-foreground transition-colors hover:border-terracotta hover:text-foreground disabled:opacity-50"
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            )}

            <div
              className={cn(
                'flex items-end gap-3 rounded-2xl border border-border-strong bg-surface px-4 py-3 text-[#111111] transition-colors',
                'focus-within:border-terracotta',
              )}
            >
              <textarea
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                    event.preventDefault()
                    submit(input)
                  }
                }}
                rows={1}
                placeholder="Ask about your energy system"
                aria-label="Message HELIOS"
                className="max-h-48 min-h-11 flex-1 resize-none bg-transparent py-2.5 text-[16px] leading-relaxed outline-none [field-sizing:content] placeholder:text-subtle focus-visible:outline-none"
              />
              <button
                type="submit"
                disabled={busy || !input.trim()}
                aria-label="Send message"
                className="mb-1 flex size-9 shrink-0 items-center justify-center rounded-full bg-[#ff5c00] text-white transition-opacity disabled:opacity-25"
              >
                {busy ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ArrowUp className="size-4" strokeWidth={1.8} aria-hidden="true" />
                )}
              </button>
            </div>

            {error && (
              <p role="alert" className="text-center text-[13px] text-destructive">
                {error}
              </p>
            )}

            <p className="text-center text-[12px] text-subtle">
              {status === 'offline'
                ? 'The backend is offline — start it with "npm run server" to get grounded answers.'
                : 'Every answer is generated from the live snapshot below: solar, battery, load, grid and the optimiser log.'}
            </p>
          </form>
        </div>
      </div>

      <LiveContext />
    </div>
  )
}

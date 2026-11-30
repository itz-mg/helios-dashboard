'use client'

import { useChat } from '@ai-sdk/react'
import { useEffect, useRef, useState, type ComponentProps } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { ArrowUp, Plus, Square } from 'lucide-react'
import { cn } from '@/lib/utils'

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
    <pre className="mb-4 overflow-x-auto rounded-lg border bg-surface p-4 font-mono text-[13px] leading-relaxed [&_code]:bg-transparent [&_code]:p-0" {...props} />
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

export function AiChat() {
  const { messages, sendMessage, status, stop, error, setMessages } = useChat()
  const [input, setInput] = useState('')
  const endRef = useRef<HTMLDivElement>(null)
  const busy = status === 'submitted' || status === 'streaming'
  const started = messages.length > 0

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, status])

  const submit = (text: string) => {
    const value = text.trim()
    if (!value || busy) return
    sendMessage({ text: value })
    setInput('')
  }

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] flex-col lg:h-dvh">
      <div className="flex h-14 shrink-0 items-center justify-between px-6 md:px-12 lg:px-16">
        <span aria-hidden="true" />
        {started && (
          <button
            type="button"
            onClick={() => {
              stop()
              setMessages([])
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
            <div className="my-auto flex items-center justify-center py-10">
              <h1 className="sr-only">Ask HELIOS</h1>
              <video
                src="/helios-logo.webm"
                autoPlay
                loop
                muted
                playsInline
                preload="auto"
                aria-hidden="true"
                className="size-64 object-contain md:size-80"
              />
            </div>
          ) : (
            <div className="flex flex-col gap-10 py-8" role="log" aria-live="polite" aria-label="Conversation">
              {messages.map((message) => {
                const text = message.parts
                  .filter((part) => part.type === 'text')
                  .map((part) => part.text)
                  .join('')
                if (!text) return null
                return message.role === 'user' ? (
                  <div key={message.id} className="fade-in flex justify-end">
                    <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-secondary px-4 py-3 text-[15px] leading-relaxed">
                      {text}
                    </p>
                  </div>
                ) : (
                  <div key={message.id} className="text-[16px] leading-[1.7]">
                    <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                      {text}
                    </ReactMarkdown>
                  </div>
                )
              })}
              {status === 'submitted' && (
                <p className="font-serif text-[16px] italic text-subtle motion-safe:animate-pulse">Thinking…</p>
              )}
              {error && (
                <p role="alert" className="text-[14px] text-destructive">
                  Something went wrong reaching the assistant. Please try again.
                </p>
              )}
              <div ref={endRef} />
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
          <div
            className={cn(
              'flex items-end gap-3 rounded-2xl border border-border-strong bg-surface px-4 py-3 transition-colors',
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
            {busy ? (
              <button
                type="button"
                onClick={() => stop()}
                aria-label="Stop generating"
                className="mb-1 flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground text-background"
              >
                <Square className="size-3.5 fill-current" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                aria-label="Send message"
                className="mb-1 flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-opacity disabled:opacity-25"
              >
                <ArrowUp className="size-4" strokeWidth={1.8} aria-hidden="true" />
              </button>
            )}
          </div>
          {started && (
            <p className="text-center text-[12px] text-subtle">
              No telemetry source is connected yet, so HELIOS has no live measurements to draw on.
            </p>
          )}
        </form>
      </div>
    </div>
  )
}

'use client'

import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { api } from '@/lib/helios/api'
import type { HistoryPoint, LiveStatus, NodeSlug, SystemEvent, SystemState } from '@/lib/helios/types'

const NODE_LIST: NodeSlug[] = ['solar', 'battery', 'load', 'grid']

type Series = Record<NodeSlug, HistoryPoint[]>

const emptySeries = (): Series => ({ solar: [], battery: [], load: [], grid: [] })

const EMPTY_STATE: SystemState = {
  solar: null,
  battery: null,
  load: null,
  grid: null,
  ai: null,
  meta: {
    source: 'none',
    simulationEnabled: false,
    mode: 'NORMAL',
    connected: { mqtt: false, influx: false, ollama: null },
    lastUpdate: null,
    lastUpdateAt: null,
    startedAt: new Date(0).toISOString(),
    counters: { packetsReceived: 0, simulatorTicks: 0 },
  },
}

type LiveValue = {
  state: SystemState
  events: SystemEvent[]
  series: Series
  status: LiveStatus
  transport: 'websocket' | 'polling' | null
  hasData: boolean
}

const LiveContext = createContext<LiveValue>({
  state: EMPTY_STATE,
  events: [],
  series: emptySeries(),
  status: 'connecting',
  transport: null,
  hasData: false,
})

const FLUSH_MS = 400
const MAX_SERIES_POINTS = 900

/**
 * Resolves the WebSocket endpoint. On localhost the backend sits on 3001.
 * On a cloud preview host the port is part of the subdomain, so it is swapped
 * as well; if neither works the provider falls back to HTTP polling.
 */
function resolveSocketUrl(): string | null {
  const explicit = process.env.NEXT_PUBLIC_HELIOS_WS_URL
  if (explicit) return explicit
  if (typeof window === 'undefined') return null
  const { hostname, protocol } = window.location
  if (hostname === 'localhost' || hostname === '127.0.0.1') return `ws://${hostname}:3001`
  const swapped = hostname.replace(/-(\d+)\./, '-3001.')
  if (swapped !== hostname) return `${protocol === 'https:' ? 'wss' : 'ws'}://${swapped}`
  return null
}

export function LiveProvider({ children }: { children: React.ReactNode }) {
  const [view, setView] = useState<LiveValue>({
    state: EMPTY_STATE,
    events: [],
    series: emptySeries(),
    status: 'connecting',
    transport: null,
    hasData: false,
  })

  const buffer = useRef({
    state: EMPTY_STATE,
    events: [] as SystemEvent[],
    series: emptySeries(),
    dirty: false,
    hasData: false,
  })
  const statusRef = useRef<LiveStatus>('connecting')
  const transportRef = useRef<'websocket' | 'polling' | null>(null)

  // Batch incoming 2 Hz telemetry into a few React renders per second.
  useEffect(() => {
    const timer = setInterval(() => {
      const current = buffer.current
      if (!current.dirty) return
      current.dirty = false
      setView({
        state: current.state,
        events: [...current.events],
        series: {
          solar: [...current.series.solar],
          battery: [...current.series.battery],
          load: [...current.series.load],
          grid: [...current.series.grid],
        },
        status: statusRef.current,
        transport: transportRef.current,
        hasData: current.hasData,
      })
    }, FLUSH_MS)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    let disposed = false
    let socket: WebSocket | null = null
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null
    let pollTimer: ReturnType<typeof setInterval> | null = null
    let attempts = 0
    let pollFailures = 0

    const mark = () => {
      buffer.current.dirty = true
    }

    const setStatus = (next: LiveStatus, transport: 'websocket' | 'polling' | null) => {
      if (statusRef.current === next && transportRef.current === transport) return
      statusRef.current = next
      transportRef.current = transport
      mark()
    }

    const pushPoint = (node: NodeSlug, data: { timestamp?: string; soc?: number; power?: number } | null) => {
      if (!data) return
      const value = node === 'battery' ? Number(data.soc) : Number(data.power)
      const t = data.timestamp ? Date.parse(data.timestamp) : Date.now()
      if (!Number.isFinite(value) || !Number.isFinite(t)) return
      const series = buffer.current.series[node]
      const last = series[series.length - 1]
      if (last && t - last.t < 400) return
      series.push({ t, v: value })
      if (series.length > MAX_SERIES_POINTS) series.splice(0, series.length - MAX_SERIES_POINTS)
    }

    const applyHistory = (history: Partial<Record<NodeSlug, HistoryPoint[]>>) => {
      for (const node of NODE_LIST) {
        const points = history[node]
        if (Array.isArray(points) && points.length) {
          buffer.current.series[node] = points.slice(-MAX_SERIES_POINTS)
        }
      }
    }

    const refreshHasData = () => {
      const s = buffer.current.state
      buffer.current.hasData = Boolean(s.solar || s.battery || s.load || s.grid)
    }

    const handle = (message: Record<string, any> | null) => {
      if (!message || typeof message !== 'object') return

      switch (message.type) {
        case 'snapshot': {
          if (message.state) buffer.current.state = message.state as SystemState
          if (Array.isArray(message.events)) buffer.current.events = message.events as SystemEvent[]
          if (message.history) applyHistory(message.history as Record<NodeSlug, HistoryPoint[]>)
          refreshHasData()
          break
        }
        case 'telemetry': {
          const node = message.node as NodeSlug
          if (!NODE_LIST.includes(node) || !message.data) break
          buffer.current.state = {
            ...buffer.current.state,
            [node]: message.data,
            meta: {
              ...buffer.current.state.meta,
              source: (message.source as SystemState['meta']['source']) ?? buffer.current.state.meta.source,
              lastUpdate: message.data.timestamp ?? new Date().toISOString(),
              lastUpdateAt: Date.now(),
            },
          }
          pushPoint(node, message.data)
          buffer.current.hasData = true
          break
        }
        case 'ai': {
          if (message.data) buffer.current.state = { ...buffer.current.state, ai: message.data }
          break
        }
        case 'event': {
          if (message.event) {
            buffer.current.events = [message.event as SystemEvent, ...buffer.current.events].slice(0, 50)
          }
          break
        }
        case 'meta': {
          if (message.meta) buffer.current.state = { ...buffer.current.state, meta: message.meta }
          break
        }
        default:
          break
      }
      mark()
    }

    const applyLive = (payload: { state?: SystemState; events?: SystemEvent[] } | null) => {
      if (!payload) return
      if (payload.state) {
        for (const node of NODE_LIST) {
          const incoming = payload.state[node]
          const previous = buffer.current.state[node]
          if (incoming && (!previous || previous.timestamp !== incoming.timestamp)) {
            pushPoint(node, incoming)
          }
        }
        buffer.current.state = payload.state
        refreshHasData()
      }
      if (Array.isArray(payload.events)) buffer.current.events = payload.events
      mark()
    }

    const stopPolling = () => {
      if (pollTimer) clearInterval(pollTimer)
      pollTimer = null
    }

    const poll = async () => {
      try {
        const payload = await api.live()
        if (disposed) return
        applyLive(payload)
        pollFailures = 0
        if (statusRef.current !== 'live') setStatus('polling', 'polling')
      } catch {
        pollFailures += 1
        if (pollFailures >= 2 && statusRef.current !== 'live') setStatus('offline', null)
      }
    }

    const startPolling = () => {
      if (pollTimer || disposed) return
      void poll()
      pollTimer = setInterval(() => void poll(), 900)
    }

    const scheduleReconnect = () => {
      if (disposed) return
      attempts += 1
      const delay = Math.min(15000, 1000 * 2 ** Math.min(attempts, 4))
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null
        connect()
      }, delay)
    }

    function connect() {
      const url = resolveSocketUrl()
      if (!url) {
        startPolling()
        return
      }

      try {
        socket = new WebSocket(url)
      } catch {
        startPolling()
        scheduleReconnect()
        return
      }

      const openTimeout = setTimeout(() => {
        if (socket && socket.readyState !== WebSocket.OPEN) {
          try {
            socket.close()
          } catch {
            /* ignore */
          }
        }
      }, 4000)

      socket.onopen = () => {
        clearTimeout(openTimeout)
        attempts = 0
        pollFailures = 0
        stopPolling()
        setStatus('live', 'websocket')
      }

      socket.onmessage = (event) => {
        try {
          handle(JSON.parse(event.data as string))
        } catch {
          /* ignore malformed frames */
        }
      }

      socket.onclose = () => {
        clearTimeout(openTimeout)
        if (disposed) return
        if (statusRef.current === 'live') setStatus('polling', 'polling')
        startPolling()
        scheduleReconnect()
      }

      socket.onerror = () => {
        /* onclose follows and drives the fallback */
      }
    }

    // Initial snapshot fills every card and chart on first paint.
    api
      .snapshot()
      .then((snapshot) => {
        if (disposed) return
        handle({ type: 'snapshot', ...snapshot })
      })
      .catch(() => {
        if (!disposed) setStatus('offline', null)
      })

    connect()

    return () => {
      disposed = true
      if (reconnectTimer) clearTimeout(reconnectTimer)
      stopPolling()
      if (socket) {
        socket.onclose = null
        try {
          socket.close()
        } catch {
          /* ignore */
        }
      }
    }
  }, [])

  return <LiveContext.Provider value={view}>{children}</LiveContext.Provider>
}

export function useLive() {
  return useContext(LiveContext)
}

'use strict'

/**
 * The single source of truth for HELIOS.
 *
 * Everything the REST API and the WebSocket hub serve is read from here.
 * The store is deliberately dependency-free so it works identically whether the
 * data came from a real ESP32 over MQTT or from the built-in simulator.
 */

const NODES = ['solar', 'battery', 'load', 'grid']

/** The metric plotted for each node (also used for ring-buffer points). */
const PRIMARY_METRIC = { solar: 'power', battery: 'soc', load: 'power', grid: 'power' }

const MAX_EVENTS = 50
const FAST_WINDOW_MS = 60 * 60 * 1000 // full-rate telemetry, last hour
const SLOW_WINDOW_MS = 24 * 60 * 60 * 1000 // decimated telemetry, last 24 hours
const SLOW_STEP_MS = 20 * 1000

const systemState = {
  solar: null,
  battery: null,
  load: null,
  grid: null,
  ai: null,
  meta: {
    source: 'none', // 'simulation' | 'hardware' | 'none'
    simulationEnabled: false,
    mode: 'NORMAL',
    connected: { mqtt: false, influx: false, ollama: null },
    lastUpdate: null,
    lastUpdateAt: null,
    startedAt: new Date().toISOString(),
    counters: { packetsReceived: 0, simulatorTicks: 0 },
  },
}

/** Newest first, max 50. */
const events = []

const history = Object.create(null)
for (const node of NODES) {
  history[node] = { fast: [], slow: [], lastSlowAt: 0, seeded: false }
}

let broadcast = () => {}

function setBroadcaster(fn) {
  broadcast = typeof fn === 'function' ? fn : () => {}
}

function emit(type, payload) {
  try {
    broadcast({ type, ...payload })
  } catch {
    /* a failing client must never take down ingest */
  }
}

/* ------------------------------------------------------------------ events */

function addEvent({ type = 'system', severity = 'info', message, actor = 'system', data = null }) {
  const event = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    type,
    severity,
    message,
    actor,
    data,
  }
  events.unshift(event)
  if (events.length > MAX_EVENTS) events.length = MAX_EVENTS
  emit('event', { event })
  return event
}

function getEvents(limit = MAX_EVENTS) {
  return events.slice(0, Math.max(0, Math.min(MAX_EVENTS, Number(limit) || MAX_EVENTS)))
}

/* ----------------------------------------------------------------- history */

function pushPoint(node, data) {
  const buffer = history[node]
  if (!buffer) return
  const metric = PRIMARY_METRIC[node]
  const value = Number(data?.[metric])
  if (!Number.isFinite(value)) return

  const t = data.__at || Date.now()
  buffer.fast.push({ t, v: value })
  const cutoff = t - FAST_WINDOW_MS
  while (buffer.fast.length && buffer.fast[0].t < cutoff) buffer.fast.shift()

  if (t - buffer.lastSlowAt >= SLOW_STEP_MS) {
    buffer.lastSlowAt = t
    buffer.slow.push({ t, v: value })
    const slowCutoff = t - SLOW_WINDOW_MS
    while (buffer.slow.length && buffer.slow[0].t < slowCutoff) buffer.slow.shift()
  }
}

/** Seed the ring buffer with back-filled points (used on cold start). */
function seedHistory(node, points) {
  const buffer = history[node]
  if (!buffer || !Array.isArray(points) || !points.length) return
  const merged = [...points, ...buffer.slow].sort((a, b) => a.t - b.t)
  const cutoff = Date.now() - SLOW_WINDOW_MS
  buffer.slow = merged.filter((point) => point.t >= cutoff)
  buffer.seeded = true
}

function downsample(points, max) {
  if (points.length <= max) return points
  const span = points[points.length - 1].t - points[0].t
  const bucket = span / max || 1
  const out = []
  let sum = 0
  let count = 0
  let start = null

  for (const point of points) {
    if (start === null) start = point.t
    sum += point.v
    count += 1
    if (point.t - start >= bucket) {
      out.push({ t: Math.round(start + bucket / 2), v: Number((sum / count).toFixed(3)) })
      sum = 0
      count = 0
      start = null
    }
  }
  if (count > 0) out.push({ t: Math.round((start ?? points[0].t) + bucket / 2), v: Number((sum / count).toFixed(3)) })
  return out
}

const RANGES = {
  '1h': 60 * 60 * 1000,
  '6h': 6 * 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
}

function parseRange(range, fallback = '24h') {
  const key = String(range || fallback)
  return { key: RANGES[key] ? key : fallback, ms: RANGES[key] ?? RANGES[fallback] }
}

function historyFor(node, rangeMs, maxPoints = 480) {
  const buffer = history[node]
  if (!buffer) return []
  const cutoff = Date.now() - rangeMs
  const fastCutoff = Math.max(cutoff, Date.now() - FAST_WINDOW_MS)
  const merged = []

  for (const point of buffer.slow) if (point.t >= cutoff) merged.push(point)
  for (const point of buffer.fast) if (point.t >= fastCutoff) merged.push(point)

  merged.sort((a, b) => a.t - b.t)
  return downsample(merged, maxPoints)
}

function statsFor(node, rangeMs) {
  const buffer = history[node]
  if (!buffer) return null
  const cutoff = Date.now() - rangeMs
  const fastCutoff = Math.max(cutoff, Date.now() - FAST_WINDOW_MS)
  const points = [
    ...buffer.slow.filter((point) => point.t >= cutoff),
    ...buffer.fast.filter((point) => point.t >= fastCutoff),
  ].sort((a, b) => a.t - b.t)

  if (!points.length) return null

  let total = 0
  let peak = -Infinity
  let low = Infinity
  let energyWh = 0

  for (let index = 0; index < points.length; index += 1) {
    const point = points[index]
    total += point.v
    peak = Math.max(peak, point.v)
    low = Math.min(low, point.v)
    if (index > 0) {
      const dtMs = Math.max(0, point.t - points[index - 1].t)
      energyWh += (point.v * dtMs) / 3600000
    }
  }

  return {
    count: points.length,
    average: Number((total / points.length).toFixed(2)),
    peak: Number(peak.toFixed(2)),
    min: Number(low.toFixed(2)),
    energyWh: Number(energyWh.toFixed(2)),
  }
}

/* ------------------------------------------------------------------ ingest */

function ingest(node, data, source = 'simulation') {
  if (!NODES.includes(node) || !data || typeof data !== 'object') return null
  const now = Date.now()
  const packet = {
    ...data,
    timestamp: data.timestamp || new Date(now).toISOString(),
  }
  packet.__at = now

  systemState[node] = packet
  systemState.meta.source = source
  systemState.meta.lastUpdate = packet.timestamp
  systemState.meta.lastUpdateAt = now
  systemState.meta.counters.packetsReceived += 1

  pushPoint(node, packet)
  emit('telemetry', { node, data: systemState[node], source })
  return packet
}

function ingestAi(data, source = 'simulation') {
  if (!data || typeof data !== 'object') return null
  const packet = { ...data, timestamp: data.timestamp || new Date().toISOString() }
  systemState.ai = packet
  if (packet.mode) systemState.meta.mode = packet.mode
  if (systemState.meta.source === 'none') systemState.meta.source = source
  emit('ai', { data: packet, source })
  return packet
}

function setConnection(name, value) {
  if (!(name in systemState.meta.connected)) return
  const previous = systemState.meta.connected[name]
  systemState.meta.connected[name] = value
  if (previous !== value) emit('meta', { meta: systemState.meta })
}

function setSimulationEnabled(enabled) {
  systemState.meta.simulationEnabled = Boolean(enabled)
  emit('meta', { meta: systemState.meta })
}

function snapshot() {
  const historySnapshot = {}
  for (const node of NODES) historySnapshot[node] = historyFor(node, RANGES['24h'], 360)

  return {
    state: systemState,
    events,
    history: historySnapshot,
    meta: systemState.meta,
    nodes: NODES,
    primaryMetric: PRIMARY_METRIC,
    serverTime: new Date().toISOString(),
  }
}

/** Lightweight payload for the polling fallback when WebSockets are blocked. */
function liveSnapshot() {
  return {
    state: systemState,
    events: events.slice(0, 20),
    meta: systemState.meta,
    serverTime: new Date().toISOString(),
  }
}

module.exports = {
  NODES,
  PRIMARY_METRIC,
  RANGES,
  systemState,
  history,
  setBroadcaster,
  addEvent,
  getEvents,
  historyFor,
  statsFor,
  parseRange,
  seedHistory,
  ingest,
  ingestAi,
  setConnection,
  setSimulationEnabled,
  snapshot,
  liveSnapshot,
}

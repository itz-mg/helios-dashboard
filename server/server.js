'use strict'

/**
 * HELIOS backend — REST API + WebSocket telemetry hub.
 *
 *   npm start            # Next.js UI on  :3000
 *   node server/server.js # this service on :3001
 *
 * Everything degrades gracefully: no broker, no InfluxDB and no Ollama still
 * gives a complete, live, simulated microgrid.
 */

const http = require('node:http')
const express = require('express')
const cors = require('cors')
const { WebSocketServer, WebSocket } = require('ws')

const config = require('./config')
const state = require('./state')
const simulator = require('./simulator')
const mqttClient = require('./mqttClient')
const influx = require('./influxClient')
const ai = require('./aiService')
const runtimeConfig = require('./runtimeConfig')

const app = express()
const server = http.createServer(app)
const wss = new WebSocketServer({ server, path: '/' })

const clients = new Set()

/* ------------------------------------------------------------ broadcasting */

function frame(message) {
  return JSON.stringify(message)
}

function broadcast(message) {
  if (!clients.size) return
  const payload = frame(message)

  for (const client of clients) {
    if (client.readyState !== WebSocket.OPEN) continue
    try {
      client.send(payload)
    } catch {
      clients.delete(client)
    }
  }
}

state.setBroadcaster((message) => {
  // Archive everything that lands in the store, from simulation or hardware.
  if (message.type === 'telemetry') influx.write(message.node, message.data)
  broadcast(message)
})

/* ------------------------------------------------------------ websocket hub */

wss.on('connection', (socket, request) => {
  clients.add(socket)
  socket.isAlive = true
  socket.on('pong', () => {
    socket.isAlive = true
  })

  try {
    socket.send(frame({ type: 'snapshot', ...state.snapshot() }))
  } catch {
    /* ignore */
  }

  socket.on('message', (raw) => {
    let message
    try {
      message = JSON.parse(raw.toString())
    } catch {
      return
    }
    // Lightweight client-side heartbeats; telemetry flows server -> client.
    if (message?.type === 'ping') socket.send(frame({ type: 'pong', t: Date.now() }))
    if (message?.type === 'snapshot') socket.send(frame({ type: 'snapshot', ...state.snapshot() }))
  })

  socket.on('close', () => clients.delete(socket))
  socket.on('error', () => clients.delete(socket))

  console.log(`[ws] client connected (${clients.size} total) from ${request.socket.remoteAddress}`)
})

const heartbeat = setInterval(() => {
  for (const socket of clients) {
    if (socket.isAlive === false) {
      clients.delete(socket)
      socket.terminate()
      continue
    }
    socket.isAlive = false
    try {
      socket.ping()
    } catch {
      /* ignore */
    }
  }
}, 30000)
if (heartbeat.unref) heartbeat.unref()

/* ----------------------------------------------------------------- middleware */

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true) // curl, server-to-server proxy
      if (config.cors.origins.includes(origin)) return callback(null, true)
      if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return callback(null, true)
      return callback(null, false)
    },
    methods: ['GET', 'POST', 'OPTIONS'],
  }),
)
app.use(express.json({ limit: '256kb' }))

app.use((req, _res, next) => {
  if (req.method !== 'GET') console.log(`[api] ${req.method} ${req.originalUrl}`)
  next()
})

/* --------------------------------------------------------------------- routes */

const NODES = state.NODES
const MODE_ACTIONS = ['sunny', 'storm', 'outage', 'peak', 'normal']
const NODE_ACTIONS = {
  load: ['essential', 'nonessential'],
  battery: ['relay'],
  solar: ['mppt'],
  grid: [],
}

function bad(res, status, error, extra = {}) {
  return res.status(status).json({ ok: false, error, ...extra })
}

app.get('/', (_req, res) => {
  res.json({
    service: 'HELIOS backend',
    version: '1.0.0',
    simulation: simulator.isRunning(),
    connections: state.systemState.meta.connected,
    endpoints: [
      'GET /api/state',
      'GET /api/live',
      'GET /api/telemetry/:node',
      'GET /api/telemetry/:node/history?range=1h|6h|24h|7d|30d',
      'GET /api/ai/status',
      'GET /ai/plan',
      'POST /ai/cmd/:action',
      'POST /api/nodes/:node/cmd/:action',
      'GET /api/events',
      'POST /ai/query',
      'POST /api/simulation',
      'GET /api/settings',
      'PUT /api/settings',
      'POST /api/settings/test',
      'POST /api/settings/reset',
      'GET /api/health',
      'WS  /',
    ],
  })
})

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    uptime_s: Math.round(process.uptime()),
    simulation: simulator.status(),
    settings: { file: runtimeConfig.runtime().configFile, restartRequired: runtimeConfig.runtime().restartRequired },
    connections: state.systemState.meta.connected,
    counters: state.systemState.meta.counters,
    websocket_clients: clients.size,
    influx_available: influx.isAvailable(),
    hardware_active: Date.now() - (simulator.sim.lastHardwareAt || 0) < config.hardwareGraceMs,
  })
})

app.get('/api/state', (_req, res) => {
  res.set('cache-control', 'no-store')
  res.json({ ok: true, ...state.snapshot() })
})

app.get('/api/live', (_req, res) => {
  res.set('cache-control', 'no-store')
  res.json({ ok: true, ...state.liveSnapshot() })
})

app.get('/api/telemetry/:node', (req, res) => {
  const { node } = req.params
  if (!NODES.includes(node)) return bad(res, 404, `Unknown node "${node}". Use one of: ${NODES.join(', ')}.`)
  const telemetry = state.systemState[node]
  if (!telemetry) return bad(res, 503, `No telemetry received for "${node}" yet.`)
  res.set('cache-control', 'no-store')
  res.json({ ok: true, node, telemetry, source: state.systemState.meta.source })
})

app.get('/api/telemetry/:node/history', async (req, res) => {
  const { node } = req.params
  if (!NODES.includes(node)) return bad(res, 404, `Unknown node "${node}". Use one of: ${NODES.join(', ')}.`)

  const { key, ms } = state.parseRange(req.query.range, '24h')
  const metric = state.PRIMARY_METRIC[node]

  const fromInflux = await influx.queryHistory(node, ms)
  const points = fromInflux ?? state.historyFor(node, ms, 480)
  const stats = state.statsFor(node, ms)

  res.set('cache-control', 'no-store')
  res.json({
    ok: true,
    node,
    range: key,
    metric,
    unit: metric === 'soc' ? '%' : 'W',
    source: fromInflux ? 'influxdb' : 'memory',
    points,
    stats,
    count: points.length,
    generatedAt: new Date().toISOString(),
  })
})

app.get(['/api/ai/status', '/api/ai/plan'], (req, res) => {
  const { ai: aiState, meta } = state.systemState
  if (!aiState) return bad(res, 503, 'The AI optimiser has not published a status yet.')
  res.set('cache-control', 'no-store')
  res.json({
    ok: true,
    ...aiState,
    mode_label: simulator.SCENARIOS[aiState.mode]?.label ?? aiState.mode,
    simulation: meta.simulationEnabled,
    source: meta.source,
  })
})

app.get(['/ai/plan', '/api/ai/plan'], (_req, res) => {
  res.set('cache-control', 'no-store')
  res.json({ ok: true, ...ai.plan() })
})

app.get('/api/events', (req, res) => {
  const limit = Number(req.query.limit) || 50
  res.json({ ok: true, count: state.getEvents(limit).length, events: state.getEvents(limit) })
})

/* ------------------------------------------------------------- mode control */

function handleMode(res, action, actor) {
  const result = simulator.setMode(action, { actor })
  if (!result.ok) {
    return bad(res, 400, result.error, { allowed: MODE_ACTIONS })
  }

  const publishedMode = mqttClient.publish('mode', { action: 'mode', mode: result.mode })
  const publishedScene = mqttClient.publish('scene', { scene: result.scene })
  state.systemState.meta.mode = result.mode

  res.json({
    ok: true,
    mode: result.mode,
    scene: result.scene,
    target_soc: result.targetSoc,
    label: simulator.SCENARIOS[result.mode]?.label ?? result.mode,
    published: { mode: publishedMode, scene: publishedScene },
    mqtt_connected: mqttClient.isConnected(),
    simulation: simulator.isRunning(),
  })
}

app.post(['/ai/cmd/:action', '/api/ai/cmd/:action'], (req, res) => {
  handleMode(res, req.params.action, req.body?.actor || 'operator')
})

/* ------------------------------------------------------------- node control */

app.post('/api/nodes/:node/cmd/:action', (req, res) => {
  const { node, action } = req.params
  if (!NODES.includes(node)) return bad(res, 404, `Unknown node "${node}".`)
  const allowed = NODE_ACTIONS[node] || []
  if (!allowed.includes(action)) {
    return bad(res, 400, `Node "${node}" accepts: ${allowed.length ? allowed.join(', ') : 'no direct commands'}.`)
  }

  const raw = req.body?.state ?? req.body?.enable ?? req.body?.value
  const result = simulator.applyNodeCommand(node, action, raw, { actor: req.body?.actor || 'operator' })
  if (!result.ok) return bad(res, 409, result.error, { state: result.state ?? null })

  let published = false
  if (node === 'load' && action === 'essential') {
    published = mqttClient.publish('essential', { action: 'essential', state: result.state })
  } else if (node === 'load' && action === 'nonessential') {
    published = mqttClient.publish('nonessential', { action: 'nonessential', state: result.state })
  } else if (node === 'battery' && action === 'relay') {
    published = mqttClient.publish('relay', { action: 'relay', state: result.state })
  } else if (node === 'solar' && action === 'mppt') {
    published = mqttClient.publish('mppt', { action: 'mppt', enable: result.state })
  }

  res.json({
    ok: true,
    node,
    action,
    state: result.state,
    published,
    mqtt_connected: mqttClient.isConnected(),
  })
})

/* ------------------------------------------------------------------ chatbot */

app.post(['/ai/query', '/api/ai/query'], async (req, res) => {
  const question = req.body?.question ?? req.body?.message ?? req.body?.prompt
  if (!question || !String(question).trim()) return bad(res, 400, 'Send { "question": "..." }.')

  try {
    const result = await ai.query(question, req.body?.history)
    res.set('cache-control', 'no-store')
    res.json({ ok: true, ...result })
  } catch (error) {
    console.error('[ai] query failed:', error.message)
    res.status(error.status || 500).json({
      ok: false,
      error: 'The assistant could not answer that question.',
      detail: error.message,
    })
  }
})

/* ------------------------------------------------------- simulation control */

app.post('/api/simulation', (req, res) => {
  const enabled = req.body?.enabled
  if (typeof enabled !== 'boolean') return bad(res, 400, 'Send { "enabled": true | false }.')

  if (enabled) {
    simulator.start()
    state.setSimulationEnabled(true)
    state.addEvent({
      type: 'system',
      severity: 'info',
      message: 'Operator switched to Simulation Mode.',
      actor: req.body?.actor || 'operator',
    })
  } else {
    simulator.stop()
    state.addEvent({
      type: 'system',
      severity: 'warning',
      message: 'Operator switched to Live Hardware Mode — waiting for telemetry on helios/#.',
      actor: req.body?.actor || 'operator',
    })
  }

  res.json({ ok: true, simulation: simulator.isRunning(), mode: enabled ? 'simulation' : 'hardware' })
})

/* --------------------------------------------------------------- settings */

/** Connection status read from the running services, not a fresh probe. */
function connectionChecks() {
  const mqttState = mqttClient.status()
  const influxState = influx.status()
  const ollamaState = ai.status()
  const online = state.systemState.meta.connected

  return {
    mqtt: {
      ...mqttState,
      online: Boolean(online.mqtt),
      detail: !mqttState.enabled
        ? 'Disabled — the simulator is the only telemetry source.'
        : mqttState.connected
          ? `Connected to ${mqttState.url}.`
          : `Waiting for a broker at ${mqttState.url}.`,
    },
    influx: {
      ...influxState,
      online: Boolean(online.influx),
      detail: !influxState.enabled
        ? 'Disabled — history comes from the in-memory buffer.'
        : influxState.available
          ? `Archiving to bucket "${influxState.bucket}".`
          : (influxState.lastError ?? `No InfluxDB at ${influxState.url}.`),
    },
    ollama: {
      ...ollamaState,
      online: Boolean(online.ollama),
      detail: online.ollama === null
        ? 'Not probed yet.'
        : ollamaState.online
          ? `${ollamaState.model} is available.`
          : `Not reachable at ${ollamaState.url} — the offline responder answers instead.`,
    },
  }
}

function settingsPayload() {
  return {
    ok: true,
    settings: runtimeConfig.publicSettings(),
    defaults: runtimeConfig.publicDefaults(),
    secrets: runtimeConfig.secrets(),
    checks: connectionChecks(),
    runtime: {
      ...runtimeConfig.runtime(),
      uptimeS: Math.round(process.uptime()),
      simulation: simulator.isRunning(),
      simulatorPaused: simulator.isPaused(),
      source: state.systemState.meta.source,
      nodeCount: NODES.length,
    },
  }
}

/** Apply the side effects of changed settings to the live services. */
function reactToChanges(changed) {
  const groups = new Set(changed.map((field) => field.split('.')[0]))

  if (groups.has('mqtt')) mqttClient.reconnect()
  if (groups.has('influx')) influx.reconfigure()
  if (groups.has('ollama')) {
    ai.resetProbe()
    ai.probeOllama({ force: true }).catch(() => {})
  }
  if (changed.includes('simulation.simulatorHz')) simulator.restart()

  state.addEvent({
    type: 'system',
    severity: 'info',
    message: changed.length
      ? `Configuration updated — ${changed.join(', ')}.`
      : 'Configuration saved with no changes.',
    actor: 'operator',
  })
}

app.get('/api/settings', (_req, res) => {
  res.set('cache-control', 'no-store')
  res.json(settingsPayload())
})

app.post('/api/settings/test', async (req, res) => {
  const target = String(req.body?.target || '')
  if (!['mqtt', 'influx', 'ollama'].includes(target)) {
    return bad(res, 400, 'Send { "target": "mqtt" | "influx" | "ollama" }.')
  }

  let candidate
  try {
    candidate = runtimeConfig.preview(req.body?.settings)
  } catch (error) {
    return bad(res, error.status || 400, error.message)
  }

  try {
    const result =
      target === 'mqtt'
        ? await mqttClient.probe(candidate.mqtt)
        : target === 'influx'
          ? await influx.test(candidate.influx)
          : await ai.testOllama(candidate.ollama)

    res.set('cache-control', 'no-store')
    res.json({ ok: true, target, result: { target, ...result }, testedAt: new Date().toISOString() })
  } catch (error) {
    console.error(`[settings] ${target} test failed:`, error.message)
    return bad(res, 500, `The ${target} test could not run.`)
  }
})

function writeSettings(req, res, { reset = false } = {}) {
  let result
  try {
    result = reset ? runtimeConfig.reset() : runtimeConfig.apply(req.body?.settings)
  } catch (error) {
    return bad(res, error.status || 400, error.message)
  }

  reactToChanges(result.changed)

  res.set('cache-control', 'no-store')
  res.json({
    ...settingsPayload(),
    ...result,
    message: result.restartRequired.length
      ? `Saved. ${result.restartRequired.join(' and ')} takes effect after the backend restarts.`
      : 'Saved and applied to the running services.',
  })
}

app.put(['/api/settings', '/api/config'], (req, res) => writeSettings(req, res))
app.post(['/api/settings/apply', '/api/config'], (req, res) => writeSettings(req, res))
app.post('/api/settings/reset', (req, res) => writeSettings(req, res, { reset: true }))

/* ---------------------------------------------------------------- fallbacks */

app.use((req, res) => {
  res.status(404).json({ ok: false, error: `No route for ${req.method} ${req.originalUrl}` })
})

app.use((error, _req, res, _next) => {
  console.error('[api] unhandled error:', error)
  res.status(500).json({ ok: false, error: 'Internal server error' })
})

/* ------------------------------------------------------------------ start up */

function start() {
  mqttClient.connect()
  influx.init()

  if (config.simulationMode) {
    simulator.seed()
    simulator.start()
  } else {
    state.setSimulationEnabled(false)
    state.addEvent({
      type: 'system',
      severity: 'info',
      message: 'Live Hardware Mode — no simulation running. Waiting for telemetry on helios/#.',
      actor: 'server',
    })
  }

  ai.probeOllama({ force: true }).catch(() => {})

  server.listen(config.port, config.host, () => {
    console.log('')
    console.log('  HELIOS backend')
    console.log(`  REST      http://localhost:${config.port}/api/state`)
    console.log(`  WebSocket ws://localhost:${config.port}`)
    console.log(`  Mode      ${config.simulationMode ? 'simulation (2 Hz synthetic telemetry)' : 'live hardware only'}`)
    console.log(`  MQTT      ${config.mqtt.url}`)
    console.log(`  InfluxDB  ${config.influx.url} (org ${config.influx.org}, bucket ${config.influx.bucket})`)
    console.log(`  Ollama    ${config.ollama.url} (${config.ollama.model})`)
    console.log('')
  })
}

function shutdown(signal) {
  console.log(`\n[server] ${signal} received, shutting down.`)
  clearInterval(heartbeat)
  simulator.stop({ announce: false })
  influx.close()
  mqttClient.close()
  for (const socket of clients) socket.close()
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 2000).unref()
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('unhandledRejection', (reason) => {
  console.warn('[server] unhandled rejection (ignored):', reason?.message || reason)
})
process.on('uncaughtException', (error) => {
  console.error('[server] uncaught exception:', error)
})

if (require.main === module) start()

module.exports = { app, server, start }

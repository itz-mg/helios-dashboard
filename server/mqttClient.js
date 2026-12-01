'use strict'

/**
 * Mosquitto bridge. Never throws: if the broker is missing the server keeps
 * running on simulated data and simply logs one warning.
 */

const mqtt = require('mqtt')
const config = require('./config')
const state = require('./state')

const TOPICS = {
  solar: 'helios/solar/telemetry',
  battery: 'helios/battery/telemetry',
  load: 'helios/load/telemetry',
  grid: 'helios/grid/telemetry',
  ai: 'helios/ai/status',
}

const COMMAND_TOPICS = {
  mode: 'helios/ai/cmd/mode',
  essential: 'helios/load/cmd/essential',
  nonessential: 'helios/load/cmd/nonessential',
  relay: 'helios/battery/cmd/relay',
  mppt: 'helios/solar/cmd/mppt',
  scene: 'helios/led/scene',
}

let client = null
let warned = false
let lastHardwareLog = 0

function onMessage(topic, buffer) {
  let payload
  try {
    payload = JSON.parse(buffer.toString())
  } catch {
    return
  }
  if (!payload || typeof payload !== 'object') return

  const node = topic.split('/')[1]
  if (node === 'ai') {
    state.ingestAi(payload, 'hardware')
    return
  }
  if (!TOPICS[node]) return

  // Any real telemetry packet means a gateway is alive: the simulator yields.
  state.ingest(node, payload, 'hardware')
  require('./simulator').noteHardwareMessage()

  if (Date.now() - lastHardwareLog > 60000) {
    lastHardwareLog = Date.now()
    state.addEvent({
      type: 'system',
      severity: 'info',
      message: `Live telemetry received from the gateway on ${topic}.`,
      actor: 'mqtt',
    })
  }
}

function connect() {
  if (!config.mqtt.enabled) {
    console.log('[mqtt] disabled via MQTT_ENABLED=false')
    return null
  }

  const options = {
    reconnectPeriod: config.mqtt.reconnectMs,
    connectTimeout: 4000,
    clientId: `helios-backend-${Math.random().toString(16).slice(2, 8)}`,
    username: config.mqtt.username,
    password: config.mqtt.password,
  }

  client = mqtt.connect(config.mqtt.url, options)

  client.on('connect', () => {
    warned = false
    state.setConnection('mqtt', true)
    client.subscribe(config.mqtt.topic, { qos: 0 }, (error) => {
      if (error) console.warn('[mqtt] subscribe failed:', error.message)
      else console.log(`[mqtt] connected to ${config.mqtt.url}, subscribed to ${config.mqtt.topic}`)
    })
    state.addEvent({
      type: 'system',
      severity: 'info',
      message: `MQTT broker online at ${config.mqtt.url}.`,
      actor: 'mqtt',
    })
  })

  client.on('message', onMessage)

  client.on('reconnect', () => {
    state.setConnection('mqtt', false)
  })

  client.on('close', () => {
    state.setConnection('mqtt', false)
  })

  client.on('error', (error) => {
    state.setConnection('mqtt', false)
    if (warned) return
    warned = true
    console.warn(
      `[mqtt] broker unreachable at ${config.mqtt.url} (${error.message}). ` +
        'Continuing with simulation data — start Mosquitto to switch to live hardware automatically.',
    )
  })

  return client
}

/** Publish a control message downstream. Returns true when the broker took it. */
function publish(topicKey, payload) {
  const topic = COMMAND_TOPICS[topicKey] || topicKey
  if (!client || !client.connected) return false
  try {
    client.publish(topic, JSON.stringify(payload), { qos: 0 })
    return true
  } catch (error) {
    console.warn('[mqtt] publish failed:', error.message)
    return false
  }
}

function isConnected() {
  return Boolean(client && client.connected)
}

function close() {
  if (client) client.end(true)
  client = null
}

/** Re-read the live config and open a fresh connection (used after settings change). */
function reconnect() {
  close()
  state.setConnection('mqtt', false)
  return connect()
}

function status() {
  return {
    enabled: Boolean(config.mqtt.enabled),
    url: config.mqtt.url,
    connected: isConnected(),
    topic: config.mqtt.topic,
  }
}

/** One-shot connection test against a candidate configuration. */
function probe(target, timeoutMs = 5000) {
  return new Promise((resolve) => {
    if (!target || !target.url) {
      resolve({ ok: false, level: 'error', detail: 'No broker URL set.' })
      return
    }

    const started = Date.now()
    let settled = false
    let probeClient = null

    const finish = (result) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try {
        probeClient?.end(true)
      } catch {
        /* ignore */
      }
      resolve({ ...result, ms: Date.now() - started })
    }

    const timer = setTimeout(
      () => finish({ ok: false, level: 'error', detail: `No response from the broker within ${Math.round(timeoutMs / 1000)} s.` }),
      timeoutMs,
    )

    try {
      probeClient = mqtt.connect(target.url, {
        reconnectPeriod: 0,
        connectTimeout: timeoutMs,
        clientId: `helios-probe-${Math.random().toString(16).slice(2, 8)}`,
        username: target.username || undefined,
        password: target.password || undefined,
      })
    } catch (error) {
      finish({ ok: false, level: 'error', detail: error.message })
      return
    }

    probeClient.on('connect', () => finish({ ok: true, level: 'ok', detail: 'Broker accepted the connection.' }))
    probeClient.on('error', (error) => finish({ ok: false, level: 'error', detail: error.message }))
    probeClient.on('close', () => {
      if (!settled) finish({ ok: false, level: 'error', detail: 'The broker closed the connection.' })
    })
  })
}

module.exports = { connect, publish, isConnected, close, reconnect, status, probe, TOPICS, COMMAND_TOPICS }

'use strict'

/**
 * Editable runtime configuration.
 *
 * Everything the Settings page can change lives here: the values are validated,
 * merged over the boot defaults (from .env), written to `.helios-config.json`
 * and pushed back into the shared `config` object so the MQTT bridge, InfluxDB
 * client, Ollama client and simulator pick them up without a restart.
 *
 * Secrets are persisted in the config file (mode 0600) but never returned to
 * the browser — the public view only says whether a value is set.
 */

const fs = require('node:fs')
const path = require('node:path')
const config = require('./config')

const FILE = process.env.HELIOS_CONFIG_FILE || path.join(__dirname, '..', '.helios-config.json')
const ENV_FILE = path.join(__dirname, '..', '.env')

const GROUPS = {
  simulation: ['startInSimulation', 'simulatorHz', 'hardwareGraceMs'],
  mqtt: ['enabled', 'url', 'username', 'password', 'reconnectMs'],
  influx: ['enabled', 'url', 'token', 'org', 'bucket'],
  ollama: ['url', 'model', 'timeoutMs'],
  api: ['host', 'port', 'corsOrigins'],
}

const SECRET_KEYS = ['mqtt.password', 'influx.token']
const RESTART_KEYS = ['api.host', 'api.port']

/** Values that came from .env at boot; "Reset" restores exactly these. */
function bootSettings() {
  return {
    simulation: {
      startInSimulation: Boolean(config.simulationMode),
      simulatorHz: Number(config.simulatorHz) || 2,
      hardwareGraceMs: Number(config.hardwareGraceMs) || 15000,
    },
    mqtt: {
      enabled: Boolean(config.mqtt.enabled),
      url: config.mqtt.url,
      username: config.mqtt.username || '',
      password: config.mqtt.password || '',
      reconnectMs: Number(config.mqtt.reconnectMs) || 5000,
    },
    influx: {
      enabled: Boolean(config.influx.enabled),
      url: config.influx.url,
      token: config.influx.token || '',
      org: config.influx.org,
      bucket: config.influx.bucket,
    },
    ollama: {
      url: config.ollama.url,
      model: config.ollama.model,
      timeoutMs: Number(config.ollama.timeoutMs) || 45000,
    },
    api: {
      host: config.host,
      port: Number(config.port) || 3001,
      corsOrigins: [...config.cors.origins],
    },
  }
}

const defaults = bootSettings()
let settings = bootSettings()
let pendingRestart = []
let loadedFromFile = false

/* --------------------------------------------------------------- validation */

function fail(message) {
  throw Object.assign(new Error(message), { status: 400 })
}

const check = {
  bool(value, label) {
    if (typeof value !== 'boolean') fail(`${label} must be true or false.`)
    return value
  },
  text(value, label, { min = 0, max = 400 } = {}) {
    if (typeof value !== 'string') fail(`${label} must be text.`)
    const trimmed = value.trim()
    if (trimmed.length < min) fail(min <= 1 ? `${label} cannot be empty.` : `${label} is too short.`)
    if (trimmed.length > max) fail(`${label} is too long (max ${max} characters).`)
    return trimmed
  },
  secret(value, label) {
    if (typeof value !== 'string') fail(`${label} must be text.`)
    if (value.length > 400) fail(`${label} is too long (max 400 characters).`)
    return value
  },
  number(value, label, min, max) {
    const parsed = typeof value === 'number' ? value : Number(value)
    if (!Number.isFinite(parsed)) fail(`${label} must be a number.`)
    if (parsed < min || parsed > max) fail(`${label} must be between ${min} and ${max}.`)
    return parsed
  },
  integer(value, label, min, max) {
    const parsed = Number(value)
    if (!Number.isInteger(parsed)) fail(`${label} must be a whole number.`)
    if (parsed < min || parsed > max) fail(`${label} must be between ${min} and ${max}.`)
    return parsed
  },
  mqttUrl(value, label) {
    const text = check.text(value, label, { min: 6 })
    if (!/^(mqtts?|tcp|ssl|ws|wss):\/\/[^\s/]+/i.test(text)) {
      fail(`${label} must start with mqtt://, mqtts://, ws:// or wss://.`)
    }
    return text
  },
  httpUrl(value, label) {
    const text = check.text(value, label, { min: 6 }).replace(/\/+$/, '')
    if (!/^https?:\/\/[^\s/]+/i.test(text)) fail(`${label} must start with http:// or https://.`)
    return text
  },
  originList(value, label) {
    const list = Array.isArray(value)
      ? value
      : String(value || '')
          .split(',')
          .map((part) => part.trim())
          .filter(Boolean)
    for (const origin of list) {
      if (!/^https?:\/\/[^\s]+$/i.test(origin)) fail(`${label}: "${origin}" is not a valid origin (http://host:port).`)
    }
    return list.map((origin) => origin.replace(/\/+$/, ''))
  },
}

const VALIDATORS = {
  'simulation.startInSimulation': (v) => check.bool(v, 'Start in simulation'),
  'simulation.simulatorHz': (v) => check.number(v, 'Simulator frequency', 0.2, 10),
  'simulation.hardwareGraceMs': (v) => check.integer(v, 'Hardware grace period', 0, 600000),
  'mqtt.enabled': (v) => check.bool(v, 'MQTT enabled'),
  'mqtt.url': (v) => check.mqttUrl(v, 'MQTT broker URL'),
  'mqtt.username': (v) => check.text(v, 'MQTT username', { max: 200 }),
  'mqtt.password': (v) => check.secret(v, 'MQTT password'),
  'mqtt.reconnectMs': (v) => check.integer(v, 'MQTT reconnect delay', 1000, 300000),
  'influx.enabled': (v) => check.bool(v, 'InfluxDB enabled'),
  'influx.url': (v) => check.httpUrl(v, 'InfluxDB URL'),
  'influx.token': (v) => check.secret(v, 'InfluxDB token'),
  'influx.org': (v) => check.text(v, 'InfluxDB organisation', { min: 1, max: 120 }),
  'influx.bucket': (v) => check.text(v, 'InfluxDB bucket', { min: 1, max: 120 }),
  'ollama.url': (v) => check.httpUrl(v, 'Ollama URL'),
  'ollama.model': (v) => check.text(v, 'Ollama model', { min: 1, max: 120 }),
  'ollama.timeoutMs': (v) => check.integer(v, 'Ollama timeout', 2000, 300000),
  'api.host': (v) => {
    const text = check.text(v, 'Listen host', { min: 1, max: 120 })
    if (!/^[a-zA-Z0-9.:[\]-]+$/.test(text)) fail('Listen host contains invalid characters.')
    return text
  },
  'api.port': (v) => check.integer(v, 'Listen port', 1, 65535),
  'api.corsOrigins': (v) => check.originList(v, 'Allowed origins'),
}

/* ------------------------------------------------------------------- helpers */

const clone = (value) => JSON.parse(JSON.stringify(value))

function mergePatch(base, patch, { keepEmptySecrets = true } = {}) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    fail('Send { settings: { ... } } with at least one section.')
  }

  const next = clone(base)
  const changed = []

  for (const [group, values] of Object.entries(patch)) {
    if (!GROUPS[group]) fail(`Unknown settings section "${group}".`)
    if (!values || typeof values !== 'object' || Array.isArray(values)) fail(`"${group}" must be an object.`)

    for (const [key, raw] of Object.entries(values)) {
      const field = `${group}.${key}`
      if (!GROUPS[group].includes(key)) fail(`Unknown setting "${field}".`)
      if (raw === undefined) continue

      // Empty secrets mean "keep what is stored", so a masked form can be saved.
      if (SECRET_KEYS.includes(field) && raw === '' && keepEmptySecrets) continue

      const value = VALIDATORS[field](raw)
      if (JSON.stringify(value) !== JSON.stringify(next[group][key])) {
        next[group][key] = value
        changed.push(field)
      }
    }
  }

  return { next, changed }
}

/** Push the current settings into the shared config object. */
function writeBack() {
  config.simulationMode = settings.simulation.startInSimulation
  config.simulatorHz = settings.simulation.simulatorHz
  config.hardwareGraceMs = settings.simulation.hardwareGraceMs

  config.mqtt.enabled = settings.mqtt.enabled
  config.mqtt.url = settings.mqtt.url
  config.mqtt.username = settings.mqtt.username || undefined
  config.mqtt.password = settings.mqtt.password || undefined
  config.mqtt.reconnectMs = settings.mqtt.reconnectMs

  config.influx.enabled = settings.influx.enabled
  config.influx.url = settings.influx.url
  config.influx.token = settings.influx.token
  config.influx.org = settings.influx.org
  config.influx.bucket = settings.influx.bucket

  config.ollama.url = settings.ollama.url
  config.ollama.model = settings.ollama.model
  config.ollama.timeoutMs = settings.ollama.timeoutMs

  config.host = settings.api.host
  config.port = settings.api.port
  config.cors.origins = [...settings.api.corsOrigins]
}

function persist() {
  try {
    fs.writeFileSync(
      FILE,
      `${JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), settings }, null, 2)}\n`,
      { mode: 0o600 },
    )
    return null
  } catch (error) {
    return error.message
  }
}

function load() {
  try {
    if (!fs.existsSync(FILE)) return
    const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8'))
    const stored = parsed?.settings
    if (!stored) return
    const { next } = mergePatch(settings, stored, { keepEmptySecrets: false })
    settings = next
    loadedFromFile = true
    writeBack()
    console.log(`[config] applied overrides from ${path.basename(FILE)}`)
  } catch (error) {
    console.warn(`[config] could not read ${path.basename(FILE)} (${error.message}) — using .env values`)
  }
}

/* ------------------------------------------------------------------ public */

function publicSettings() {
  const masked = clone(settings)
  masked.mqtt.password = ''
  masked.influx.token = ''
  return masked
}

function publicDefaults() {
  const masked = clone(defaults)
  masked.mqtt.password = ''
  masked.influx.token = ''
  return masked
}

function secrets() {
  return {
    mqttPassword: Boolean(settings.mqtt.password),
    influxToken: Boolean(settings.influx.token),
  }
}

function runtime() {
  return {
    configFile: path.basename(FILE),
    envFile: fs.existsSync(ENV_FILE),
    loadedFromFile,
    restartRequired: [...pendingRestart],
    mqttTopic: config.mqtt.topic,
  }
}

/** Validate a draft without applying it. Used by the connection tests. */
function preview(patch) {
  if (!patch) return clone(settings)
  const { next } = mergePatch(settings, patch)
  return next
}

/**
 * Validate, merge, persist and write back a patch.
 * Returns { ok, settings, changed, restartRequired }.
 */
function apply(patch, { keepEmptySecrets = true, persistToDisk = true } = {}) {
  const { next, changed } = mergePatch(settings, patch, { keepEmptySecrets })

  settings = next
  writeBack()

  const restartRequired = changed.filter((field) => RESTART_KEYS.includes(field))
  pendingRestart = Array.from(new Set([...pendingRestart, ...restartRequired]))

  const writeError = persistToDisk ? persist() : null
  if (writeError) console.warn(`[config] could not persist settings: ${writeError}`)

  return {
    ok: true,
    settings: publicSettings(),
    changed,
    restartRequired: [...pendingRestart],
    persisted: !writeError,
    persistError: writeError,
  }
}

/** Restore the values this process booted with and delete the override file. */
function reset() {
  settings = clone(defaults)
  writeBack()
  pendingRestart = []
  loadedFromFile = false
  try {
    if (fs.existsSync(FILE)) fs.unlinkSync(FILE)
  } catch (error) {
    console.warn(`[config] could not remove ${path.basename(FILE)}: ${error.message}`)
  }
  return {
    ok: true,
    settings: publicSettings(),
    changed: Object.entries(GROUPS).flatMap(([group, keys]) => keys.map((key) => `${group}.${key}`)),
    restartRequired: [],
    persisted: true,
    persistError: null,
  }
}

function get() {
  return clone(settings)
}

load()

module.exports = {
  FILE,
  ENV_FILE,
  get,
  preview,
  apply,
  reset,
  publicSettings,
  publicDefaults,
  secrets,
  runtime,
  bootSettings,
}

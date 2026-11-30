'use strict'

const path = require('node:path')
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true })

const bool = (value, fallback) => {
  if (value === undefined || value === '') return fallback
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase())
}

const num = (value, fallback) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

module.exports = {
  port: num(process.env.PORT, 3001),
  host: process.env.HOST || '0.0.0.0',

  simulationMode: bool(process.env.SIMULATION_MODE, true),
  /** Real MQTT traffic pauses the simulator for this long (ms). */
  hardwareGraceMs: num(process.env.HARDWARE_GRACE_MS, 15000),
  simulatorHz: num(process.env.SIMULATOR_HZ, 2),

  mqtt: {
    url: process.env.MQTT_URL || 'mqtt://localhost:1883',
    enabled: bool(process.env.MQTT_ENABLED, true),
    username: process.env.MQTT_USERNAME || undefined,
    password: process.env.MQTT_PASSWORD || undefined,
    topic: 'helios/#',
    reconnectMs: num(process.env.MQTT_RECONNECT_MS, 5000),
  },

  influx: {
    url: process.env.INFLUX_URL || 'http://localhost:8086',
    token: process.env.INFLUX_TOKEN || 'helios-super-token',
    org: process.env.INFLUX_ORG || 'helios',
    bucket: process.env.INFLUX_BUCKET || 'telemetry',
    enabled: bool(process.env.INFLUX_ENABLED, true),
  },

  ollama: {
    url: (process.env.OLLAMA_URL || 'http://localhost:11434').replace(/\/$/, ''),
    model: process.env.OLLAMA_MODEL || 'llama3.1:8b',
    timeoutMs: num(process.env.OLLAMA_TIMEOUT_MS, 45000),
  },

  cors: {
    origins: (process.env.CORS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  },
}

'use strict'

/**
 * InfluxDB 2.x bridge. Optional by design: every read falls back to the
 * in-memory ring buffer, so a missing container only produces one warning.
 */

const { InfluxDB } = require('@influxdata/influxdb-client')
const config = require('./config')
const state = require('./state')

const FIELD_BY_NODE = { solar: 'power', battery: 'soc', load: 'power', grid: 'power' }
const NUMERIC_FIELDS = {
  solar: ['voltage', 'current', 'power', 'irradiance', 'temperature', 'mppt_duty'],
  battery: ['voltage', 'current', 'power', 'soc', 'temperature', 'health'],
  load: ['voltage', 'current', 'power', 'essential_power', 'nonessential_power'],
  grid: ['voltage', 'current', 'power', 'tariff'],
}

let influx = null
let writeApi = null
let available = false
let warned = false
let probeTimer = null
let lastProbeAt = 0
let lastError = null

function init() {
  if (!config.influx.enabled) {
    available = false
    state.setConnection('influx', false)
    console.log('[influx] disabled via INFLUX_ENABLED=false')
    return
  }

  try {
    influx = new InfluxDB({ url: config.influx.url, token: config.influx.token, timeout: 8000 })
    writeApi = influx.getWriteApi(config.influx.org, config.influx.bucket, 'ms', {
      flushInterval: 5000,
      maxRetries: 0,
      writeOptions: { precision: 'ms' },
    })
    // Queued writes must never surface as unhandled rejections.
    if (typeof writeApi.on === 'function') {
      writeApi.on('error', () => {})
    }
  } catch (error) {
    console.warn('[influx] could not initialise client:', error.message)
    return
  }

  probe()
  probeTimer = setInterval(probe, 30000)
  if (probeTimer.unref) probeTimer.unref()
}

async function probe() {
  if (!influx) return
  lastProbeAt = Date.now()
  try {
    const response = await fetch(`${config.influx.url}/health`, {
      signal: AbortSignal.timeout(3000),
    })
    const body = await response.json().catch(() => ({}))
    const ok = response.ok
    if (ok && !available) {
      console.log(`[influx] connected to ${config.influx.url} (bucket "${config.influx.bucket}")`)
      state.addEvent({
        type: 'system',
        severity: 'info',
        message: `InfluxDB online — archiving telemetry to bucket "${config.influx.bucket}".`,
        actor: 'influx',
      })
    }
    available = ok && body.status !== 'fail'
    lastError = available ? null : `Health check returned ${response.status}.`
    state.setConnection('influx', available)
    warned = false
  } catch (error) {
    available = false
    lastError =
      error.name === 'TimeoutError' ? 'Health check timed out.' : `Not reachable at ${config.influx.url}.`
    state.setConnection('influx', false)
    if (!warned) {
      warned = true
      console.warn(
        `[influx] not reachable at ${config.influx.url} (${error.name === 'TimeoutError' ? 'timeout' : error.message}). ` +
          'History will be served from the in-memory buffer.',
      )
    }
  }
}

function write(node, data) {
  if (!available || !writeApi || !data) return
  const fields = NUMERIC_FIELDS[node]
  if (!fields) return
  try {
    const point = writeApi
      .getPoint(node)
      .timestamp(new Date(data.timestamp || Date.now()))
      .tag('source', data.__source || 'gateway')

    let wrote = false
    for (const field of fields) {
      const value = Number(data[field])
      if (Number.isFinite(value)) {
        point.floatField(field, value)
        wrote = true
      }
    }
    if (wrote) writeApi.writePoint(point)
  } catch {
    /* drop the point, keep streaming */
  }
}

/**
 * Query InfluxDB with Flux for a node/range. Returns null when unavailable so
 * the caller can fall back to the ring buffer.
 */
async function queryHistory(node, rangeMs) {
  if (!available || !influx) return null
  const field = FIELD_BY_NODE[node]
  if (!field) return null

  const every =
    rangeMs <= 3600000 ? '5s' : rangeMs <= 6 * 3600000 ? '30s' : rangeMs <= 24 * 3600000 ? '2m' : '30m'

  const flux = `
from(bucket: "${config.influx.bucket}")
  |> range(start: -${Math.round(rangeMs / 1000)}s)
  |> filter(fn: (r) => r._measurement == "${node}" and r._field == "${field}")
  |> aggregateWindow(every: ${every}, fn: mean, createEmpty: false)
  |> keep(columns: ["_time", "_value"])
  |> sort(columns: ["_time"])
`

  try {
    const rows = await influx.getQueryApi(config.influx.org).collectRows(flux)
    const points = rows
      .map((row) => ({ t: new Date(row._time).getTime(), v: Number(row._value) }))
      .filter((point) => Number.isFinite(point.v) && Number.isFinite(point.t))
    return points.length ? points : null
  } catch (error) {
    console.warn(`[influx] query failed (${error.message}) — falling back to memory`)
    return null
  }
}

function isAvailable() {
  return available
}

function status() {
  return {
    enabled: Boolean(config.influx.enabled),
    url: config.influx.url,
    org: config.influx.org,
    bucket: config.influx.bucket,
    available,
    lastProbeAt: lastProbeAt ? new Date(lastProbeAt).toISOString() : null,
    lastError,
  }
}

/** Tear the client down and rebuild it from the live config. */
function reconfigure() {
  close()
  influx = null
  writeApi = null
  available = false
  warned = false
  lastError = null
  state.setConnection('influx', false)
  init()
  return status()
}

/** One-shot health + token + bucket test against a candidate configuration. */
async function test(target) {
  const url = String(target?.url || '').replace(/\/+$/, '')
  if (!url) return { ok: false, level: 'error', detail: 'No InfluxDB URL set.' }

  const started = Date.now()
  const elapsed = () => Date.now() - started

  try {
    const health = await fetch(`${url}/health`, { signal: AbortSignal.timeout(4000) })
    const body = await health.json().catch(() => ({}))
    if (!health.ok || body.status === 'fail') {
      return { ok: false, level: 'error', detail: `Health endpoint returned ${health.status}.`, ms: elapsed() }
    }

    if (target.token) {
      const headers = { authorization: `Token ${target.token}` }
      const query = target.org ? `?org=${encodeURIComponent(target.org)}` : ''
      const buckets = await fetch(`${url}/api/v2/buckets${query}`, {
        headers,
        signal: AbortSignal.timeout(4000),
      }).catch(() => null)

      if (buckets && !buckets.ok) {
        return {
          ok: false,
          level: 'warn',
          detail: `Reachable, but the token was rejected (${buckets.status}). History would not be written.`,
          ms: elapsed(),
        }
      }

      if (buckets) {
        const list = await buckets.json().catch(() => ({ buckets: [] }))
        const names = (list.buckets || []).map((entry) => entry.name).filter(Boolean)
        if (target.bucket && names.length && !names.includes(target.bucket)) {
          return {
            ok: true,
            level: 'warn',
            detail: `Reachable, but bucket "${target.bucket}" was not found. History falls back to memory.`,
            ms: elapsed(),
          }
        }
      }
    }

    const version = body.version ? ` v${body.version}` : ''
    return { ok: true, level: 'ok', detail: `InfluxDB${version} reachable and authorised.`, ms: elapsed() }
  } catch (error) {
    return {
      ok: false,
      level: 'error',
      detail: error.name === 'TimeoutError' ? 'No response within 4 s.' : `Not reachable at ${url}.`,
      ms: elapsed(),
    }
  }
}

function close() {
  if (probeTimer) clearInterval(probeTimer)
  if (writeApi) {
    try {
      writeApi.close().catch(() => {})
    } catch {
      /* ignore */
    }
  }
}

module.exports = { init, write, queryHistory, isAvailable, status, reconfigure, test, close, FIELD_BY_NODE }

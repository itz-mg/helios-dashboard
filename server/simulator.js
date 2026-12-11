'use strict'

/**
 * HELIOS live microgrid simulator.
 *
 * Runs a physically plausible 12 V DC microgrid at `SIMULATOR_HZ` (2 Hz) so the
 * dashboard, charts and chatbot are useful with no hardware attached:
 *
 *   100 Wp panel -> MPPT charge controller -> 12 V DC bus
 *   12 V 7 Ah AGM battery (84 Wh)          -> battery shed
 *   essential + non-essential load banks   -> load house
 *   230 V AC grid tie                      -> grid substation
 *
 * Sign conventions match the MQTT contracts in the README:
 *   battery.power  positive = discharging, negative = charging
 *   grid.power     positive = importing,   negative = exporting
 */

const config = require('./config')
const state = require('./state')

const ARRAY_WP = 100
const BATTERY_WH = 84
const ESSENTIAL_BASE_W = 26
const NONESSENTIAL_BASE_W = 18

/** Demo scenarios: the four buttons on the dashboard. */
const SCENARIOS = {
  NORMAL: {
    label: 'Normal',
    action: 'sunny',
    scene: 'sunny',
    targetSoc: 90,
    savings: 34,
    nextAction: 'charge',
    health: 92,
  },
  STORM_PREP: {
    label: 'Storm prep',
    action: 'storm',
    scene: 'storm',
    targetSoc: 95,
    savings: 41,
    nextAction: 'precharge',
    health: 88,
  },
  ISLAND: {
    label: 'Island',
    action: 'outage',
    scene: 'outage',
    targetSoc: 45,
    savings: 62,
    nextAction: 'discharge',
    health: 79,
  },
  PEAK_SHIFT: {
    label: 'Peak shift',
    action: 'peak',
    scene: 'peak',
    targetSoc: 60,
    savings: 57,
    nextAction: 'discharge',
    health: 84,
  },
}

/** Maps dashboard button actions and MQTT mode strings onto scenarios. */
const ACTION_TO_MODE = {
  sunny: 'NORMAL',
  normal: 'NORMAL',
  storm: 'STORM_PREP',
  storm_prep: 'STORM_PREP',
  outage: 'ISLAND',
  island: 'ISLAND',
  peak: 'PEAK_SHIFT',
  peak_shift: 'PEAK_SHIFT',
}

const clamp = (value, low, high) => Math.min(high, Math.max(low, value))
const round = (value, digits = 2) => Number(Number(value).toFixed(digits))
const jitter = (amount) => (Math.random() - 0.5) * 2 * amount
const lerp = (from, to, amount) => from + (to - from) * amount

const sim = {
  running: false,
  timer: null,
  mode: 'NORMAL',
  soc: 46,
  irradiance: 0,
  solarPower: 0,
  panelTemp: 27,
  loadPower: 0,
  batteryPower: 0,
  batteryVoltage: 12.4,
  gridPower: 0,
  gridVoltage: 230,
  relays: { essential: true, nonessential: true },
  batteryRelay: 'CLOSED',
  mppt: true,
  weatherPhase: 0.22,
  weather: { condition: 'clear', cloudCover: 12, rainIntensity: 0, temperature: 24, isDay: true, label: 'Sunny' },
  lastHardwareAt: 0,
  lastTickAt: Date.now(),
  paused: false,
}

/* --------------------------------------------------------------- sun & load */

/** Clear-sky irradiance for a given moment, 0 at night, ~900 W/m² at noon. */
function solarCurve(date = new Date()) {
  const hours = date.getHours() + date.getMinutes() / 60
  const sunrise = 6.2
  const sunset = 18.4
  if (hours <= sunrise || hours >= sunset) return 0
  return Math.max(0, 950 * Math.sin((Math.PI * (hours - sunrise)) / (sunset - sunrise)))
}

/**
 * The sky the dashboard shows. HELIOS predicts the weather 48 h ahead, and
 * the overview background lives in it — like the iPhone weather app. The
 * condition drifts slowly on its own (a random walk through clear -> partly
 * cloudy -> cloudy -> rain) and the demo scenarios force it: Storm brings a
 * storm, Peak shift and Sunny clear the sky, Island keeps whatever the sky
 * was doing. After a storm the sky clears gradually again.
 */
const WEATHER = {
  clear: { label: 'Sunny', cloudCover: 12, rain: 0 },
  partly: { label: 'Partly cloudy', cloudCover: 38, rain: 0 },
  cloudy: { label: 'Cloudy', cloudCover: 78, rain: 0 },
  rain: { label: 'Rainy', cloudCover: 96, rain: 0.55 },
  storm: { label: 'Stormy', cloudCover: 100, rain: 0.9 },
  snow: { label: 'Snowy', cloudCover: 96, rain: 0.4 },
  night: { label: 'Clear night', cloudCover: 8, rain: 0 },
}

function weatherFromPhase(phase) {
  if (phase < 0.45) return 'clear'
  if (phase < 0.65) return 'partly'
  if (phase < 0.85) return 'cloudy'
  return 'rain'
}

/**
 * Scenario-driven irradiance. The demo must show ~850 W/m² on "Sunny" whatever
 * the local hour is, so the sun level follows the scenario rather than the clock;
 * two slow sine waves keep the live charts breathing.
 */
const SCENARIO_IRRADIANCE = { NORMAL: 855, STORM_PREP: 150, ISLAND: 780, PEAK_SHIFT: 820 }

function scenarioIrradiance(mode, atMs = Date.now()) {
  const base = SCENARIO_IRRADIANCE[mode] ?? SCENARIO_IRRADIANCE.NORMAL
  const wave = 1 + 0.12 * Math.sin(atMs / (37 * 60 * 1000)) + 0.05 * Math.sin(atMs / (11 * 60 * 1000))
  return Math.max(0, base * wave)
}

/** Household demand shape: quiet at night, peaks at breakfast and evening. */
function loadShape(date = new Date()) {
  const hours = date.getHours() + date.getMinutes() / 60
  const morning = Math.exp(-((hours - 7.5) ** 2) / 3)
  const evening = Math.exp(-((hours - 19) ** 2) / 5)
  return 0.55 + 0.35 * morning + 0.6 * evening
}

function tariffAt(date = new Date()) {
  const hours = date.getHours()
  if (hours >= 17 && hours < 21) return 0.25 // evening peak tariff
  if (hours >= 7 && hours < 17) return 0.12
  return 0.08 // cheap overnight
}

function hardwareActive() {
  return Date.now() - sim.lastHardwareAt < config.hardwareGraceMs
}

/** Called by the MQTT client whenever a real telemetry packet arrives. */
function noteHardwareMessage() {
  sim.lastHardwareAt = Date.now()
  if (!sim.paused) {
    sim.paused = true
    state.addEvent({
      type: 'system',
      severity: 'info',
      message: 'Real hardware telemetry detected — simulator paused, live MQTT data is driving the dashboard.',
      actor: 'gateway',
    })
  }
}

/* -------------------------------------------------------------- forecaster */

/** Next `hours` hourly solar output in W. */
function solarForecast(hours = 48, date = new Date()) {
  const out = []
  for (let index = 1; index <= hours; index += 1) {
    const at = new Date(date.getTime() + index * 3600 * 1000)
    const irradiance = scenarioIrradiance(sim.mode, at.getTime())
    out.push(round(ARRAY_WP * (irradiance / 1000) * 0.92, 1))
  }
  return out
}

function loadForecast(hours = 48, date = new Date()) {
  const out = []
  for (let index = 1; index <= hours; index += 1) {
    const at = new Date(date.getTime() + index * 3600 * 1000)
    out.push(round((ESSENTIAL_BASE_W + NONESSENTIAL_BASE_W) * loadShape(at), 1))
  }
  return out
}

function priceForecast(hours = 48, date = new Date()) {
  const out = []
  for (let index = 1; index <= hours; index += 1) {
    out.push(tariffAt(new Date(date.getTime() + index * 3600 * 1000)))
  }
  return out
}

/* -------------------------------------------------------------------- tick */

function tick() {
  const now = Date.now()
  const dtMs = clamp(now - sim.lastTickAt, 50, 5000)
  sim.lastTickAt = now

  const realHardware = hardwareActive()
  if (realHardware) {
    sim.paused = true
    return
  }
  if (sim.paused) {
    sim.paused = false
    state.addEvent({
      type: 'system',
      severity: 'info',
      message: 'Hardware telemetry stopped — simulation resumed.',
      actor: 'gateway',
    })
  }

  const scenario = SCENARIOS[sim.mode] ?? SCENARIOS.NORMAL
  const clock = new Date(now)

  /* ----- solar --------------------------------------------------------- */
  const targetIrradiance = scenarioIrradiance(sim.mode, now)
  sim.irradiance = lerp(sim.irradiance, targetIrradiance, 0.08)

  /* ----- weather ------------------------------------------------------- */
  // The sky drifts on its own; the scenarios steer it. Sunny and Peak
  // clear the sky, Storm brings a storm, Island keeps the sky it had.
  sim.weatherPhase = clamp(sim.weatherPhase + (Math.random() - 0.5) * 0.004, 0, 1)
  let weatherCondition = weatherFromPhase(sim.weatherPhase)
  if (sim.mode === 'STORM_PREP') {
    weatherCondition = 'storm'
    sim.weatherPhase = Math.max(sim.weatherPhase, 0.92)
  } else if (sim.mode === 'PEAK_SHIFT') {
    weatherCondition = 'clear'
    sim.weatherPhase = Math.min(sim.weatherPhase, 0.2)
  }
  const weatherSpec = WEATHER[weatherCondition]
  const isDay = sim.irradiance > 50
  sim.weather.condition = !isDay && weatherCondition !== 'storm' ? 'night' : weatherCondition
  sim.weather.cloudCover = round(lerp(sim.weather.cloudCover, weatherSpec.cloudCover, 0.02), 1)
  sim.weather.rainIntensity = round(lerp(sim.weather.rainIntensity, weatherSpec.rain, 0.02), 2)
  sim.weather.isDay = isDay
  sim.weather.temperature = round(
    24 - sim.weather.cloudCover * 0.06 - sim.weather.rainIntensity * 4 + jitter(0.3),
    1,
  )
  sim.weather.label = !isDay
    ? sim.weather.rainIntensity > 0.3
      ? 'Rainy night'
      : weatherCondition === 'storm'
        ? 'Stormy night'
        : 'Clear night'
    : weatherSpec.label

  const derating = 1 - Math.max(0, sim.panelTemp - 25) * 0.004
  const solarTarget = (ARRAY_WP * (sim.irradiance / 1000)) * 0.92 * derating * (sim.mppt ? 1 : 0.5)
  sim.solarPower = lerp(sim.solarPower, Math.max(0, solarTarget), 0.25)
  sim.panelTemp = lerp(sim.panelTemp, 22 + sim.irradiance / 42 + jitter(0.6), 0.05)

  const solarVoltage = sim.solarPower > 0.6
    ? round(clamp(14.2 + (sim.irradiance / 1000) * 4.4 + jitter(0.08), 12.9, 21.5), 2)
    : round(clamp(12.4 + jitter(0.1), 12.1, 12.9), 2)
  const solarCurrent = solarVoltage > 0 ? sim.solarPower / solarVoltage : 0

  /* ----- load ---------------------------------------------------------- */
  const shape = loadShape(clock)
  const essentialOn = sim.relays.essential
  const nonessentialOn = sim.relays.nonessential
  const essentialW = essentialOn ? Math.max(0, ESSENTIAL_BASE_W * shape + jitter(1.2)) : 0
  const nonessentialW = nonessentialOn ? Math.max(0, NONESSENTIAL_BASE_W * shape + jitter(2.2)) : 0
  sim.loadPower = lerp(sim.loadPower, essentialW + nonessentialW, 0.3)

  const loadVoltage = round(clamp(12.85 - sim.loadPower / 260 + jitter(0.04), 11.6, 13.4), 2)
  const loadCurrent = loadVoltage > 0 ? sim.loadPower / loadVoltage : 0

  /* ----- battery ------------------------------------------------------- */
  const solarW = sim.solarPower
  const loadW = sim.loadPower
  const surplus = solarW - loadW
  let batteryTarget = 0

  switch (sim.mode) {
    case 'STORM_PREP': {
      // The AI pre-charges from the grid up to 95 % before the storm lands.
      if (sim.soc < scenario.targetSoc) {
        batteryTarget = -Math.min(60, 18 + (scenario.targetSoc - sim.soc) * 1.8)
      } else if (surplus > 0) {
        batteryTarget = -Math.min(12, surplus)
      } else {
        batteryTarget = 0
      }
      break
    }
    case 'ISLAND': {
      // No grid: the battery carries the shed essential loads, then solar tops it up.
      if (surplus < 0) {
        batteryTarget = Math.min(-surplus, sim.soc > 6 ? 90 : 0)
      } else {
        batteryTarget = -Math.min(surplus, 22)
      }
      break
    }
    case 'PEAK_SHIFT': {
      // Discharge through the expensive window to avoid buying at €0.25/kWh.
      if (surplus < 0 && sim.soc > 18 && sim.batteryRelay === 'CLOSED') {
        batteryTarget = Math.min(-surplus, 70)
      } else if (surplus > 0) {
        batteryTarget = -Math.min(surplus, 26)
      } else {
        batteryTarget = 0
      }
      break
    }
    default: {
      // NORMAL: absorb surplus, otherwise let the grid carry the deficit.
      if (sim.soc >= 97 || sim.batteryRelay === 'OPEN') batteryTarget = 0
      else if (surplus > 0) batteryTarget = -Math.min(surplus, 48)
      else batteryTarget = 0
    }
  }

  if (sim.batteryRelay === 'OPEN') batteryTarget = 0
  sim.batteryPower = lerp(sim.batteryPower, batteryTarget, 0.2)
  sim.soc = clamp(sim.soc - (sim.batteryPower * (dtMs / 3600000)) / BATTERY_WH * 100, 3, 100)

  sim.batteryVoltage = round(
    clamp(12.02 + 0.0122 * sim.soc + sim.batteryPower * 0.0025 + jitter(0.02), 11.4, 13.9),
    2,
  )
  const batteryCurrent = sim.batteryVoltage > 0 ? sim.batteryPower / sim.batteryVoltage : 0

  /* ----- grid ---------------------------------------------------------- */
  const gridConnected = sim.mode !== 'ISLAND'
  let gridPower = 0
  if (gridConnected) {
    gridPower = sim.loadPower - sim.solarPower - sim.batteryPower
    if (Math.abs(gridPower) < 2) gridPower = 0
  }
  sim.gridPower = lerp(sim.gridPower, gridPower, 0.3)
  sim.gridVoltage = gridConnected ? round(230 + jitter(1.4), 1) : 0
  const gridCurrent = sim.gridVoltage > 0 ? sim.gridPower / sim.gridVoltage : 0

  /* ----- publish ------------------------------------------------------- */
  state.ingest(
    'solar',
    {
      timestamp: new Date(now).toISOString(),
      voltage: solarVoltage,
      current: round(solarCurrent, 2),
      power: round(sim.solarPower, 2),
      irradiance: Math.round(sim.irradiance),
      temperature: round(sim.panelTemp, 1),
      mppt_duty: round(clamp(sim.irradiance / 1000, 0, 0.98), 2),
      mppt_enabled: sim.mppt,
      relay_state: sim.mppt ? 'closed' : 'open',
    },
    'simulation',
  )

  state.ingest(
    'battery',
    {
      timestamp: new Date(now).toISOString(),
      voltage: sim.batteryVoltage,
      current: round(batteryCurrent, 2),
      power: round(sim.batteryVoltage * batteryCurrent, 1),
      soc: round(sim.soc, 1),
      temperature: round(23.5 + sim.batteryPower * 0.06 + jitter(0.3), 1),
      health: scenario.health,
      relay_state: sim.batteryRelay === 'OPEN' ? 'open' : 'closed',
    },
    'simulation',
  )

  state.ingest(
    'load',
    {
      timestamp: new Date(now).toISOString(),
      voltage: loadVoltage,
      current: round(loadCurrent, 2),
      power: round(loadVoltage * loadCurrent, 1),
      essential_on: essentialOn,
      nonessential_on: nonessentialOn,
      essential_power: round(essentialW, 1),
      nonessential_power: round(nonessentialW, 1),
    },
    'simulation',
  )

  state.ingest(
    'grid',
    {
      timestamp: new Date(now).toISOString(),
      voltage: sim.gridVoltage,
      current: round(gridCurrent, 2),
      power: round(sim.gridVoltage * gridCurrent, 1),
      status: !gridConnected ? 'OFFLINE' : sim.gridPower > 2 ? 'IMPORT' : sim.gridPower < -2 ? 'EXPORT' : 'IDLE',
      connected: gridConnected,
      tariff: tariffAt(clock),
    },
    'simulation',
  )

  /* ----- AI status (1 Hz is plenty) ------------------------------------ */
  if (now - (sim.lastAiAt || 0) >= 1000) {
    sim.lastAiAt = now
    const healthScore = Math.round(
      clamp(
        96 + (sim.soc - 70) * 0.08 - Math.abs(sim.gridPower) * 0.012 - (gridConnected ? 0 : 12) + jitter(1.5),
        55,
        99,
      ),
    )
    const savings = round(
      clamp(scenario.savings + (sim.soc - 55) * 0.07 + jitter(0.8), 5, 88),
      1,
    )
    state.ingestAi(
      {
        timestamp: new Date(now).toISOString(),
        mode: sim.mode,
        health_score: healthScore,
        savings_pct: savings,
        battery_target_soc: scenario.targetSoc,
        next_action: scenario.nextAction,
        led_scene: scenario.scene,
        tariff: tariffAt(clock),
        weather: { ...sim.weather },
        predictions: {
          solar_forecast: solarForecast(6, clock),
          load_forecast: loadForecast(6, clock),
          grid_prices: priceForecast(6, clock),
        },
      },
      'simulation',
    )
  }

  state.systemState.meta.counters.simulatorTicks += 1
}

/* --------------------------------------------------------------- lifecycle */

function start({ announce = true } = {}) {
  if (sim.running) return
  sim.running = true
  sim.lastTickAt = Date.now()
  const intervalMs = Math.max(100, Math.round(1000 / config.simulatorHz))
  sim.timer = setInterval(tick, intervalMs)
  if (announce) {
    state.addEvent({
      type: 'system',
      severity: 'info',
      message: `Simulation mode online — ${config.simulatorHz} Hz telemetry across solar, battery, load and grid.`,
      actor: 'simulator',
    })
  }
  tick()
}

function stop({ announce = true } = {}) {
  if (!sim.running) {
    state.setSimulationEnabled(false)
    return
  }
  sim.running = false
  if (sim.timer) clearInterval(sim.timer)
  sim.timer = null
  state.setSimulationEnabled(false)
  if (announce) {
    state.addEvent({
      type: 'system',
      severity: 'warning',
      message: 'Simulation paused — waiting for live telemetry on helios/# from the gateway.',
      actor: 'simulator',
    })
  }
}

function isRunning() {
  return sim.running
}

/** Re-arm the tick timer after the simulator frequency changes. */
function restart() {
  if (!sim.running) return false
  if (sim.timer) clearInterval(sim.timer)
  sim.timer = setInterval(tick, Math.max(100, Math.round(1000 / config.simulatorHz)))
  return true
}

function isPaused() {
  return sim.paused
}

function getMode() {
  return sim.mode
}

function setMode(mode, { actor = 'operator' } = {}) {
  const next = ACTION_TO_MODE[String(mode || '').toLowerCase()] || (SCENARIOS[mode] ? mode : null)
  if (!next) return { ok: false, error: `Unknown mode "${mode}"` }

  const previous = sim.mode
  sim.mode = next
  const scenario = SCENARIOS[next]

  // The sky follows the scenario: Sunny clears it, Storm brings a storm.
  // Island keeps the sky it had; leaving a storm, the sky clears gradually.
  if (next === 'NORMAL' || next === 'PEAK_SHIFT') sim.weatherPhase = 0.15
  if (next === 'STORM_PREP') sim.weatherPhase = 0.95

  // Mode entry policy — the AI sheds and re-arms loads automatically.
  if (next === 'ISLAND' || next === 'STORM_PREP') {
    sim.relays.nonessential = false
    sim.relays.essential = true
  } else {
    sim.relays.nonessential = true
    sim.relays.essential = true
  }
  if (next === 'STORM_PREP') sim.soc = Math.max(sim.soc, 78)

  state.ingestAi(
    {
      ...(state.systemState.ai || {}),
      timestamp: new Date().toISOString(),
      mode: next,
      battery_target_soc: scenario.targetSoc,
      next_action: scenario.nextAction,
      savings_pct: scenario.savings,
      health_score: scenario.health,
      led_scene: scenario.scene,
      predictions: {
        solar_forecast: solarForecast(6),
        load_forecast: loadForecast(6),
        grid_prices: priceForecast(6),
      },
    },
    state.systemState.meta.source === 'hardware' ? 'hardware' : 'simulation',
  )

  if (previous !== next) {
    state.addEvent({
      type: 'mode',
      severity: next === 'ISLAND' ? 'critical' : next === 'STORM_PREP' ? 'warning' : 'info',
      message: describeMode(next),
      actor,
      data: { from: previous, to: next, scene: scenario.scene },
    })
  }

  return { ok: true, mode: next, scene: scenario.scene, targetSoc: scenario.targetSoc }
}

function describeMode(mode) {
  switch (mode) {
    case 'STORM_PREP':
      return 'Storm prep engaged: grid pre-charging the battery to 95 % SOC and non-essential loads shed.'
    case 'ISLAND':
      return 'Island mode: grid lost, battery discharging into essential loads only.'
    case 'PEAK_SHIFT':
      return 'Peak shift engaged: battery discharging to avoid €0.25/kWh grid import.'
    default:
      return 'Normal operation restored: solar charging, surplus exported to the grid.'
  }
}

/**
 * Node-level control used by POST /api/nodes/:node/cmd/:action.
 * Returns the effective state so the API can report what really happened.
 */
function applyNodeCommand(node, action, value, { actor = 'operator' } = {}) {
  const normalised = String(action || '').toLowerCase()

  if (node === 'load') {
    if (normalised !== 'essential' && normalised !== 'nonessential') {
      return { ok: false, error: `Unknown load action "${action}"` }
    }
    const next = typeof value === 'boolean' ? value : normalised === 'essential' ? !sim.relays.essential : !sim.relays.nonessential
    if (sim.mode === 'ISLAND' && normalised === 'nonessential' && next) {
      return { ok: false, error: 'Non-essential loads are locked out while the grid is unavailable.', state: false }
    }
    sim.relays[normalised] = next
    state.addEvent({
      type: 'command',
      severity: 'info',
      message: `${normalised === 'essential' ? 'Essential' : 'Non-essential'} load bank switched ${next ? 'on' : 'off'}.`,
      actor,
      data: { node, action: normalised, state: next },
    })
    return { ok: true, node, action: normalised, state: next }
  }

  if (node === 'battery' && normalised === 'relay') {
    const raw = typeof value === 'string' ? value.toUpperCase() : value ? 'CLOSED' : 'OPEN'
    if (raw !== 'OPEN' && raw !== 'CLOSED') return { ok: false, error: 'Relay state must be OPEN or CLOSED.' }
    sim.batteryRelay = raw
    state.addEvent({
      type: 'command',
      severity: raw === 'OPEN' ? 'warning' : 'info',
      message: `Battery relay ${raw.toLowerCase()} — ${raw === 'OPEN' ? 'storage disconnected from the DC bus' : 'storage reconnected to the DC bus'}.`,
      actor,
      data: { node, action: 'relay', state: raw },
    })
    return { ok: true, node, action: 'relay', state: raw }
  }

  if (node === 'solar' && normalised === 'mppt') {
    const next = typeof value === 'boolean' ? value : !sim.mppt
    sim.mppt = next
    state.addEvent({
      type: 'command',
      severity: 'info',
      message: `MPPT tracking ${next ? 'enabled' : 'disabled — panel running at fixed duty cycle'}.`,
      actor,
      data: { node, action: 'mppt', state: next },
    })
    return { ok: true, node, action: 'mppt', state: next }
  }

  return { ok: false, error: `Unknown command "${action}" for node "${node}"` }
}

/* ---------------------------------------------------------- cold-start seed */

/** Synthesises the last 24 h so charts are meaningful the second the UI loads. */
function seed() {
  const now = Date.now()
  const stepMs = 2 * 60 * 1000
  const points = Math.floor((24 * 60 * 60 * 1000) / stepMs)
  const buffers = { solar: [], battery: [], load: [], grid: [] }

  let soc = 52
  let previousTs = now - points * stepMs

  for (let index = 0; index <= points; index += 1) {
    const ts = now - (points - index) * stepMs
    const at = new Date(ts)
    const dtHours = (ts - previousTs) / 3600000
    previousTs = ts

    const irradiance = scenarioIrradiance('NORMAL', ts)
    const solarW = ARRAY_WP * (irradiance / 1000) * 0.92
    const loadW = (ESSENTIAL_BASE_W + NONESSENTIAL_BASE_W) * loadShape(at)
    const surplus = solarW - loadW
    let batteryW = 0
    if (surplus > 0 && soc < 97) batteryW = -Math.min(surplus, 48)
    else if (surplus < 0 && soc > 20) batteryW = 0 // grid carries the deficit in normal mode

    soc = clamp(soc - (batteryW * dtHours) / BATTERY_WH * 100, 8, 100)
    const gridW = loadW - solarW - batteryW

    buffers.solar.push({ t: ts, v: round(solarW, 2) })
    buffers.battery.push({ t: ts, v: round(soc, 2) })
    buffers.load.push({ t: ts, v: round(loadW, 2) })
    buffers.grid.push({ t: ts, v: round(gridW, 2) })
  }

  for (const node of state.NODES) state.seedHistory(node, buffers[node])
}

function status() {
  return {
    running: sim.running,
    paused: sim.paused,
    mode: sim.mode,
    soc: round(sim.soc, 1),
    hardwareGraceMs: config.hardwareGraceMs,
    simulatorHz: config.simulatorHz,
    lastHardwareAt: sim.lastHardwareAt ? new Date(sim.lastHardwareAt).toISOString() : null,
  }
}

module.exports = {
  SCENARIOS,
  ACTION_TO_MODE,
  start,
  stop,
  isRunning,
  restart,
  isPaused,
  getMode,
  setMode,
  applyNodeCommand,
  noteHardwareMessage,
  solarCurve,
  solarForecast,
  loadForecast,
  priceForecast,
  tariffAt,
  seed,
  status,
  sim,
}

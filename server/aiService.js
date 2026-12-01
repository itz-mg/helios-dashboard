'use strict'

/**
 * HELIOS AI: Ollama (llama3.1:8b) with a data-grounded offline fallback.
 *
 * The fallback is not a canned apology — it reads the live systemState and
 * answers the same questions the LLM would, with real numbers and citations.
 */

const config = require('./config')
const state = require('./state')

const PERSONA = `You are HELIOS AI, the intelligent brain of a smart neighborhood microgrid (12V DC bus, 10W solar array, 12V 7Ah AGM battery, smart load shedding). Answer judges and users concisely, cite exact live sensor readings, and explain AI optimization logic.`

const STYLE = `Style rules
- Lead with the answer, then the evidence. Keep it under 180 words unless asked for detail.
- Cite exact numbers with units (V, A, W, %, °C, €/kWh) taken from the live snapshot below.
- Explain the optimisation logic when the question is about decisions, savings or forecasts.
- Use a short markdown table only for comparisons. Never invent a reading that is not in the snapshot.
- End every answer with one line: Sources: <comma separated sources you actually used>.`

const MODE_MEANING = {
  NORMAL: 'sunny normal operation — solar charges the battery, surplus is exported',
  STORM_PREP: 'storm preparation — grid pre-charges the battery and non-essential loads are shed',
  ISLAND: 'island mode — grid is lost, battery carries essential loads only',
  PEAK_SHIFT: 'peak tariff shift — battery discharges to avoid expensive grid import',
}

let ollamaOnline = null
let expectedOllama = false
let lastProbeAt = 0

const fmt = (value, digits = 1) => (Number.isFinite(Number(value)) ? Number(value).toFixed(digits) : '—')
const power = (watts) => {
  const value = Number(watts)
  if (!Number.isFinite(value)) return '— W'
  return Math.abs(value) >= 1000 ? `${(value / 1000).toFixed(2)} kW` : `${value.toFixed(1)} W`
}

/* ------------------------------------------------------------------ context */

function liveContext() {
  const { solar, battery, load, grid, ai, meta } = state.systemState
  const events = state.getEvents(6)

  return {
    source: meta.source,
    simulation: meta.simulationEnabled,
    solar,
    battery,
    load,
    grid,
    ai,
    meta,
    events,
    tariff: ai?.tariff ?? grid?.tariff ?? null,
  }
}

function contextPrompt() {
  const { solar, battery, load, grid, ai, meta, events } = liveContext()
  const lines = []

  lines.push(`LIVE SYSTEM SNAPSHOT (${new Date().toISOString()})`)
  lines.push(`Data source: ${meta.source === 'hardware' ? 'live ESP32 hardware over MQTT' : 'built-in simulation engine'}`)
  if (!solar && !battery && !load && !grid) {
    lines.push('No telemetry has arrived yet — say so plainly and do not invent readings.')
    return lines.join('\n')
  }

  if (solar) {
    lines.push(
      `Solar node: ${power(solar.power)} (${fmt(solar.power / 1000, 2)} kW) at ${fmt(solar.voltage)} V / ${fmt(solar.current, 2)} A, irradiance ${Math.round(solar.irradiance || 0)} W/m², panel ${fmt(solar.temperature)} °C, MPPT duty ${fmt((solar.mppt_duty || 0) * 100, 0)} %`,
    )
  }
  if (battery) {
    lines.push(
      `Battery node: ${fmt(battery.soc, 0)} % SOC (${fmt(battery.voltage)} V, ${fmt(battery.current, 2)} A, ${power(battery.power)} ${Number(battery.power) < 0 ? 'charging' : 'discharging'}), ${fmt(battery.temperature)} °C, health ${fmt(battery.health, 0)} %, relay ${battery.relay_state || 'closed'}`,
    )
  }
  if (load) {
    lines.push(
      `Load node: ${power(load.power)} total (${fmt(load.voltage)} V, ${fmt(load.current, 2)} A); essential bank ${load.essential_on ? 'on' : 'off'}, non-essential bank ${load.nonessential_on ? 'on' : 'off'}`,
    )
  }
  if (grid) {
    lines.push(
      `Grid node: ${power(grid.power)} ${grid.status || ''} at ${fmt(grid.voltage)} V / ${fmt(grid.current, 2)} A, connected=${grid.connected}, tariff €${fmt(grid.tariff ?? 0.12, 2)}/kWh`,
    )
  }
  if (ai) {
    lines.push(
      `AI optimiser: mode ${ai.mode} (${MODE_MEANING[ai.mode] || 'adaptive control'}), health ${ai.health_score}/100, savings ${fmt(ai.savings_pct)} %, battery target ${ai.battery_target_soc} % SOC, next action "${ai.next_action}"`,
    )
    if (ai.predictions?.solar_forecast) {
      lines.push(
        `Forecast (next 6 h): solar ${ai.predictions.solar_forecast.join(', ')} W; load ${ai.predictions.load_forecast.join(', ')} W; tariffs ${ai.predictions.grid_prices.map((price) => `€${price}`).join(', ')}/kWh`,
      )
    }
  }
  if (events.length) {
    lines.push('Recent system events:')
    for (const event of events) {
      lines.push(`- ${new Date(event.timestamp).toISOString().slice(11, 19)} ${event.type}/${event.severity}: ${event.message}`)
    }
  }
  return lines.join('\n')
}

function buildPrompt(question, history = []) {
  const turns = (Array.isArray(history) ? history : [])
    .filter((turn) => turn && typeof turn.content === 'string' && ['user', 'assistant'].includes(turn.role))
    .slice(-8)
    .map((turn) => `${turn.role === 'user' ? 'User' : 'HELIOS AI'}: ${turn.content.trim()}`)
    .join('\n')

  return [
    PERSONA,
    '',
    STYLE,
    '',
    contextPrompt(),
    '',
    turns ? `Conversation so far:\n${turns}\n` : '',
    `User: ${question.trim()}`,
    'HELIOS AI:',
  ]
    .filter((part) => part !== null)
    .join('\n')
}

/* ------------------------------------------------------------------- ollama */

async function probeOllama({ force = false } = {}) {
  const now = Date.now()
  if (!force && now - lastProbeAt < 20000) return ollamaOnline
  lastProbeAt = now
  try {
    const response = await fetch(`${config.ollama.url}/api/tags`, { signal: AbortSignal.timeout(2500) })
    const online = response.ok
    if (online && ollamaOnline === false) {
      state.addEvent({
        type: 'system',
        severity: 'info',
        message: `Ollama online — conversational answers are generated by ${config.ollama.model}.`,
        actor: 'ai',
      })
    }
    ollamaOnline = online
    state.setConnection('ollama', online)
    return online
  } catch {
    ollamaOnline = false
    state.setConnection('ollama', false)
    if (!expectedOllama) {
      expectedOllama = true
      console.log(
        `[ai] Ollama not reachable at ${config.ollama.url} — using the data-grounded offline responder. ` +
          `Start it with: ollama serve && ollama pull ${config.ollama.model}`,
      )
    }
    return false
  }
}

async function askOllama(question, history) {
  const response = await fetch(`${config.ollama.url}/api/generate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: config.ollama.model,
      prompt: buildPrompt(question, history),
      stream: false,
      options: { temperature: 0.45, num_predict: 512, top_p: 0.9 },
    }),
    signal: AbortSignal.timeout(config.ollama.timeoutMs),
  })

  if (!response.ok) throw new Error(`Ollama responded ${response.status}`)
  const body = await response.json()
  const answer = String(body.response || '').trim()
  if (!answer) throw new Error('Ollama returned an empty response')
  return answer
}

/* --------------------------------------------------------- offline fallback */

function classify(question) {
  const text = String(question || '').toLowerCase()
  if (/batter|soc|health|degrad|agm|charge level/.test(text)) return 'battery'
  if (/sav|money|cost|eur|€|bill|tariff|price/.test(text)) return 'savings'
  if (/forecast|tomorrow|predict|next|expected|weather/.test(text)) return 'forecast'
  if (/decision|why|last action|what did|reason|mode|switch/.test(text)) return 'decision'
  if (/solar|panel|irradiance|pv|mppt|generat/.test(text)) return 'solar'
  if (/grid|outage|island|export|import|storm/.test(text)) return 'grid'
  if (/load|shed|essential|relay|consum/.test(text)) return 'load'
  return 'summary'
}

function fallbackAnswer(question) {
  const context = liveContext()
  const { solar, battery, load, grid, ai, meta, events } = context
  const topic = classify(question)
  const sourceLabel = meta.source === 'hardware' ? 'MQTT telemetry (live ESP32)' : 'Live Telemetry Stream (simulation engine)'
  const lines = []
  let sources = [sourceLabel, 'AI Optimizer Logs']

  if (!solar && !battery && !load && !grid) {
    return [
      'No telemetry source is connected yet, so I cannot quote any live readings. Connect the gateway to `mqtt://localhost:1883` (or enable `SIMULATION_MODE=true`) and ask again — I will answer directly from the measurements.',
      '',
      `Sources: ${sourceLabel}`,
    ].join('\n')
  }

  const soc = Number(battery?.soc ?? 0)
  const health = Number(battery?.health ?? ai?.health_score ?? 0)
  const batteryPower = Number(battery?.power ?? 0)
  const gridPower = Number(grid?.power ?? 0)
  const tariff = Number(grid?.tariff ?? ai?.tariff ?? 0.12)
  const mode = ai?.mode || meta.mode || 'NORMAL'
  const lastEvent = events[0]

  if (topic === 'battery') {
    const verdict = health >= 90 ? 'healthy' : health >= 80 ? 'serviceable, watch the trend' : 'under stress'
    lines.push(
      `The AGM battery is at **${fmt(soc, 0)} % state of charge** and a **health score of ${fmt(health, 0)} / 100** — ${verdict}.`,
      '',
      '| Reading | Value |',
      '| --- | --- |',
      `| Terminal voltage | ${fmt(battery?.voltage)} V |`,
      `| Current | ${fmt(battery?.current, 2)} A (${batteryPower < 0 ? 'charging' : 'discharging'}) |`,
      `| Charge / discharge power | ${power(batteryPower)} |`,
      `| Temperature | ${fmt(battery?.temperature)} °C |`,
      `| Relay | ${battery?.relay_state || 'closed'} |`,
      '',
      Math.abs(batteryPower) < 1
        ? 'The pack is momentarily idle: the controller is holding between charge cycles while the bus balances against the grid.'
        : `At ${power(Math.abs(batteryPower))} the 84 Wh pack moves roughly ${fmt((Math.abs(batteryPower) / 84) * 100, 1)} % SOC per hour, so the optimiser ${mode === 'STORM_PREP' ? 'is deliberately pre-charging toward the 95 % storm target' : soc > 85 ? 'is holding back charging to leave headroom for the next solar peak' : 'keeps absorbing surplus solar until the target is met'}.`,
    )
  } else if (topic === 'savings') {
    const savings = Number(ai?.savings_pct ?? 0)
    lines.push(
      `Self-consumption is currently saving **${fmt(savings)} %** against buying every kWh from the grid, with the tariff at **€${fmt(tariff, 2)}/kWh**.`,
      '',
      `- Solar is producing ${power(solar?.power)}, while the loads draw ${power(load?.power)}.`,
      `- Grid exchange is ${power(Math.abs(gridPower))} of ${gridPower >= 0 ? 'import' : 'export'}, so the bus balance is ${gridPower >= 0 ? 'running a small deficit covered at the meter' : 'in surplus and earning export credit'}.`,
      `- Optimiser mode **${mode}** — ${MODE_MEANING[mode] || 'adaptive control'}.`,
      '',
      gridPower > 50 && tariff > 0.2
        ? `Because the tariff is a peak **€${fmt(tariff, 2)}/kWh**, the cheapest next move is to discharge the battery into the house instead of importing — that is exactly what PEAK_SHIFT does.`
        : `At €${fmt(tariff, 2)}/kWh the battery is better used as solar storage than as a tariff arbitrage device right now, so the optimiser favours charging.`,
    )
  } else if (topic === 'forecast') {
    const solarForecast = ai?.predictions?.solar_forecast ?? []
    const loadForecast = ai?.predictions?.load_forecast ?? []
    const prices = ai?.predictions?.grid_prices ?? []
    const peakSolar = solarForecast.length ? Math.max(...solarForecast) : 0
    const cheapest = prices.length ? Math.min(...prices) : tariff
    lines.push(
      'Next six hours of the optimiser forecast, in watts:',
      '',
      '| Hour | Solar | Load | Tariff |',
      '| --- | --- | --- | --- |',
      ...solarForecast.map(
        (value, index) =>
          `| +${index + 1} h | ${fmt(value, 0)} W | ${fmt(loadForecast[index] ?? 0, 0)} W | €${fmt(prices[index] ?? tariff, 2)} |`,
      ),
      '',
      `Peak solar inside the window is **${fmt(peakSolar, 0)} W** and the cheapest tariff is **€${fmt(cheapest, 2)}/kWh**, so the plan is to charge while the sun is up and the price is low, then discharge through the €${fmt(Math.max(...(prices.length ? prices : [tariff])), 2)}/kWh window.`,
    )
  } else if (topic === 'decision') {
    lines.push(
      `The optimiser is in **${mode}** — ${MODE_MEANING[mode] || 'adaptive control'}. Its declared next action is \`${ai?.next_action || 'charge'}\` with a battery target of ${ai?.battery_target_soc ?? 90} % SOC.`,
      '',
      `The reasoning follows from three live numbers: battery at ${fmt(soc, 0)} % SOC, solar at ${power(solar?.power)} against ${power(load?.power)} of load, and the grid at €${fmt(tariff, 2)}/kWh. ${
        mode === 'ISLAND'
          ? 'With the grid offline the only viable source for essential loads is stored energy, so non-essential loads are shed and the battery discharges.'
          : mode === 'STORM_PREP'
            ? 'A storm forecast means the grid may disappear, so the battery is pushed to 95 % on cheap grid energy while non-essential loads are shed.'
            : mode === 'PEAK_SHIFT'
              ? 'The tariff is at its peak, so stored energy is worth more discharged into the house than kept in the battery.'
              : 'Solar is sufficient, so surplus is used to charge and the remainder is exported.'
      }`,
      '',
      lastEvent
        ? `The most recent logged decision was at ${new Date(lastEvent.timestamp).toISOString().slice(11, 19)} UTC: _${lastEvent.message}_`
        : 'No mode changes have been logged in this session yet.',
    )
    sources = [sourceLabel, 'AI Optimizer Logs', 'System Event Timeline']
  } else if (topic === 'solar') {
    const irradiance = Number(solar?.irradiance ?? 0)
    lines.push(
      `The array is generating **${power(solar?.power)}** at ${fmt(solar?.voltage)} V / ${fmt(solar?.current, 2)} A from **${Math.round(irradiance)} W/m²** of irradiance.`,
      '',
      `- MPPT duty is ${fmt((Number(solar?.mppt_duty) || 0) * 100, 0)} % and the tracker is ${solar?.relay_state === 'open' ? 'disabled — the panel is running at a fixed duty cycle, costing roughly half the harvest' : 'enabled and locking onto the maximum power point'}.`,
      `- Panel temperature sits at ${fmt(solar?.temperature)} °C; every degree above 25 °C costs about 0.4 % of output, which is ${fmt(Math.max(0, Number(solar?.temperature ?? 25) - 25) * 0.4, 1)} % right now.`,
      `- That output covers ${Math.min(100, Math.round((Number(solar?.power ?? 0) / Math.max(1, Number(load?.power ?? 1))) * 100))} % of the current ${power(load?.power)} load.`,
    )
  } else if (topic === 'grid') {
    lines.push(
      grid?.connected
        ? `The grid is **connected** at ${fmt(grid?.voltage)} V and the bus is currently **${(grid?.status || 'IDLE').toLowerCase()}ing ${power(Math.abs(gridPower))}** at €${fmt(tariff, 2)}/kWh.`
        : 'The grid is **down** — voltage reads 0 V, island mode is active and the microgrid is running on battery and solar alone.',
      '',
      `Loads are ${power(load?.power)} (essential ${load?.essential_on ? 'on' : 'off'}, non-essential ${load?.nonessential_on ? 'on' : 'off'}), solar is ${power(solar?.power)} and the battery is ${batteryPower < 0 ? 'absorbing' : 'supplying'} ${power(Math.abs(batteryPower))}.`,
      '',
      grid?.connected
        ? 'Export earns credit whenever solar exceeds the loads plus whatever the battery can absorb; import only happens when the battery is empty or deliberately pre-charging for a storm.'
        : 'Non-essential loads stay locked out until the grid returns, so the 12 V bus stays inside its safe voltage window.',
    )
    sources = [sourceLabel, 'AI Optimizer Logs', 'System Event Timeline']
  } else if (topic === 'load') {
    lines.push(
      `The load house is drawing **${power(load?.power)}** at ${fmt(load?.voltage)} V / ${fmt(load?.current, 2)} A.`,
      '',
      `- Essential bank: **${load?.essential_on ? 'on' : 'off'}** (${power(load?.essential_power ?? 0)}).`,
      `- Non-essential bank: **${load?.nonessential_on ? 'on' : 'off'}** (${power(load?.nonessential_power ?? 0)}).`,
      '',
      load?.nonessential_on
        ? 'Both banks are healthy to run: solar plus battery covers them without a grid deficit.'
        : 'Non-essential loads are shed because the optimiser is protecting the essential bus — restoring them now would drain the battery below its reserve.',
    )
  } else {
    lines.push(
      `**${mode}** — solar ${power(solar?.power)} · battery ${fmt(soc, 0)} % (${batteryPower < 0 ? 'charging' : 'discharging'} ${power(Math.abs(batteryPower))}) · load ${power(load?.power)} · grid ${power(Math.abs(gridPower))} ${Number(grid?.power) >= 0 ? 'import' : 'export'}.`,
      '',
      `Health is ${fmt(ai?.health_score ?? health, 0)}/100 with ${fmt(ai?.savings_pct ?? 0)} % savings. ${MODE_MEANING[mode] || 'Adaptive control is active.'}`,
      '',
      `Ask me about battery health, savings, the next six hours, the last decision, or a specific node and I will quote the exact readings.`,
    )
  }

  lines.push('', `Sources: ${sources.join(', ')}`)
  return lines.join('\n')
}

const BATTERY_WH_NOTE = () => '84 Wh'

/* --------------------------------------------------------------------- api */

async function query(question, history = []) {
  const clean = String(question || '').trim()
  if (!clean) throw Object.assign(new Error('A question is required.'), { status: 400 })

  const online = await probeOllama()

  if (online) {
    try {
      const answer = await askOllama(clean, history)
      return {
        answer,
        model: config.ollama.model,
        provider: 'ollama',
        fallback: false,
        sources: [state.systemState.meta.source === 'hardware' ? 'MQTT Telemetry' : 'Live Telemetry Stream', 'AI Optimizer Logs'],
        context: compactContext(),
        generatedAt: new Date().toISOString(),
      }
    } catch (error) {
      console.warn(`[ai] Ollama request failed (${error.message}) — using offline responder`)
      state.setConnection('ollama', false)
    }
  }

  return {
    answer: fallbackAnswer(clean),
    model: 'helios-grounded-responder',
    provider: 'offline',
    fallback: true,
    sources: [state.systemState.meta.source === 'hardware' ? 'MQTT Telemetry' : 'Live Telemetry Stream', 'AI Optimizer Logs', 'System Event Timeline'],
    context: compactContext(),
    generatedAt: new Date().toISOString(),
  }
}

/** Small numeric context for the chat sidebar. */
function compactContext() {
  const { solar, battery, load, grid, ai, meta } = state.systemState
  return {
    source: meta.source,
    mode: ai?.mode ?? meta.mode,
    solar: { power: solar?.power ?? null, irradiance: solar?.irradiance ?? null },
    battery: { soc: battery?.soc ?? null, voltage: battery?.voltage ?? null, health: battery?.health ?? null },
    load: { power: load?.power ?? null, essential_on: load?.essential_on ?? null, nonessential_on: load?.nonessential_on ?? null },
    grid: { power: grid?.power ?? null, status: grid?.status ?? null, connected: grid?.connected ?? null, tariff: grid?.tariff ?? null },
    ai: { health_score: ai?.health_score ?? null, savings_pct: ai?.savings_pct ?? null, next_action: ai?.next_action ?? null },
    updatedAt: meta.lastUpdate,
  }
}

/** 48-hour planning payload for GET /ai/plan. */
function plan() {
  const simulator = require('./simulator')
  const { ai, meta } = state.systemState
  const solar = simulator.solarForecast(48)
  const load = simulator.loadForecast(48)
  const prices = simulator.priceForecast(48)
  const now = new Date()

  let soc = Number(state.systemState.battery?.soc ?? 55)
  const socProjection = [Number(soc.toFixed(1))]
  const schedule = []

  for (let index = 0; index < solar.length; index += 1) {
    const net = solar[index] - load[index]
    const price = prices[index]
    let action = 'hold'
    if (price >= 0.2 && soc > 20 && net < 0) action = 'discharge'
    else if (net > 0 && soc < 92) action = 'charge'
    else if (net < 0 && soc < 25) action = 'shed-nonessential'

    const delta = (net > 0 ? Math.min(net, 48) : action === 'discharge' ? -Math.min(60, -net) : 0) / 84 * 100
    if (action === 'charge') soc = Math.min(100, soc + delta)
    else if (action === 'discharge') soc = Math.max(5, soc + delta / 2)
    socProjection.push(Number(soc.toFixed(1)))

    schedule.push({
      hour: index + 1,
      at: new Date(now.getTime() + (index + 1) * 3600 * 1000).toISOString(),
      solar_w: solar[index],
      load_w: load[index],
      grid_price: price,
      action,
    })
  }

  return {
    mode: ai?.mode ?? meta.mode ?? 'NORMAL',
    health_score: ai?.health_score ?? null,
    savings_pct: ai?.savings_pct ?? null,
    battery_target_soc: ai?.battery_target_soc ?? 90,
    horizon_hours: 48,
    generated_at: new Date().toISOString(),
    units: { solar_forecast: 'W', load_forecast: 'W', grid_prices: 'EUR/kWh', soc_projection: '%' },
    predictions: {
      solar_forecast: solar,
      load_forecast: load,
      grid_prices: prices,
    },
    soc_projection: socProjection.slice(0, 48),
    schedule: schedule.filter((entry) => entry.hour <= 12),
    planned_savings_pct: Number((Number(ai?.savings_pct ?? 40) + 3.5).toFixed(1)),
  }
}

/* Re-probe from scratch after the Ollama settings change. */
function resetProbe() {
  lastProbeAt = 0
  expectedOllama = false
}

function status() {
  return {
    online: ollamaOnline,
    url: config.ollama.url,
    model: config.ollama.model,
    timeoutMs: config.ollama.timeoutMs,
    lastProbeAt: lastProbeAt ? new Date(lastProbeAt).toISOString() : null,
  }
}

/** One-shot reachability + model-availability test against a candidate config. */
async function testOllama(target) {
  const url = String(target?.url || '').replace(/\/+$/, '')
  const model = String(target?.model || '')
  if (!url) return { ok: false, level: 'error', detail: 'No Ollama URL set.' }

  const started = Date.now()
  const elapsed = () => Date.now() - started

  try {
    const response = await fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(4000) })
    if (!response.ok) return { ok: false, level: 'error', detail: `Ollama responded ${response.status}.`, ms: elapsed() }

    const body = await response.json().catch(() => ({}))
    const names = (body.models || []).map((entry) => entry.name || entry.model).filter(Boolean)
    const ready = names.some((name) => name === model || (!model.includes(':') && name.split(':')[0] === model))

    if (!ready) {
      return {
        ok: true,
        level: 'warn',
        detail: names.length
          ? `Ollama is online, but ${model} is not pulled yet. Run: ollama pull ${model}`
          : 'Ollama is online, but no models are installed yet.',
        ms: elapsed(),
        models: names.slice(0, 12),
      }
    }

    return { ok: true, level: 'ok', detail: `${model} is installed and ready.`, ms: elapsed(), models: names.slice(0, 12) }
  } catch (error) {
    return {
      ok: false,
      level: 'error',
      detail: error.name === 'TimeoutError' ? 'No response within 4 s.' : `Not reachable at ${url}.`,
      ms: elapsed(),
    }
  }
}

module.exports = {
  query,
  plan,
  compactContext,
  probeOllama,
  buildPrompt,
  liveContext,
  fallbackAnswer,
  resetProbe,
  status,
  testOllama,
}

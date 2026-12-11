export type NodeSlug = 'solar' | 'battery' | 'load' | 'grid'

export type SolarTelemetry = {
  timestamp: string
  voltage: number
  current: number
  power: number
  irradiance: number
  temperature: number
  mppt_duty: number
  mppt_enabled?: boolean
  relay_state?: string
}

export type BatteryTelemetry = {
  timestamp: string
  voltage: number
  current: number
  power: number
  soc: number
  temperature: number
  health: number
  relay_state?: string
}

export type LoadTelemetry = {
  timestamp: string
  voltage: number
  current: number
  power: number
  essential_on: boolean
  nonessential_on: boolean
  essential_power?: number
  nonessential_power?: number
}

export type GridTelemetry = {
  timestamp: string
  voltage: number
  current: number
  power: number
  status: string
  connected: boolean
  tariff?: number
}

export type AiPredictions = {
  solar_forecast: number[]
  load_forecast: number[]
  grid_prices: number[]
}

/** The weather HELIOS is living in — it drives the overview sky. */
export type WeatherCondition = 'clear' | 'partly' | 'cloudy' | 'rain' | 'storm' | 'snow' | 'night'

export type WeatherState = {
  condition: WeatherCondition
  cloudCover: number
  rainIntensity: number
  temperature: number
  isDay: boolean
  label: string
}

export type AiStatus = {
  timestamp: string
  mode: string
  health_score: number
  savings_pct: number
  battery_target_soc: number
  next_action: string
  led_scene?: string
  tariff?: number
  weather?: WeatherState
  predictions: AiPredictions
}

export type SystemEvent = {
  id: string
  timestamp: string
  type: 'system' | 'mode' | 'command' | 'fault' | string
  severity: 'info' | 'warning' | 'critical' | string
  message: string
  actor: string
  data?: Record<string, unknown> | null
}

export type SystemMeta = {
  source: 'simulation' | 'hardware' | 'none'
  simulationEnabled: boolean
  mode: string
  connected: { mqtt: boolean; influx: boolean; ollama: boolean | null }
  lastUpdate: string | null
  lastUpdateAt: number | null
  startedAt: string
  counters: { packetsReceived: number; simulatorTicks: number }
}

export type SystemState = {
  solar: SolarTelemetry | null
  battery: BatteryTelemetry | null
  load: LoadTelemetry | null
  grid: GridTelemetry | null
  ai: AiStatus | null
  meta: SystemMeta
}

export type HistoryPoint = { t: number; v: number }

export type HistoryResponse = {
  ok: boolean
  node: NodeSlug
  range: string
  metric: string
  unit: string
  source: 'influxdb' | 'memory'
  points: HistoryPoint[]
  stats: { count: number; average: number; peak: number; min: number; energyWh: number } | null
}

export type Snapshot = {
  state: SystemState
  events: SystemEvent[]
  history: Record<NodeSlug, HistoryPoint[]>
  meta: SystemMeta
  serverTime: string
}

export type AiQueryResponse = {
  ok: boolean
  answer: string
  model: string
  provider: 'ollama' | 'offline' | string
  fallback: boolean
  sources: string[]
  generatedAt: string
  context?: {
    source: string
    mode: string
    solar: { power: number | null; irradiance: number | null }
    battery: { soc: number | null; voltage: number | null; health: number | null }
    load: { power: number | null; essential_on: boolean | null; nonessential_on: boolean | null }
    grid: { power: number | null; status: string | null; connected: boolean | null; tariff: number | null }
    ai: { health_score: number | null; savings_pct: number | null; next_action: string | null }
    updatedAt: string | null
  }
}

export type AiPlanResponse = {
  ok: boolean
  mode: string
  health_score: number | null
  savings_pct: number | null
  battery_target_soc: number
  horizon_hours: number
  generated_at: string
  units: Record<string, string>
  predictions: AiPredictions
  soc_projection: number[]
  schedule: { hour: number; at: string; solar_w: number; load_w: number; grid_price: number; action: string }[]
  planned_savings_pct: number
}

export type LiveStatus = 'connecting' | 'live' | 'polling' | 'offline'

export type HeliosSettings = {
  simulation: { startInSimulation: boolean; simulatorHz: number; hardwareGraceMs: number }
  mqtt: { enabled: boolean; url: string; username: string; password: string; reconnectMs: number }
  influx: { enabled: boolean; url: string; token: string; org: string; bucket: string }
  ollama: { url: string; model: string; timeoutMs: number }
  api: { host: string; port: number; corsOrigins: string[] }
}

export type ConnectionCheck = {
  ok?: boolean
  enabled?: boolean
  online: boolean | null
  detail: string
  url?: string
  model?: string
  bucket?: string
  org?: string
  lastError?: string | null
  lastProbeAt?: string | null
  models?: string[]
  ms?: number
  level?: 'ok' | 'warn' | 'error'
}

export type SettingsResponse = {
  ok: boolean
  settings: HeliosSettings
  defaults: HeliosSettings
  secrets: { mqttPassword: boolean; influxToken: boolean }
  checks: Record<'mqtt' | 'influx' | 'ollama', ConnectionCheck>
  runtime: {
    configFile: string
    envFile: boolean
    loadedFromFile: boolean
    restartRequired: string[]
    mqttTopic: string
    uptimeS: number
    simulation: boolean
    simulatorPaused: boolean
    source: string
    nodeCount: number
  }
  changed?: string[]
  restartRequired?: string[]
  persisted?: boolean
  message?: string
}

export type ConnectionTestResponse = {
  ok: boolean
  target: 'mqtt' | 'influx' | 'ollama'
  result: ConnectionCheck & { target: 'mqtt' | 'influx' | 'ollama' }
  testedAt: string
}

export type DemoMode = 'NORMAL' | 'STORM_PREP' | 'ISLAND' | 'PEAK_SHIFT'

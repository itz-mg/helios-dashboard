import type {
  AiPlanResponse,
  AiQueryResponse,
  AiStatus,
  ConnectionTestResponse,
  HeliosSettings,
  HistoryResponse,
  NodeSlug,
  SettingsResponse,
  Snapshot,
  SystemEvent,
  SystemState,
} from './types'

/**
 * All REST traffic goes through the Next.js proxy at /api/helios/*, so the UI
 * works whether it is opened on localhost or through a cloud preview host.
 * Set NEXT_PUBLIC_HELIOS_API_BASE to bypass the proxy and hit the backend
 * directly (useful for a LAN deployment).
 */
const BASE = process.env.NEXT_PUBLIC_HELIOS_API_BASE || '/api/helios'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers || {}) },
    cache: 'no-store',
  })

  const text = await response.text()
  let body: unknown = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = null
  }

  if (!response.ok) {
    const message =
      (body as { error?: string } | null)?.error ??
      (response.status === 503 ? 'The HELIOS backend is not reachable on port 3001.' : `Request failed (${response.status})`)
    throw new Error(message)
  }
  return body as T
}

export const api = {
  snapshot: () => request<Snapshot & { ok: boolean }>('/state'),
  live: () => request<{ ok: boolean; state: SystemState; events: SystemEvent[] }>('/live'),
  events: (limit = 50) => request<{ ok: boolean; events: SystemEvent[] }>(`/events?limit=${limit}`),
  telemetry: (node: NodeSlug) => request<{ ok: boolean; telemetry: unknown }>(`/telemetry/${node}`),
  history: (node: NodeSlug, range: string) =>
    request<HistoryResponse>(`/telemetry/${node}/history?range=${encodeURIComponent(range)}`),
  aiStatus: () => request<AiStatus & { ok: boolean }>('/ai/status'),
  aiPlan: () => request<AiPlanResponse>('/ai/plan'),
  mode: (action: string) =>
    request<{ ok: boolean; mode: string; scene: string; target_soc: number; published: Record<string, boolean> }>(
      `/ai/cmd/${action}`,
      { method: 'POST', body: JSON.stringify({ actor: 'dashboard' }) },
    ),
  nodeCommand: (node: NodeSlug, action: string, payload: Record<string, unknown>) =>
    request<{ ok: boolean; node: string; action: string; state: boolean | string; published: boolean }>(
      `/nodes/${node}/cmd/${action}`,
      { method: 'POST', body: JSON.stringify({ ...payload, actor: 'dashboard' }) },
    ),
  simulation: (enabled: boolean) =>
    request<{ ok: boolean; simulation: boolean; mode: string }>('/simulation', {
      method: 'POST',
      body: JSON.stringify({ enabled, actor: 'dashboard' }),
    }),
  settings: () => request<SettingsResponse>('/settings'),
  saveSettings: (settings: Partial<HeliosSettings>) =>
    request<SettingsResponse>('/settings', {
      method: 'PUT',
      body: JSON.stringify({ settings }),
    }),
  testSetting: (target: 'mqtt' | 'influx' | 'ollama', settings?: Partial<HeliosSettings>) =>
    request<ConnectionTestResponse>('/settings/test', {
      method: 'POST',
      body: JSON.stringify({ target, settings }),
    }),
  resetSettings: () =>
    request<SettingsResponse>('/settings/reset', {
      method: 'POST',
      body: JSON.stringify({ actor: 'dashboard' }),
    }),
  query: (question: string, history: { role: 'user' | 'assistant'; content: string }[]) =>
    request<AiQueryResponse>('/ai/query', {
      method: 'POST',
      body: JSON.stringify({ question, history }),
    }),
}

export const DEMO_MODES = [
  { action: 'sunny', mode: 'NORMAL', label: 'Sunny', hint: 'Solar charging, surplus exported' },
  { action: 'storm', mode: 'STORM_PREP', label: 'Storm', hint: 'Pre-charge to 95 %, loads shed' },
  { action: 'outage', mode: 'ISLAND', label: 'Outage', hint: 'Grid lost, battery on essentials' },
  { action: 'peak', mode: 'PEAK_SHIFT', label: 'Peak', hint: 'Discharge against €0.25/kWh' },
] as const

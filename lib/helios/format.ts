export function formatNumber(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—'
  return Number(value).toFixed(digits)
}

/** Watts -> {value, unit} with automatic kW for large numbers. */
export function splitPower(watts: number | null | undefined, digits = 0): { value: string; unit: string } {
  if (watts === null || watts === undefined || Number.isNaN(Number(watts))) return { value: '—', unit: 'W' }
  const value = Number(watts)
  if (Math.abs(value) >= 1000) return { value: (value / 1000).toFixed(2), unit: 'kW' }
  return { value: value.toFixed(digits), unit: 'W' }
}

export function formatPower(watts: number | null | undefined): string {
  const { value, unit } = splitPower(watts)
  return `${value} ${unit}`
}

export function formatClock(timestamp: string | number | null | undefined): string {
  if (!timestamp) return '—'
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
}

export function formatTime(timestamp: string | number | null | undefined): string {
  if (!timestamp) return '—'
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
}

export function formatAgo(timestamp: string | number | null | undefined): string {
  if (!timestamp) return '—'
  const ms = Date.now() - new Date(timestamp).getTime()
  if (Number.isNaN(ms)) return '—'
  if (ms < 1500) return 'just now'
  if (ms < 60000) return `${Math.round(ms / 1000)} s ago`
  if (ms < 3600000) return `${Math.round(ms / 60000)} min ago`
  return `${Math.round(ms / 3600000)} h ago`
}

const MODE_LABELS: Record<string, string> = {
  NORMAL: 'Normal',
  STORM_PREP: 'Storm prep',
  ISLAND: 'Island',
  PEAK_SHIFT: 'Peak shift',
}

export function formatMode(mode: string | null | undefined): string {
  if (!mode) return 'Unknown'
  return MODE_LABELS[mode] ?? mode.replace(/_/g, ' ').toLowerCase()
}

import { Battery, House, Sun, Zap, type LucideIcon } from 'lucide-react'

export type NodeSlug = 'solar' | 'battery' | 'load' | 'grid'

export type ReadingKind = 'power' | 'number' | 'percent' | 'fraction' | 'state' | 'signed-power'

export type NodeMeasurement = {
  label: string
  unit?: string
  metric: string
  kind?: ReadingKind
  digits?: number
}

export type NodeDefinition = {
  slug: NodeSlug
  name: string
  short: string
  index: string
  role: string
  icon: LucideIcon
  description: string
  primaryLabel: string
  primaryUnit: string
  primaryMetric: string
  primaryKind: ReadingKind
  measurements: NodeMeasurement[]
  details: { label: string; value: string }[]
}

export const nodes: NodeDefinition[] = [
  {
    slug: 'solar',
    name: 'Solar House',
    short: 'Solar',
    index: '01',
    role: 'Generation',
    icon: Sun,
    description: 'Photovoltaic generation feeding the 12V DC bus.',
    primaryLabel: 'Current generation',
    primaryUnit: 'W',
    primaryMetric: 'power',
    primaryKind: 'power',
    measurements: [
      { label: 'Voltage', unit: 'V', metric: 'voltage', kind: 'number', digits: 2 },
      { label: 'Current', unit: 'A', metric: 'current', kind: 'number', digits: 2 },
      { label: 'Irradiance', unit: 'W/m²', metric: 'irradiance', kind: 'number', digits: 0 },
      { label: 'Panel temperature', unit: '°C', metric: 'temperature', kind: 'number', digits: 1 },
      { label: 'MPPT duty', unit: '%', metric: 'mppt_duty', kind: 'fraction', digits: 0 },
      { label: 'MPPT tracker', metric: 'relay_state', kind: 'state' },
    ],
    details: [
      { label: 'Role', value: 'Generation' },
      { label: 'Bus', value: '12 V DC' },
    ],
  },
  {
    slug: 'battery',
    name: 'Battery Shed',
    short: 'Battery',
    index: '02',
    role: 'Storage',
    icon: Battery,
    description: 'Energy storage that balances generation and demand.',
    primaryLabel: 'State of charge',
    primaryUnit: '%',
    primaryMetric: 'soc',
    primaryKind: 'percent',
    measurements: [
      { label: 'Voltage', unit: 'V', metric: 'voltage', kind: 'number', digits: 2 },
      { label: 'Current', unit: 'A', metric: 'current', kind: 'number', digits: 2 },
      { label: 'Charge / discharge power', unit: 'W', metric: 'power', kind: 'signed-power', digits: 1 },
      { label: 'Temperature', unit: '°C', metric: 'temperature', kind: 'number', digits: 1 },
      { label: 'Health', unit: '%', metric: 'health', kind: 'number', digits: 0 },
      { label: 'Relay', metric: 'relay_state', kind: 'state' },
    ],
    details: [
      { label: 'Role', value: 'Storage' },
      { label: 'Bus', value: '12 V DC' },
    ],
  },
  {
    slug: 'load',
    name: 'Load House',
    short: 'Load',
    index: '03',
    role: 'Consumption',
    icon: House,
    description: 'The household demand supplied by the microgrid.',
    primaryLabel: 'Current consumption',
    primaryUnit: 'W',
    primaryMetric: 'power',
    primaryKind: 'power',
    measurements: [
      { label: 'Voltage', unit: 'V', metric: 'voltage', kind: 'number', digits: 2 },
      { label: 'Current', unit: 'A', metric: 'current', kind: 'number', digits: 2 },
      { label: 'Essential bank', metric: 'essential_on', kind: 'state' },
      { label: 'Non-essential bank', metric: 'nonessential_on', kind: 'state' },
      { label: 'Essential power', unit: 'W', metric: 'essential_power', kind: 'power', digits: 1 },
      { label: 'Non-essential power', unit: 'W', metric: 'nonessential_power', kind: 'power', digits: 1 },
    ],
    details: [
      { label: 'Role', value: 'Consumption' },
      { label: 'Bus', value: '12 V DC' },
    ],
  },
  {
    slug: 'grid',
    name: 'Grid Substation',
    short: 'Grid',
    index: '04',
    role: 'Exchange',
    icon: Zap,
    description: 'The connection to the external grid supply.',
    primaryLabel: 'Net grid power',
    primaryUnit: 'W',
    primaryMetric: 'power',
    primaryKind: 'signed-power',
    measurements: [
      { label: 'Voltage', unit: 'V', metric: 'voltage', kind: 'number', digits: 1 },
      { label: 'Current', unit: 'A', metric: 'current', kind: 'number', digits: 2 },
      { label: 'Direction', metric: 'status', kind: 'state' },
      { label: 'Tariff', unit: '€/kWh', metric: 'tariff', kind: 'number', digits: 2 },
    ],
    details: [
      { label: 'Role', value: 'Exchange' },
      { label: 'Bus', value: '12 V DC' },
    ],
  },
]

export function getNode(slug: string) {
  return nodes.find((node) => node.slug === slug)
}

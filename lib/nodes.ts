import { Battery, House, Sun, Zap, type LucideIcon } from 'lucide-react'

export type NodeSlug = 'solar' | 'battery' | 'load' | 'grid'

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
  measurements: { label: string; unit?: string }[]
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
    measurements: [
      { label: 'Voltage', unit: 'V' },
      { label: 'Current', unit: 'A' },
      { label: 'Irradiance', unit: 'W/m²' },
      { label: 'Panel temperature', unit: '°C' },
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
    measurements: [
      { label: 'Voltage', unit: 'V' },
      { label: 'Current', unit: 'A' },
      { label: 'Charge / discharge power', unit: 'W' },
      { label: 'Temperature', unit: '°C' },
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
    measurements: [
      { label: 'Voltage', unit: 'V' },
      { label: 'Current', unit: 'A' },
      { label: 'Active loads' },
      { label: 'Relay state' },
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
    measurements: [
      { label: 'Voltage', unit: 'V' },
      { label: 'Current', unit: 'A' },
      { label: 'Import', unit: 'W' },
      { label: 'Export', unit: 'W' },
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

'use client'

import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Cloud, CloudDrizzle, CloudLightning, CloudRain, CloudSun, Moon, Snowflake, Sun } from 'lucide-react'
import type { WeatherCondition, WeatherState } from '@/lib/helios/types'
import { useLive } from './live-provider'
import { useCrisis } from './crisis-shell'
import { Sky3D } from './weather-sky-3d'
import { cn } from '@/lib/utils'

/* ------------------------------------------------------------------ data */

/**
 * The weather HELIOS is living in. The simulator publishes it with the AI
 * status (see server/simulator.js); real hardware sends none, so the hook
 * derives a condition from live irradiance and mode instead. `?weather=rain`
 * (or clear, partly, cloudy, storm, snow, night) forces a condition — a demo
 * override so every sky can be shown on demand.
 */
export function useWeather(): WeatherState {
  const { state } = useLive()
  const [override, setOverride] = useState<WeatherCondition | null>(null)

  useEffect(() => {
    const match = window.location.search.match(/[?&]weather=(clear|partly|cloudy|rain|storm|snow|night)\b/)
    if (match) setOverride(match[1] as WeatherCondition)
  }, [])

  const server = state.ai?.weather
  if (override) {
    const base = OVERRIDE_DEFAULTS[override]
    return { ...base, temperature: server?.temperature ?? base.temperature }
  }
  if (server) return server

  const mode = state.ai?.mode ?? state.meta.mode
  const irradiance = state.solar?.irradiance ?? 0
  if (mode === 'STORM_PREP') {
    return { condition: 'storm', cloudCover: 100, rainIntensity: 0.9, temperature: 19, isDay: true, label: 'Stormy' }
  }
  if (irradiance <= 50) {
    return { condition: 'night', cloudCover: 8, rainIntensity: 0, temperature: 16, isDay: false, label: 'Clear night' }
  }
  if (irradiance >= 700) {
    return { condition: 'clear', cloudCover: 12, rainIntensity: 0, temperature: 24, isDay: true, label: 'Sunny' }
  }
  if (irradiance >= 400) {
    return { condition: 'partly', cloudCover: 38, rainIntensity: 0, temperature: 22, isDay: true, label: 'Partly cloudy' }
  }
  return { condition: 'cloudy', cloudCover: 78, rainIntensity: 0, temperature: 20, isDay: true, label: 'Cloudy' }
}

const OVERRIDE_DEFAULTS: Record<WeatherCondition, WeatherState> = {
  clear: { condition: 'clear', cloudCover: 12, rainIntensity: 0, temperature: 24, isDay: true, label: 'Sunny' },
  partly: { condition: 'partly', cloudCover: 38, rainIntensity: 0, temperature: 22, isDay: true, label: 'Partly cloudy' },
  cloudy: { condition: 'cloudy', cloudCover: 78, rainIntensity: 0, temperature: 20, isDay: true, label: 'Cloudy' },
  rain: { condition: 'rain', cloudCover: 96, rainIntensity: 0.55, temperature: 17, isDay: true, label: 'Rainy' },
  storm: { condition: 'storm', cloudCover: 100, rainIntensity: 0.9, temperature: 19, isDay: true, label: 'Stormy' },
  snow: { condition: 'snow', cloudCover: 96, rainIntensity: 0.4, temperature: 1, isDay: true, label: 'Snowy' },
  night: { condition: 'night', cloudCover: 8, rainIntensity: 0, temperature: 16, isDay: false, label: 'Clear night' },
}

/** Small pill for the header: condition, temperature, place. */
export function WeatherChip() {
  const weather = useWeather()
  const Icon = CONDITION_ICONS[weather.condition]
  return (
    <p className="flex items-center gap-2 rounded-full border border-white/15 bg-black/35 px-3.5 py-2 text-[13px] text-white backdrop-blur-md">
      <Icon className={cn('size-4', weather.condition === 'clear' || weather.condition === 'partly' ? 'text-[#ffb340]' : 'text-white/85')} strokeWidth={1.8} aria-hidden="true" />
      <span>{weather.label}</span>
      <span className="text-white/50">·</span>
      <span className="tabular">{Math.round(weather.temperature)}°C</span>
      <span className="hidden text-white/60 sm:inline">· Palaio Faliro</span>
    </p>
  )
}

const CONDITION_ICONS = {
  clear: Sun,
  partly: CloudSun,
  cloudy: Cloud,
  rain: CloudRain,
  storm: CloudLightning,
  snow: Snowflake,
  night: Moon,
} as const

/* ------------------------------------------------------------------- sky */

/** Gradient sky — the base under the 3D scene, and the fallback if WebGL fails. */
const SKIES: Record<WeatherCondition, string> = {
  clear: 'linear-gradient(180deg, #1d5da6 0%, #3f83cc 34%, #7fb2e4 62%, #cfe6f7 82%, #ffe3b3 100%)',
  partly: 'linear-gradient(180deg, #205e9e 0%, #4a86c4 36%, #8fb6dd 64%, #d5e5f2 84%, #ffe7bd 100%)',
  cloudy: 'linear-gradient(180deg, #4d5a68 0%, #67737f 40%, #8b97a1 68%, #a9b2ba 100%)',
  rain: 'linear-gradient(180deg, #232c38 0%, #38424f 42%, #4d5866 72%, #5d6874 100%)',
  storm: 'linear-gradient(180deg, #0e1420 0%, #1a2230 44%, #26313f 72%, #2f3a47 100%)',
  snow: 'linear-gradient(180deg, #3d4a5c 0%, #5d6b7c 45%, #8b98a8 75%, #b9c3cd 100%)',
  night: 'linear-gradient(180deg, #04070f 0%, #0a1730 48%, #14294a 78%, #1d3a5e 100%)',
}

function seededRandom(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/* ------------------------------------------- fallback clouds (no WebGL) */

const PUFFS = [
  { left: 0, top: 34, w: 110, h: 52 },
  { left: 70, top: 8, w: 130, h: 66 },
  { left: 160, top: 26, w: 120, h: 56 },
  { left: 230, top: 40, w: 90, h: 44 },
  { left: 110, top: 44, w: 100, h: 40 },
]

const CLOUDS: Record<WeatherCondition, { count: number; tint: string; opacity: number; minTop: number; maxTop: number; minSpeed: number; maxSpeed: number }> = {
  clear: { count: 2, tint: 'rgb(255 255 255 / 0.9)', opacity: 0.55, minTop: 4, maxTop: 22, minSpeed: 150, maxSpeed: 200 },
  partly: { count: 4, tint: 'rgb(255 255 255 / 0.92)', opacity: 0.75, minTop: 3, maxTop: 30, minSpeed: 120, maxSpeed: 170 },
  cloudy: { count: 6, tint: 'rgb(228 233 238 / 0.9)', opacity: 0.9, minTop: 2, maxTop: 34, minSpeed: 100, maxSpeed: 150 },
  rain: { count: 6, tint: 'rgb(74 86 100 / 0.9)', opacity: 0.95, minTop: 0, maxTop: 26, minSpeed: 70, maxSpeed: 110 },
  storm: { count: 7, tint: 'rgb(56 66 80 / 0.95)', opacity: 1, minTop: 0, maxTop: 22, minSpeed: 55, maxSpeed: 90 },
  snow: { count: 5, tint: 'rgb(226 232 238 / 0.9)', opacity: 0.85, minTop: 2, maxTop: 30, minSpeed: 110, maxSpeed: 160 },
  night: { count: 2, tint: 'rgb(130 150 180 / 0.45)', opacity: 0.5, minTop: 6, maxTop: 26, minSpeed: 160, maxSpeed: 210 },
}

function Clouds({ sky }: { sky: WeatherCondition }) {
  const config = CLOUDS[sky]
  const clouds = useMemo(() => {
    const rand = seededRandom(7)
    return Array.from({ length: config.count }, (_, index) => ({
      top: config.minTop + rand() * (config.maxTop - config.minTop),
      scale: 0.7 + rand() * 0.9,
      duration: config.minSpeed + rand() * (config.maxSpeed - config.minSpeed),
      delay: -rand() * 160,
    }))
  }, [config])
  return (
    <div key={sky} className="absolute inset-0" style={{ animation: 'helios-sky-fade-in 2.5s ease both', opacity: config.opacity }}>
      {clouds.map((cloud, index) => (
        <div
          key={index}
          className="absolute left-0"
          style={{
            top: `${cloud.top}%`,
            animation: `helios-cloud-drift ${cloud.duration}s linear ${cloud.delay}s infinite`,
          }}
        >
          <div className="relative h-[100px] w-[320px]" style={{ transform: `scale(${cloud.scale})` }}>
            {PUFFS.map((puff, puffIndex) => (
              <span
                key={puffIndex}
                className="absolute rounded-full"
                style={{
                  left: puff.left,
                  top: puff.top,
                  width: puff.w,
                  height: puff.h,
                  background: config.tint,
                  filter: 'blur(16px)',
                }}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------- the sky */

/**
 * The overview's living sky, iPhone-weather style — now a real-time 3D
 * scene (see weather-sky-3d.tsx): a shader dome with sun, moon and stars,
 * four cloud decks at different depths drifting at different speeds with
 * mouse parallax, 3D rain streaks, drifting snow and lightning. Rendered
 * at the screen's native resolution, so unlike a photograph it never
 * softens when the dashboard scales up. Portaled to document.body so it
 * sits behind the page content (the main element is z-10 above it) and
 * never scrolls away — and behind the nav bar, which fades into it.
 */
export function WeatherSky() {
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const weather = useWeather()
  const crisis = useCrisis()
  // If WebGL is unavailable the 3D scene reports failure and the gradient
  // sky plus the old procedural clouds take over instead of a black page.
  const [failed, setFailed] = useState(false)

  if (!mounted) return null

  const sky: WeatherCondition = !weather.isDay ? 'night' : weather.condition

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      {/* sky gradients — the base under the 3D scene, and the fallback */}
      {(Object.keys(SKIES) as WeatherCondition[]).map((key) => (
        <div
          key={key}
          className="absolute inset-0 transition-opacity duration-[2500ms]"
          style={{ background: SKIES[key], opacity: sky === key ? 1 : 0 }}
        />
      ))}

      {/* the real-time 3D sky — it repaints itself red/grey/amber in a crisis */}
      {!failed && <Sky3D sky={sky} rainIntensity={weather.rainIntensity} crisis={crisis} onFail={() => setFailed(true)} />}

      {/* fallback clouds, only when the 3D scene could not start */}
      {failed && <Clouds sky={sky} />}

      {/* dark mode, always: a dark veil over the sky so the page stays dark
          and the top melts into the nav bar — lighter than before, so the
          3D clouds and the sky show through behind the nav instead of
          going black there; the nav bar's own gradient does the rest */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgb(0 0 0 / 0.55) 0%, rgb(0 0 0 / 0.38) 12%, rgb(0 0 0 / 0.12) 28%, rgb(0 0 0 / 0.12) 62%, rgb(0 0 0 / 0.5) 86%, rgb(0 0 0 / 0.75) 100%), radial-gradient(120% 95% at 50% 42%, transparent 55%, rgb(0 0 0 / 0.28) 100%)',
        }}
      />

      {/* a crisis still paints the sky red — the outage wins over the weather */}
      {crisis === 'island' && (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(60rem 36rem at 50% -8%, rgb(255 51 102 / 0.42), transparent 70%), radial-gradient(40rem 28rem at 50% 108%, rgb(255 51 102 / 0.28), transparent 70%)',
            animation: 'helios-crisis-pulse 3.2s ease-in-out infinite',
          }}
        />
      )}
      {crisis === 'offline' && <div className="absolute inset-0 bg-black/55" />}
    </div>,
    document.body,
  )
}

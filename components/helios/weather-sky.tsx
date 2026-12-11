'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Cloud, CloudDrizzle, CloudLightning, CloudRain, CloudSun, Moon, Snowflake, Sun } from 'lucide-react'
import type { WeatherCondition, WeatherState } from '@/lib/helios/types'
import type { SkyPhoto } from '@/lib/helios/sky-photos'
import { useLive } from './live-provider'
import { useCrisis } from './crisis-shell'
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

const SKIES: Record<WeatherCondition, string> = {
  clear: 'linear-gradient(180deg, #1d5da6 0%, #3f83cc 34%, #7fb2e4 62%, #cfe6f7 82%, #ffe3b3 100%)',
  partly: 'linear-gradient(180deg, #205e9e 0%, #4a86c4 36%, #8fb6dd 64%, #d5e5f2 84%, #ffe7bd 100%)',
  cloudy: 'linear-gradient(180deg, #4d5a68 0%, #67737f 40%, #8b97a1 68%, #a9b2ba 100%)',
  rain: 'linear-gradient(180deg, #232c38 0%, #38424f 42%, #4d5866 72%, #5d6874 100%)',
  storm: 'linear-gradient(180deg, #0e1420 0%, #1a2230 44%, #26313f 72%, #2f3a47 100%)',
  snow: 'linear-gradient(180deg, #3d4a5c 0%, #5d6b7c 45%, #8b98a8 75%, #b9c3cd 100%)',
  night: 'linear-gradient(180deg, #04070f 0%, #0a1730 48%, #14294a 78%, #1d3a5e 100%)',
}

const SUN_GLOW: Record<WeatherCondition, number> = {
  clear: 1,
  partly: 0.8,
  cloudy: 0.25,
  rain: 0.05,
  storm: 0,
  snow: 0.15,
  night: 0,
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

function Stars() {
  const stars = useMemo(() => {
    const rand = seededRandom(20261211)
    return Array.from({ length: 80 }, () => ({
      left: rand() * 100,
      top: rand() * 46,
      size: 1 + rand() * 1.6,
      delay: rand() * 6,
      duration: 2.5 + rand() * 4,
      opacity: 0.4 + rand() * 0.6,
    }))
  }, [])
  return (
    <>
      {stars.map((star, index) => (
        <span
          key={index}
          className="absolute rounded-full bg-white"
          style={{
            left: `${star.left}%`,
            top: `${star.top}%`,
            width: star.size,
            height: star.size,
            opacity: star.opacity,
            animation: `helios-twinkle ${star.duration}s ease-in-out ${star.delay}s infinite`,
          }}
        />
      ))}
    </>
  )
}

/* --------------------------------------------------------------- clouds */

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

/* -------------------------------------------------------- rain / snow */

type Drop = { x: number; y: number; len: number; speed: number; o: number; w: number }
type Flake = { x: number; y: number; r: number; speed: number; o: number; phase: number }

function newDrop(w: number, h: number, fromTop = false): Drop {
  const depth = Math.random()
  return {
    x: Math.random() * (w + 140),
    y: fromTop ? -24 - Math.random() * h * 0.3 : -24,
    len: 12 + depth * 24,
    speed: 9 + depth * 11,
    o: 0.12 + depth * 0.3,
    w: 1,
  }
}

function newFlake(w: number, _h: number, fromTop = false): Flake {
  return {
    x: Math.random() * w,
    y: fromTop ? -6 - Math.random() * 80 : -6,
    r: 1 + Math.random() * 2.4,
    speed: 0.6 + Math.random() * 1.2,
    o: 0.35 + Math.random() * 0.5,
    phase: Math.random() * Math.PI * 2,
  }
}

type Bolt = { points: { x: number; y: number }[]; branches: { x: number; y: number }[][]; born: number; second: boolean }

function makeBolt(w: number, h: number): Bolt {
  const points: { x: number; y: number }[] = []
  let x = w * (0.15 + Math.random() * 0.7)
  let y = -10
  points.push({ x, y })
  while (y < h * (0.45 + Math.random() * 0.25)) {
    y += 16 + Math.random() * 30
    x += (Math.random() - 0.5) * 52
    points.push({ x, y })
  }
  const branches: { x: number; y: number }[][] = []
  for (let i = 0; i < 2; i++) {
    const start = points[2 + Math.floor(Math.random() * Math.max(1, points.length - 4))]
    if (!start) continue
    const branch = [{ ...start }]
    let bx = start.x
    let by = start.y
    const dir = Math.random() > 0.5 ? 1 : -1
    for (let j = 0; j < 3; j++) {
      bx += dir * (14 + Math.random() * 26)
      by += 12 + Math.random() * 22
      branch.push({ x: bx, y: by })
    }
    branches.push(branch)
  }
  return { points, branches, born: 0, second: Math.random() < 0.35 }
}

function drawBoltPath(ctx: CanvasRenderingContext2D, points: { x: number; y: number }[], alpha: number) {
  if (points.length < 2) return
  ctx.save()
  ctx.shadowColor = 'rgba(207, 228, 255, 0.9)'
  ctx.shadowBlur = 22
  ctx.strokeStyle = `rgba(255, 255, 255, ${0.28 * alpha})`
  ctx.lineWidth = 5
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(points[0].x, points[0].y)
  for (const point of points.slice(1)) ctx.lineTo(point.x, point.y)
  ctx.stroke()
  ctx.shadowBlur = 0
  ctx.strokeStyle = `rgba(255, 255, 255, ${0.95 * alpha})`
  ctx.lineWidth = 1.8
  ctx.stroke()
  ctx.restore()
}

function Precipitation({ kind, intensity, storm }: { kind: 'rain' | 'snow' | null; intensity: number; storm: boolean }) {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const intensityRef = useRef(intensity)
  intensityRef.current = intensity
  const active = kind !== null || storm

  useEffect(() => {
    if (!active) return
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let raf = 0
    let w = 0
    let h = 0
    const drops: Drop[] = Array.from({ length: 260 }, () => newDrop(window.innerWidth, window.innerHeight, true))
    const flakes: Flake[] = Array.from({ length: 140 }, () => newFlake(window.innerWidth, window.innerHeight, true))
    let bolt: Bolt | null = null
    let nextFlash = performance.now() + 2500 + Math.random() * 4000

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      w = window.innerWidth
      h = window.innerHeight
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    window.addEventListener('resize', resize)

    const loop = (now: number) => {
      ctx.clearRect(0, 0, w, h)
      const currentIntensity = intensityRef.current

      if (kind === 'rain') {
        const count = Math.round((70 + currentIntensity * 170) * Math.min(1, currentIntensity * 2 + 0.2))
        ctx.lineCap = 'round'
        for (let i = 0; i < Math.min(count, drops.length); i++) {
          const d = drops[i]
          ctx.strokeStyle = `rgba(186, 204, 232, ${d.o})`
          ctx.lineWidth = d.w
          ctx.beginPath()
          ctx.moveTo(d.x, d.y)
          ctx.lineTo(d.x - d.len * 0.16, d.y - d.len)
          ctx.stroke()
          d.y += d.speed
          d.x -= d.speed * 0.16
          if (d.y > h + 24) Object.assign(d, newDrop(w, h))
        }
      }

      if (kind === 'snow') {
        for (const f of flakes) {
          ctx.fillStyle = `rgba(255, 255, 255, ${f.o})`
          ctx.beginPath()
          ctx.arc(f.x + Math.sin(now / 900 + f.phase) * 14, f.y, f.r, 0, Math.PI * 2)
          ctx.fill()
          f.y += f.speed
          if (f.y > h + 6) Object.assign(f, newFlake(w, h))
        }
      }

      if (storm) {
        if (now >= nextFlash) {
          bolt = { ...makeBolt(w, h), born: now }
          nextFlash = now + 4500 + Math.random() * 6500
        }
        if (bolt) {
          const age = now - bolt.born
          let alpha = 0
          if (age < 90) alpha = 1
          else if (age < 210) alpha = 0.15
          else if (age < 300 && bolt.second) alpha = 0.85
          else if (age >= 300) bolt = null
          if (alpha > 0 && bolt) {
            ctx.fillStyle = `rgba(210, 225, 255, ${0.1 * alpha})`
            ctx.fillRect(0, 0, w, h)
            drawBoltPath(ctx, bolt.points, alpha)
            for (const branch of bolt.branches) drawBoltPath(ctx, branch, alpha * 0.7)
          }
        }
      }

      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
    }
  }, [kind, storm, active])

  return (
    <canvas
      ref={ref}
      className="absolute inset-0 h-full w-full transition-opacity duration-[2000ms]"
      style={{ opacity: active ? 1 : 0 }}
    />
  )
}

/* ------------------------------------------------------------- the sky */

/**
 * The overview's living sky, iPhone-weather style: a full-screen backdrop
 * that changes with the weather — now real photographs, embedded in
 * lib/helios/sky-photos.ts: a bright blue sky full of cumulus on a sunny
 * day, dark turbulent clouds when it rains, a giant black storm cloud with
 * canvas rain and lightning when it storms, the Milky Way at night. A slow
 * Ken Burns zoom keeps the photo alive, and a dark veil over every sky keeps
 * the page in dark mode and melts the top into the nav bar. The procedural
 * gradients underneath are the fallback until the photos load (or if they
 * ever fail). Portaled to document.body so it sits behind the page content
 * (the main element is z-10 above it) and never scrolls away.
 */
export function WeatherSky() {
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const weather = useWeather()
  const crisis = useCrisis()
  const [photoLoaded, setPhotoLoaded] = useState<Partial<Record<WeatherCondition, boolean>>>({})
  const [photoFailed, setPhotoFailed] = useState<Partial<Record<WeatherCondition, boolean>>>({})
  // The photographs live in their own chunk (lib/helios/sky-photos.ts) and
  // load after the first paint; the gradient sky shows until they arrive.
  const [photos, setPhotos] = useState<Record<WeatherCondition, SkyPhoto> | null>(null)
  useEffect(() => {
    let cancelled = false
    import('@/lib/helios/sky-photos')
      .then((mod) => {
        if (!cancelled) setPhotos(mod.SKY_PHOTOS)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  if (!mounted) return null

  const sky: WeatherCondition = !weather.isDay ? 'night' : weather.condition
  const precipitating = weather.rainIntensity > 0.05 && weather.condition !== 'clear' && weather.condition !== 'partly'
  const kind: 'rain' | 'snow' | null = weather.condition === 'snow' ? 'snow' : precipitating ? 'rain' : null
  const storm = weather.condition === 'storm'
  // A real photograph is showing for this condition — hide the procedural
  // clouds, sun glow and stars, which would look fake on top of a photo.
  const photoOk = !!photoLoaded[sky] && !photoFailed[sky]

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      {/* sky gradients, crossfading between conditions (also the fallback) */}
      {(Object.keys(SKIES) as WeatherCondition[]).map((key) => (
        <div
          key={key}
          className="absolute inset-0 transition-opacity duration-[2500ms]"
          style={{ background: SKIES[key], opacity: sky === key ? 1 : 0 }}
        />
      ))}

      {/* real photographs, one per condition, crossfading */}
      {photos &&
        (Object.keys(photos) as WeatherCondition[]).map((key) => {
          const photo = photos[key]
          const active = sky === key
          return (
            <img
              key={key}
              src={photo.src}
              alt=""
              draggable={false}
              onLoad={() => setPhotoLoaded((prev) => ({ ...prev, [key]: true }))}
              onError={() => setPhotoFailed((prev) => ({ ...prev, [key]: true }))}
              className={cn(
                'absolute inset-0 w-full object-cover transition-opacity duration-[2500ms]',
                photo.frameHeight ?? 'h-full',
                photo.frameHeight ? 'object-top' : undefined,
              )}
              style={{
                opacity: active && photoLoaded[key] && !photoFailed[key] ? 1 : 0,
                animation: active ? 'helios-ken-burns 70s ease-in-out infinite alternate' : undefined,
              }}
            />
          )
        })}

      {/* the sun's light, top-left, behind the hero's sun dial */}
      <div
        className="absolute -left-48 -top-48 size-[46rem] rounded-full transition-opacity duration-[2000ms]"
        style={{
          background: 'radial-gradient(circle, rgb(255 214 140 / 0.5), rgb(255 180 80 / 0.16) 45%, transparent 70%)',
          opacity: photoOk ? 0 : SUN_GLOW[sky],
        }}
      />

      {/* night: stars and moon (only while no night photo is showing) */}
      <div className="absolute inset-0 transition-opacity duration-[2000ms]" style={{ opacity: sky === 'night' && !photoOk ? 1 : 0 }}>
        <Stars />
        <div
          className="absolute right-[4%] top-[6%] size-16 rounded-full"
          style={{
            background: 'radial-gradient(circle at 38% 35%, #faf8f2, #d9d6cc 70%)',
            boxShadow: '0 0 40px 12px rgb(220 228 245 / 0.35), 0 0 120px 50px rgb(180 200 235 / 0.12)',
          }}
        />
      </div>

      {/* drifting clouds, density and colour by condition (fallback only) */}
      {!photoOk && <Clouds sky={sky} />}

      {/* dark mode, always: a dark veil over the sky so the page stays dark,
          heaviest at the top where it melts into the nav bar, and at the
          bottom for legibility — the photo still shows through, moody */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgb(0 0 0 / 0.85) 0%, rgb(0 0 0 / 0.55) 12%, rgb(0 0 0 / 0.18) 28%, rgb(0 0 0 / 0.18) 62%, rgb(0 0 0 / 0.55) 86%, rgb(0 0 0 / 0.78) 100%), radial-gradient(120% 95% at 50% 42%, transparent 55%, rgb(0 0 0 / 0.30) 100%)',
        }}
      />

      {/* rain, snow and lightning — on top of the veil, so they stay crisp */}
      <Precipitation kind={kind} intensity={weather.rainIntensity} storm={storm} />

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

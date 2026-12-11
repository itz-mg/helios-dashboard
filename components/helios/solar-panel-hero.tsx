'use client'

import { useRef, useState } from 'react'
import { formatNumber, formatPower } from '@/lib/helios/format'
import { WAVESHARE_PANEL_PHOTO } from '@/lib/helios/panel-photo'
import { useLive } from './live-provider'

const BASE_TILT = { rx: 54, rz: -10 }

/**
 * Centrepiece of the overview: the real HELIOS solar panel — the Waveshare
 * semi-flexible 18 V 10 W panel (435 x 200 mm) the system actually runs on —
 * floating in the middle of the page. The product photo is tilted in CSS 3D
 * and stays alive: the sun above it and a warm wash of light across the
 * cells follow the live irradiance, a shine sweeps the laminate, and the
 * whole panel leans gently toward the pointer.
 * Purely presentational; it reads the same live state as everything else.
 */
export function SolarPanelHero() {
  const { state, status } = useLive()
  const sceneRef = useRef<HTMLDivElement | null>(null)
  const [tilt, setTilt] = useState(BASE_TILT)

  const solar = state.solar
  const power = Number(solar?.power ?? 0)
  const irradiance = Number(solar?.irradiance ?? 0)
  const temperature = solar?.temperature
  const hasData = status !== 'offline' && solar !== null

  // 0..1 — how hard the sun is shining right now.
  const sun = hasData ? Math.min(1, Math.max(0.08, irradiance / 1000)) : 0.45

  const onMove = (event: React.MouseEvent) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const rect = sceneRef.current?.getBoundingClientRect()
    if (!rect) return
    const px = (event.clientX - (rect.left + rect.width / 2)) / rect.width
    const py = (event.clientY - (rect.top + rect.height / 2)) / rect.height
    setTilt({ rx: BASE_TILT.rx - py * 7, rz: BASE_TILT.rz + px * 5 })
  }

  return (
    <section aria-label="Solar panel" className="flex flex-col items-center gap-2">
      <div
        ref={sceneRef}
        onMouseMove={onMove}
        onMouseLeave={() => setTilt(BASE_TILT)}
        className="panel-scene relative flex w-full flex-col items-center pt-16"
      >
        <span
          className="panel-sun"
          style={{ '--sun-glow': sun } as React.CSSProperties}
          aria-hidden="true"
        />
        <div className="panel-float">
          <div
            className="panel-tilt"
            style={{ transform: `rotateX(${tilt.rx}deg) rotateZ(${tilt.rz}deg)` }}
          >
            <div className="panel-face">
              <img
                className="panel-photo"
                src={WAVESHARE_PANEL_PHOTO}
                alt="Waveshare semi-flexible 18 V 10 W solar panel — 72 polycrystalline cells on a white laminate with four mounting grommets"
                draggable={false}
              />
              <div
                className="panel-sunlight"
                style={{ '--sun-wash': sun } as React.CSSProperties}
                aria-hidden="true"
              />
              <div className="panel-shine" aria-hidden="true" />
            </div>
          </div>
        </div>
        <div className="panel-glow-pool w-full" aria-hidden="true" />
      </div>

      <div className="flex flex-wrap items-baseline justify-center gap-x-8 gap-y-2 text-center">
        <p className="flex items-baseline gap-2">
          <span className="font-display text-[40px] font-light leading-none tracking-tight text-foreground md:text-[52px]">
            {hasData ? formatPower(power) : '—'}
          </span>
          <span className="text-[13px] text-muted-foreground">generating now</span>
        </p>
        <p className="font-mono text-[12px] tracking-[0.08em] text-subtle">
          {hasData ? `${formatNumber(irradiance, 0)} W/m²` : '—'} ·{' '}
          {temperature === undefined || temperature === null ? '—' : `${formatNumber(temperature, 1)} °C`}
        </p>
      </div>
      <p className="text-center font-mono text-[11px] tracking-[0.14em] text-subtle uppercase">
        Waveshare semi-flexible · 18 V · 10 W · 435 × 200 mm
      </p>
    </section>
  )
}

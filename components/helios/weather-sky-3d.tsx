'use client'

import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import type { WeatherCondition } from '@/lib/helios/types'
import type { Crisis } from './crisis-shell'

/* ------------------------------------------------------------------ noise */

/** Fast integer hash — unsigned shifts, so the full [0, 1) range is used
 * (an arithmetic shift in the final xor would clear the top bit and halve
 * the range, which once made the whole cloud texture transparent). */
function hash2(ix: number, iy: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t)
}

/** Value noise: random lattice values, smoothly interpolated. */
function valueNoise(x: number, y: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const a = hash2(ix, iy)
  const b = hash2(ix + 1, iy)
  const c = hash2(ix, iy + 1)
  const d = hash2(ix + 1, iy + 1)
  const ux = smooth(fx)
  const uy = smooth(fy)
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}

/**
 * Value noise that tiles horizontally with the given period: the lattice
 * x-indices wrap, so the noise at x and x + periodX is identical. Without
 * this, the cloud texture has a visible seam at every horizontal repeat —
 * on a tilted deck the seams read as diagonal bands across the sky.
 */
function valueNoiseTiled(x: number, y: number, periodX: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const wrap = (n: number) => ((n % periodX) + periodX) % periodX
  const a = hash2(wrap(ix), iy)
  const b = hash2(wrap(ix + 1), iy)
  const c = hash2(wrap(ix), iy + 1)
  const d = hash2(wrap(ix + 1), iy + 1)
  const ux = smooth(fx)
  const uy = smooth(fy)
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}

/** fbm that tiles horizontally with period periodX (integer base scales,
 * powers-of-two octaves, so every octave is an integer multiple of the
 * base period and the whole sum repeats). */
function fbmTiled(x: number, y: number, periodX: number): number {
  let amp = 0.5
  let freq = 1
  let sum = 0
  let norm = 0
  for (let o = 0; o < 5; o++) {
    sum += amp * valueNoiseTiled(x * freq, y * freq, periodX * freq)
    norm += amp
    amp *= 0.5
    freq *= 2
  }
  return sum / norm
}

/**
 * A billowy cloud texture, generated once at runtime: five octaves of value
 * noise, thresholded into soft cloud shapes, fading to transparent at the
 * top and bottom edges so a deck dissolves into the sky instead of ending
 * in a hard line. Drawn small (512×256) and upscaled with smoothing — clouds
 * are soft by nature, so the upscale reads as blur, not pixels.
 */
function makeCloudTexture(): THREE.CanvasTexture {
  const W = 512
  const H = 256
  const small = document.createElement('canvas')
  small.width = W
  small.height = H
  const sctx = small.getContext('2d')!
  const img = sctx.createImageData(W, H)
  const data = img.data
  for (let y = 0; y < H; y++) {
    const v = y / H
    // dissolve at the far (top) and near (bottom) edges of the deck
    const edge = smooth(Math.min(1, v / 0.28)) * (1 - smooth(Math.max(0, (v - 0.58) / 0.42)))
    for (let x = 0; x < W; x++) {
      const u = x / W
      // domain-warped fbm — every fbm here is the tileable variant with an
      // integer base period, so the texture repeats horizontally with no
      // seam (the warp itself is tileable too, so it cannot break it)
      const warp = fbmTiled(u * 3, v * 3, 3) * 0.9
      const n = fbmTiled(u * 4 + warp, v * 4 + warp * 0.6, 4)
      let a = THREE.MathUtils.smoothstep(n, 0.46, 0.72)
      // a finer octave for ragged edges
      const detail = fbmTiled(u * 13 + 7.3, v * 13 + 2.1, 13)
      a *= 0.75 + detail * 0.35
      a *= edge
      const i = (y * W + x) * 4
      data[i] = 255
      data[i + 1] = 255
      data[i + 2] = 255
      data[i + 3] = Math.round(Math.min(1, Math.max(0, a)) * 255)
    }
  }
  sctx.putImageData(img, 0, 0)

  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(small, 0, 0, 1024, 512)

  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.anisotropy = 4
  return texture
}

/** Soft round sprite for snowflakes. */
function makeDotTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.4, 'rgba(255,255,255,0.7)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(canvas)
}

/* -------------------------------------------------------------- the sky */

/** Everything about one condition that the scene lerps toward. */
type SkyTarget = {
  top: THREE.Color
  horizon: THREE.Color
  sunColor: THREE.Color
  sunIntensity: number
  moonIntensity: number
  stars: number
  deckOpacity: [number, number, number, number]
  deckTint: THREE.Color
  rain: number
  snow: number
  lightning: boolean
}

const SUN_DIR = new THREE.Vector3(-0.45, 0.42, -0.78).normalize()
const MOON_DIR = new THREE.Vector3(0.35, 0.45, -0.8).normalize()

const TARGETS: Record<WeatherCondition, SkyTarget> = {
  clear: {
    top: new THREE.Color('#1e5da8'),
    horizon: new THREE.Color('#8ec2ea'),
    sunColor: new THREE.Color('#fff1c8'),
    sunIntensity: 1,
    moonIntensity: 0,
    stars: 0,
    deckOpacity: [0.55, 0.4, 0.28, 0.16],
    deckTint: new THREE.Color('#ffffff'),
    rain: 0,
    snow: 0,
    lightning: false,
  },
  partly: {
    top: new THREE.Color('#205f9e'),
    horizon: new THREE.Color('#a8c8e8'),
    sunColor: new THREE.Color('#ffedb5'),
    sunIntensity: 0.85,
    moonIntensity: 0,
    stars: 0,
    deckOpacity: [0.78, 0.58, 0.42, 0.26],
    deckTint: new THREE.Color('#fdfdfd'),
    rain: 0,
    snow: 0,
    lightning: false,
  },
  cloudy: {
    top: new THREE.Color('#55636f'),
    horizon: new THREE.Color('#9aa7b1'),
    sunColor: new THREE.Color('#e8eef2'),
    sunIntensity: 0.14,
    moonIntensity: 0,
    stars: 0,
    deckOpacity: [0.95, 0.9, 0.8, 0.6],
    deckTint: new THREE.Color('#dde3e8'),
    rain: 0,
    snow: 0,
    lightning: false,
  },
  rain: {
    top: new THREE.Color('#28323e'),
    horizon: new THREE.Color('#5b6a78'),
    sunColor: new THREE.Color('#dfe8ee'),
    sunIntensity: 0.05,
    moonIntensity: 0,
    stars: 0,
    deckOpacity: [1, 0.95, 0.85, 0.7],
    deckTint: new THREE.Color('#8b98a5'),
    rain: 0.55,
    snow: 0,
    lightning: false,
  },
  storm: {
    top: new THREE.Color('#0a0e14'),
    horizon: new THREE.Color('#1c2632'),
    sunColor: new THREE.Color('#dfe8ee'),
    sunIntensity: 0,
    moonIntensity: 0,
    stars: 0,
    deckOpacity: [1, 1, 0.9, 0.75],
    deckTint: new THREE.Color('#2e3844'),
    rain: 0.9,
    snow: 0,
    lightning: true,
  },
  snow: {
    top: new THREE.Color('#46586a'),
    horizon: new THREE.Color('#a8b6c2'),
    sunColor: new THREE.Color('#eef2f5'),
    sunIntensity: 0.1,
    moonIntensity: 0,
    stars: 0,
    deckOpacity: [0.9, 0.85, 0.7, 0.5],
    deckTint: new THREE.Color('#e8edf1'),
    rain: 0,
    snow: 0.4,
    lightning: false,
  },
  night: {
    top: new THREE.Color('#02040a'),
    horizon: new THREE.Color('#0f2242'),
    sunColor: new THREE.Color('#dfe8ee'),
    sunIntensity: 0,
    moonIntensity: 1,
    stars: 1,
    deckOpacity: [0.4, 0.3, 0.2, 0.12],
    deckTint: new THREE.Color('#7d90a8'),
    rain: 0,
    snow: 0,
    lightning: false,
  },
}

/**
 * A crisis repaints the whole sky, the way the old body-class wash did —
 * the 3D canvas is opaque, so the body's crisis colours are hidden behind
 * it and the scene itself has to turn. Island is deep crimson-black, storm
 * prep is a dark amber warning, offline is grey. Only the colours are
 * overridden; the weather still owns the clouds, rain, snow and lightning.
 */
type CrisisColors = {
  top: THREE.Color
  horizon: THREE.Color
  sunColor: THREE.Color
  sunIntensity: number
  moonIntensity: number
  stars: number
  deckTint: THREE.Color
}

const CRISIS_COLORS: Record<Exclude<Crisis, null>, CrisisColors> = {
  island: {
    top: new THREE.Color('#150202'),
    horizon: new THREE.Color('#3d0707'),
    sunColor: new THREE.Color('#ff5566'),
    sunIntensity: 0.3,
    moonIntensity: 0,
    stars: 0,
    deckTint: new THREE.Color('#4a1214'),
  },
  storm: {
    top: new THREE.Color('#171006'),
    horizon: new THREE.Color('#2e2008'),
    sunColor: new THREE.Color('#ffb340'),
    sunIntensity: 0.2,
    moonIntensity: 0,
    stars: 0,
    deckTint: new THREE.Color('#4a3a18'),
  },
  offline: {
    top: new THREE.Color('#101010'),
    horizon: new THREE.Color('#222222'),
    sunColor: new THREE.Color('#cccccc'),
    sunIntensity: 0,
    moonIntensity: 0,
    stars: 0,
    deckTint: new THREE.Color('#454545'),
  },
}

const DOME_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_Position.z = gl_Position.w; // pin the dome to the far plane
  }
`

const DOME_FRAGMENT = /* glsl */ `
  varying vec3 vDir;
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uSunI;
  uniform vec3 uMoonDir;
  uniform float uMoonI;
  uniform float uStars;
  uniform float uTime;
  uniform float uFlash;

  float hash13(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }

  void main() {
    vec3 d = normalize(vDir);
    float h = clamp(d.y, -0.05, 1.0);
    vec3 col = mix(uHorizon, uTop, pow(max(h, 0.0), 0.55));

    // the sun: a small bright core and a wide soft glow, top-left
    float s = max(dot(d, normalize(uSunDir)), 0.0);
    col += uSunColor * (pow(s, 700.0) * 1.1 + pow(s, 10.0) * 0.5) * uSunI;

    // the moon: a pale disc with a halo, top-right, only at night
    float m = max(dot(d, normalize(uMoonDir)), 0.0);
    col += vec3(0.92, 0.94, 1.0) * (pow(m, 500.0) * 1.6 + pow(m, 24.0) * 0.35) * uMoonI;

    // stars: a hash field on the direction, twinkling, only above the horizon
    if (uStars > 0.001) {
      vec3 cell = floor(d * 240.0);
      float star = step(0.9975, hash13(cell));
      float tw = 0.55 + 0.45 * sin(uTime * 2.2 + hash13(cell + 17.0) * 6.2831);
      col += vec3(0.9, 0.93, 1.0) * star * tw * uStars * smoothstep(0.02, 0.3, d.y);
    }

    // lightning flash lights the whole sky for a blink
    col += vec3(0.85, 0.9, 1.0) * uFlash;
    gl_FragColor = vec4(col, 1.0);
  }
`

/** One cloud deck: a big tilted plane with the cloud texture, drifting. */
type Deck = {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  texture: THREE.CanvasTexture
  drift: number
}

function makeDeck(
  texture: THREE.CanvasTexture,
  z: number,
  y: number,
  width: number,
  height: number,
  tilt: number,
  repeat: number,
  drift: number,
): Deck {
  const tex = texture.clone()
  tex.needsUpdate = true
  tex.repeat.set(repeat, 1)
  tex.offset.set(Math.random(), 0)
  const material = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    fog: false,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material)
  mesh.position.set(0, y, z)
  mesh.rotation.x = tilt
  mesh.renderOrder = 1
  return { mesh, texture: tex, drift }
}

function makeBoltGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 2 * 24), 3))
  return geometry
}

/** Fill a line-segments geometry with one jagged bolt plus two branches. */
function strikeBolt(geometry: THREE.BufferGeometry): void {
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute
  let n = 0
  const put = (x: number, y: number, z: number) => {
    pos.setXYZ(n++, x, y, z)
  }
  let x = -28 + Math.random() * 56
  let y = 24
  const z = -70
  const main: [number, number][] = [[x, y]]
  while (y > 1) {
    y -= 3 + Math.random() * 5
    x += (Math.random() - 0.5) * 9
    main.push([x, y])
  }
  for (let i = 0; i < main.length - 1; i++) {
    put(main[i][0], main[i][1], z)
    put(main[i + 1][0], main[i + 1][1], z)
  }
  for (let b = 0; b < 2; b++) {
    const start = main[2 + Math.floor(Math.random() * Math.max(1, main.length - 4))]
    if (!start) continue
    let bx = start[0]
    let by = start[1]
    const dir = Math.random() > 0.5 ? 1 : -1
    for (let j = 0; j < 3; j++) {
      const nx = bx + dir * (2.5 + Math.random() * 4.5)
      const ny = by - (2 + Math.random() * 3.5)
      put(bx, by, z)
      put(nx, ny, z)
      bx = nx
      by = ny
    }
  }
  geometry.setDrawRange(0, n)
  pos.needsUpdate = true
}

/* ------------------------------------------------------------ component */

/**
 * A real-time 3D sky: a shader dome (gradient, sun, moon, stars), four
 * cloud decks at different depths drifting at different speeds with mouse
 * parallax, 3D rain streaks, drifting snow and lightning. Everything is
 * rendered at the screen's native resolution, so unlike a photograph it
 * never softens when the dashboard scales up — and it is alive, not a
 * still image. If WebGL is unavailable, onFail fires and the parent falls
 * back to the procedural gradient sky.
 */
export function Sky3D({
  sky,
  rainIntensity,
  crisis = null,
  onFail,
}: {
  sky: WeatherCondition
  rainIntensity: number
  crisis?: Crisis
  onFail?: () => void
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  const skyRef = useRef(sky)
  skyRef.current = sky
  const rainRef = useRef(rainIntensity)
  rainRef.current = rainIntensity
  const crisisRef = useRef(crisis)
  crisisRef.current = crisis
  const failRef = useRef(onFail)
  failRef.current = onFail

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
    } catch {
      setFailed(true)
      failRef.current?.()
      return
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    renderer.setSize(host.clientWidth, host.clientHeight)
    renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;'
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(55, host.clientWidth / Math.max(1, host.clientHeight), 0.1, 900)
    camera.position.set(0, 0, 0)
    camera.rotation.order = 'YXZ'
    camera.rotation.x = -0.1

    /* --- the dome --- */
    const uniforms = {
      uTop: { value: new THREE.Color('#2b6cb0') },
      uHorizon: { value: new THREE.Color('#bcd9ef') },
      uSunDir: { value: SUN_DIR },
      uSunColor: { value: new THREE.Color('#fff1c8') },
      uSunI: { value: 1 },
      uMoonDir: { value: MOON_DIR },
      uMoonI: { value: 0 },
      uStars: { value: 0 },
      uTime: { value: 0 },
      uFlash: { value: 0 },
    }
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(420, 32, 20),
      new THREE.ShaderMaterial({
        vertexShader: DOME_VERTEX,
        fragmentShader: DOME_FRAGMENT,
        uniforms,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    )
    dome.renderOrder = -1
    scene.add(dome)

    /* --- cloud decks, near to far ---
       Less tilt than a flat layer and tall planes: a steeply tilted deck
       foreshortens the texture vertically, which stretched the billows
       into flat streaks. These stand more upright, so the clouds read as
       puffs, and the tall planes run off the top and bottom of the frame
       so no hard deck edge ever shows. */
    const cloudTexture = makeCloudTexture()
    const decks: Deck[] = [
      // drift is deliberately tiny: a cloud feature takes roughly 90 s
      // (near deck) to 3 min (far deck) to cross the screen, like real
      // clouds — the old values were ~40x faster and made people queasy
      makeDeck(cloudTexture, -40, 10, 280, 170, -0.55, 2, 0.00008),
      makeDeck(cloudTexture, -65, 18, 320, 190, -0.6, 3, 0.00012),
      makeDeck(cloudTexture, -95, 26, 360, 210, -0.65, 4, 0.00018),
      makeDeck(cloudTexture, -140, 34, 400, 230, -0.7, 5, 0.00025),
    ]
    for (const deck of decks) scene.add(deck.mesh)

    /* --- rain: 3D streaks at different depths --- */
    const RAIN_COUNT = 700
    const rainPos = new Float32Array(RAIN_COUNT * 2 * 3)
    const rainCol = new Float32Array(RAIN_COUNT * 2 * 3)
    const rainSpeed = new Float32Array(RAIN_COUNT)
    const rainLen = new Float32Array(RAIN_COUNT)
    const resetDrop = (i: number, top: boolean) => {
      const x = -42 + Math.random() * 84
      const y = top ? -4 + Math.random() * 34 : 26 + Math.random() * 8
      const z = -52 + Math.random() * 46
      const depth = 1 - (z + 52) / 46 // 0 far, 1 near
      rainPos[i * 6] = x
      rainPos[i * 6 + 1] = y
      rainPos[i * 6 + 2] = z
      rainPos[i * 6 + 3] = x - 0.35
      rainPos[i * 6 + 4] = y - rainLen[i]
      rainPos[i * 6 + 5] = z
      const shade = 0.25 + depth * 0.6
      rainCol[i * 6] = 0.62 * shade
      rainCol[i * 6 + 1] = 0.74 * shade
      rainCol[i * 6 + 2] = 0.9 * shade
      rainCol[i * 6 + 3] = 0.62 * shade
      rainCol[i * 6 + 4] = 0.74 * shade
      rainCol[i * 6 + 5] = 0.9 * shade
    }
    for (let i = 0; i < RAIN_COUNT; i++) {
      rainSpeed[i] = 20 + Math.random() * 14
      rainLen[i] = 0.9 + Math.random() * 1.1
      resetDrop(i, true)
    }
    const rainGeo = new THREE.BufferGeometry()
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3))
    rainGeo.setAttribute('color', new THREE.BufferAttribute(rainCol, 3))
    const rainMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const rain = new THREE.LineSegments(rainGeo, rainMat)
    rain.renderOrder = 3
    rain.frustumCulled = false
    scene.add(rain)

    /* --- snow: soft drifting flakes --- */
    const SNOW_COUNT = 450
    const snowPos = new Float32Array(SNOW_COUNT * 3)
    const snowSpeed = new Float32Array(SNOW_COUNT)
    const snowPhase = new Float32Array(SNOW_COUNT)
    for (let i = 0; i < SNOW_COUNT; i++) {
      snowPos[i * 3] = -40 + Math.random() * 80
      snowPos[i * 3 + 1] = -4 + Math.random() * 34
      snowPos[i * 3 + 2] = -50 + Math.random() * 44
      snowSpeed[i] = 0.8 + Math.random() * 1.6
      snowPhase[i] = Math.random() * Math.PI * 2
    }
    const snowGeo = new THREE.BufferGeometry()
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3))
    const snowMat = new THREE.PointsMaterial({
      size: 0.55,
      map: makeDotTexture(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      sizeAttenuation: true,
      color: new THREE.Color('#ffffff'),
    })
    const snow = new THREE.Points(snowGeo, snowMat)
    snow.renderOrder = 3
    snow.frustumCulled = false
    scene.add(snow)

    /* --- lightning bolt --- */
    const boltGeo = makeBoltGeometry()
    const boltMat = new THREE.LineBasicMaterial({
      color: new THREE.Color('#ffffff'),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const bolt = new THREE.LineSegments(boltGeo, boltMat)
    bolt.renderOrder = 4
    bolt.frustumCulled = false
    scene.add(bolt)

    /* --- interaction + loop --- */
    let mx = 0
    let my = 0
    let lastMouse = 0
    const onPointer = (e: PointerEvent) => {
      mx = (e.clientX / window.innerWidth) * 2 - 1
      my = (e.clientY / window.innerHeight) * 2 - 1
      lastMouse = performance.now()
    }
    window.addEventListener('pointermove', onPointer, { passive: true })

    const onResize = () => {
      const w = host.clientWidth
      const h = Math.max(1, host.clientHeight)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }
    window.addEventListener('resize', onResize)

    const onContextLost = (e: Event) => {
      e.preventDefault()
      setFailed(true)
      failRef.current?.()
    }
    renderer.domElement.addEventListener('webglcontextlost', onContextLost)

    // live values, lerped toward the current condition's target
    const current = {
      top: new THREE.Color('#2b6cb0'),
      horizon: new THREE.Color('#bcd9ef'),
      sunColor: new THREE.Color('#fff1c8'),
      sunI: 1,
      moonI: 0,
      stars: 0,
      deckOpacity: [0.5, 0.35, 0.25, 0.15] as number[],
      deckTint: new THREE.Color('#ffffff'),
      rain: 0,
      snow: 0,
    }

    let raf = 0
    let last = performance.now()
    let flash = 0
    let boltBorn = -1
    let boltSecond = false
    let nextStrike = performance.now() + 3000 + Math.random() * 4000

    const tick = (now: number) => {
      // The colour/opacity lerp uses real elapsed time (capped at 1 s), so
      // a condition change always takes ~2.5 s of real time — even on a
      // slow software renderer where frames are far apart. The motion
      // (rain, snow, drift) uses a clamped dt so a long frame cannot make
      // a drop jump across the whole sky.
      const rawDt = (now - last) / 1000
      const dt = Math.min(0.05, rawDt)
      last = now
      const t = now / 1000
      const target = TARGETS[skyRef.current]
      const k = 1 - Math.exp(-Math.min(rawDt, 1) * 0.9) // ~2.5 s to converge, like the old crossfade
      const rainTarget = target.rain * (0.35 + rainRef.current * 0.65)
      const snowTarget = target.snow
      // a crisis overrides the sky's colours (the weather keeps the clouds,
      // rain, snow and lightning); without one the weather target stands
      const crisisColors = crisisRef.current ? CRISIS_COLORS[crisisRef.current] : null
      const topTarget = crisisColors?.top ?? target.top
      const horizonTarget = crisisColors?.horizon ?? target.horizon
      const sunColorTarget = crisisColors?.sunColor ?? target.sunColor
      const sunITarget = crisisColors?.sunIntensity ?? target.sunIntensity
      const moonITarget = crisisColors?.moonIntensity ?? target.moonIntensity
      const starsTarget = crisisColors?.stars ?? target.stars
      const deckTintTarget = crisisColors?.deckTint ?? target.deckTint

      current.top.lerp(topTarget, k)
      current.horizon.lerp(horizonTarget, k)
      current.sunColor.lerp(sunColorTarget, k)
      current.sunI += (sunITarget - current.sunI) * k
      current.moonI += (moonITarget - current.moonI) * k
      current.stars += (starsTarget - current.stars) * k
      current.deckTint.lerp(deckTintTarget, k)
      current.rain += (rainTarget - current.rain) * k
      current.snow += (snowTarget - current.snow) * k
      for (let i = 0; i < 4; i++) {
        current.deckOpacity[i] += (target.deckOpacity[i] - current.deckOpacity[i]) * k
      }

      uniforms.uTop.value.copy(current.top)
      uniforms.uHorizon.value.copy(current.horizon)
      uniforms.uSunColor.value.copy(current.sunColor)
      uniforms.uSunI.value = current.sunI
      uniforms.uMoonI.value = current.moonI
      uniforms.uStars.value = current.stars
      uniforms.uTime.value = t
      uniforms.uFlash.value = flash

      for (let i = 0; i < 4; i++) {
        const deck = decks[i]
        deck.mesh.material.opacity = current.deckOpacity[i]
        deck.mesh.material.color.copy(current.deckTint)
        if (!reduced) deck.texture.offset.x += deck.drift * dt * 60
      }

      // camera: slow auto-sway plus mouse parallax (off for reduced motion)
      const sway = reduced ? 0 : Math.sin(t * 0.06) * 0.02
      const mouseActive = !reduced && now - lastMouse < 4000
      const targetRotY = sway + (mouseActive ? -mx * 0.07 : 0)
      const targetRotX = -0.1 + (mouseActive ? -my * 0.045 : 0)
      camera.rotation.y += (targetRotY - camera.rotation.y) * 0.03
      camera.rotation.x += (targetRotX - camera.rotation.x) * 0.03

      // rain
      const rainCount = Math.floor(RAIN_COUNT * current.rain)
      rainGeo.setDrawRange(0, rainCount * 2)
      rainMat.opacity = 0.3 * Math.min(1, current.rain * 2)
      if (rainCount > 0) {
        for (let i = 0; i < rainCount; i++) {
          const fall = rainSpeed[i] * dt
          rainPos[i * 6 + 1] -= fall
          rainPos[i * 6 + 4] -= fall
          rainPos[i * 6] -= fall * 0.02
          rainPos[i * 6 + 3] -= fall * 0.02
          if (rainPos[i * 6 + 1] < -5) resetDrop(i, false)
        }
        ;(rainGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
      }

      // snow
      snowMat.opacity = 0.85 * current.snow
      if (current.snow > 0.01) {
        for (let i = 0; i < SNOW_COUNT; i++) {
          snowPos[i * 3 + 1] -= snowSpeed[i] * dt
          snowPos[i * 3] += Math.sin(t * 0.9 + snowPhase[i]) * dt * 1.2
          if (snowPos[i * 3 + 1] < -5) {
            snowPos[i * 3 + 1] = 28 + Math.random() * 4
            snowPos[i * 3] = -40 + Math.random() * 80
          }
        }
        ;(snowGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
      }

      // lightning, only in a storm
      if (target.lightning) {
        if (now >= nextStrike) {
          strikeBolt(boltGeo)
          boltBorn = now
          boltSecond = Math.random() < 0.4
          flash = 1
          nextStrike = now + 4500 + Math.random() * 6500
        }
        if (boltBorn >= 0) {
          const age = now - boltBorn
          let alpha = 0
          if (age < 90) alpha = 1
          else if (age < 210) alpha = 0.18
          else if (age < 300 && boltSecond) alpha = 0.85
          else boltBorn = -1
          boltMat.opacity = alpha
        }
      } else {
        boltMat.opacity = 0
        boltBorn = -1
      }
      flash *= Math.exp(-dt * 5.5)

      renderer.render(scene, camera)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('resize', onResize)
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost)
      for (const deck of decks) {
        deck.mesh.geometry.dispose()
        deck.mesh.material.dispose()
        deck.texture.dispose()
      }
      cloudTexture.dispose()
      dome.geometry.dispose()
      ;(dome.material as THREE.Material).dispose()
      rainGeo.dispose()
      rainMat.dispose()
      snowGeo.dispose()
      snowMat.dispose()
      boltGeo.dispose()
      boltMat.dispose()
      renderer.dispose()
      if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (failed) return null
  return <div ref={hostRef} className="absolute inset-0" aria-hidden="true" />
}

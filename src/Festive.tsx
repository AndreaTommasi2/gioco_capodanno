import { useEffect, useRef } from 'react'

const FLAKES = Array.from({ length: 26 }, (_, i) => ({
  left: `${(i * 37 + 11) % 100}%`,
  fontSize: `${1.4 + ((i * 7) % 5) * 0.5}vmin`,
  animationDuration: `${11 + ((i * 5) % 9)}s`,
  animationDelay: `-${(i * 13) % 20}s`,
}))
/** Solo trasformazioni CSS: scorre anche sui processori lenti delle TV. */
const Snow = () => (
  <div className="snow" aria-hidden="true">{FLAKES.map((style, i) => <i key={i} style={style}>❄</i>)}</div>
)

const Lights = () => (
  <div className="lights" aria-hidden="true">{Array.from({ length: 24 }, (_, i) => <i key={i} />)}</div>
)

/** Un abete stilizzato con la punta in (x, y) e altezza h. */
const fir = (x: number, y: number, h: number) =>
  `M${x} ${y}l${h * 0.2} ${h * 0.36}h${-h * 0.09}l${h * 0.17} ${h * 0.32}h${-h * 0.1}l${h * 0.18} ${h * 0.32}h${-h * 0.72}l${h * 0.18} ${-h * 0.32}h${-h * 0.1}l${h * 0.17} ${-h * 0.32}h${-h * 0.09}z`
const FAR = [40, 130, 205, 330, 420, 560, 640, 770, 850, 960].map((x, i) => fir(x, 52 + (i * 17) % 22, 74 + (i * 11) % 24)).join('')
const NEAR = [85, 270, 495, 705, 910].map((x, i) => fir(x, 58 + (i * 13) % 20, 96 + (i * 19) % 26)).join('')

/** Neve, lucine e bosco innevato dietro a ogni schermata: TV, telefoni e Regia. */
export const Backdrop = () => (
  <div className="backdrop" aria-hidden="true">
    <svg viewBox="0 0 1000 200" preserveAspectRatio="xMidYMax slice">
      <path fill="#1a3a4d" d={FAR} />
      <path fill="#23475f" d="M0 128Q160 96 330 122T660 116T1000 126V200H0z" />
      <path fill="#17493d" d={NEAR} />
      <path fill="#c9dcec" d="M0 170Q140 146 300 164T620 158T1000 166V200H0z" />
    </svg>
    <Snow />
    <Lights />
  </div>
)

interface Spark { x: number; y: number; vx: number; vy: number; life: number; color: string }
const COLORS = ['#f2c14e', '#ff5d5d', '#5fd38d', '#6ec6ff', '#ffffff', '#ff9ff3']

export function Fireworks() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')
    if (!ctx || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const resize = () => { canvas.width = innerWidth; canvas.height = innerHeight }
    resize()
    addEventListener('resize', resize)
    let sparks: Spark[] = []
    let last = performance.now()
    let wait = 0
    let frame = requestAnimationFrame(function draw(now) {
      frame = requestAnimationFrame(draw)
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      wait -= dt
      if (wait <= 0 && sparks.length < 260) {
        wait = 0.5 + Math.random() * 0.6
        const x = canvas.width * (0.1 + Math.random() * 0.8)
        const y = canvas.height * (0.1 + Math.random() * 0.45)
        const color = COLORS[Math.floor(Math.random() * COLORS.length)]
        const power = canvas.height * (0.18 + Math.random() * 0.15)
        for (let i = 0; i < 44; i++) {
          const a = (i / 44) * Math.PI * 2
          const v = power * (0.5 + Math.random() * 0.5)
          sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, color })
        }
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      const size = Math.max(3, canvas.height / 170)
      for (const s of sparks) {
        s.x += s.vx * dt
        s.y += s.vy * dt
        s.vx *= 1 - dt
        s.vy += canvas.height * 0.15 * dt
        s.life -= dt * 0.6
        ctx.globalAlpha = Math.max(0, s.life)
        ctx.fillStyle = s.color
        ctx.fillRect(s.x, s.y, size, size)
      }
      sparks = sparks.filter((s) => s.life > 0)
    })
    return () => { cancelAnimationFrame(frame); removeEventListener('resize', resize) }
  }, [])
  return <canvas className="fireworks" ref={ref} aria-hidden="true" />
}

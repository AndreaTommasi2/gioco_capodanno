import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { INKS, PAPER, type DrawMessage, type Stroke } from '../net/drawing'
import { load, save } from '../net/session'
import { Sketch } from '../Sketch'

const SEND_MS = 180
/** Ogni tanto si rimanda tutto: ripara i pezzi persi e serve a una TV appena ricaricata. */
const FULL_MS = 4000
const MIN_STEP = 3

export function DrawPad({ drawingKey, send }: { drawingKey: string; send: (m: DrawMessage) => void }) {
  const [strokes, setStrokes] = useState<Stroke[]>(() => {
    const last = load<{ key: string; strokes: Stroke[] }>('drawing')
    return last?.key === drawingKey ? last.strokes : []
  })
  const [ink, setInk] = useState(0)
  const now = useRef(strokes)
  /** Numeri del tratto in corso gia' spediti. */
  const sent = useRef(0)
  const active = useRef<number | null>(null)
  const post = useRef(send)
  post.current = send

  const show = (next: Stroke[]) => { now.current = next; setStrokes(next) }
  const sendAll = () => {
    save('drawing', { key: drawingKey, strokes: now.current })
    post.current({ key: drawingKey, all: now.current })
    sent.current = now.current[now.current.length - 1]?.p.length ?? 0
  }
  useEffect(() => {
    const piece = setInterval(() => {
      const n = now.current.length - 1
      const stroke = now.current[n]
      if (active.current === null || !stroke || stroke.p.length <= sent.current) return
      post.current({ key: drawingKey, n, from: sent.current, stroke: { c: stroke.c, p: stroke.p.slice(sent.current) } })
      sent.current = stroke.p.length
    }, SEND_MS)
    const full = setInterval(() => { if (now.current.length) sendAll() }, FULL_MS)
    return () => { clearInterval(piece); clearInterval(full) }
  }, [drawingKey])

  const at = (e: PointerEvent<SVGSVGElement>): [number, number] => {
    const box = e.currentTarget.getBoundingClientRect()
    const clamp = (v: number, max: number) => Math.round(Math.min(max, Math.max(0, v)))
    return [clamp(((e.clientX - box.left) / box.width) * PAPER.w, PAPER.w), clamp(((e.clientY - box.top) / box.height) * PAPER.h, PAPER.h)]
  }
  const down = (e: PointerEvent<SVGSVGElement>) => {
    // Un secondo dito non deve collegare due tratti lontani.
    if (active.current !== null) return
    active.current = e.pointerId
    e.currentTarget.setPointerCapture(e.pointerId)
    sent.current = 0
    show([...now.current, { c: ink, p: at(e) }])
  }
  const move = (e: PointerEvent<SVGSVGElement>) => {
    if (active.current !== e.pointerId) return
    const [x, y] = at(e)
    const last = now.current[now.current.length - 1]
    const n = last.p.length
    if (Math.hypot(x - last.p[n - 2], y - last.p[n - 1]) < MIN_STEP) return
    show([...now.current.slice(0, -1), { c: last.c, p: [...last.p, x, y] }])
  }
  const up = (e: PointerEvent<SVGSVGElement>) => {
    if (active.current !== e.pointerId) return
    active.current = null
    sendAll()
  }
  const change = (next: Stroke[]) => { active.current = null; show(next); sendAll() }

  return (
    <>
      <Sketch strokes={strokes} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label="Foglio da disegno" />
      <div className="inks">
        {INKS.map((color, i) => (
          <button key={color} type="button" aria-label={`Colore ${i + 1}`} aria-pressed={ink === i} style={{ background: color }} onClick={() => setInk(i)} />
        ))}
        <button type="button" aria-label="Annulla l'ultimo tratto" disabled={!strokes.length} onClick={() => change(strokes.slice(0, -1))}>↩️</button>
        <button type="button" aria-label="Cancella tutto" disabled={!strokes.length} onClick={() => change([])}>🗑️</button>
      </div>
    </>
  )
}

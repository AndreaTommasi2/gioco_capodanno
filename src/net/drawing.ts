import { useSyncExternalStore } from 'react'

/** Foglio di Scarabocchio, in unita' indipendenti dallo schermo. */
export const PAPER = { w: 400, h: 300 }
export const INKS = ['#1b1b1b', '#d6323e', '#1c7043', '#2a5d9c', '#e0a100']

/** Un tratto: colore e punti x, y, x, y… */
export interface Stroke { c: number; p: number[] }
/**
 * all: tutto il disegno. Altrimenti un pezzo del tratto n, dal punto from in poi: applicarlo due volte non cambia nulla.
 * Il disegno viaggia solo in diretta e non passa dal DB: se un pezzo si perde, lo ripara il prossimo invio completo.
 */
export type DrawMessage = { key: string } & ({ all: Stroke[] } | { n: number; from: number; stroke: Stroke })

const BLANK: Stroke[] = []
let sheet: { key: string; strokes: Stroke[] } = { key: '', strokes: BLANK }
const watchers = new Set<() => void>()

export function receiveDrawing(message: unknown): void {
  const m = message as DrawMessage | null
  if (typeof m?.key !== 'string') return
  const strokes = m.key === sheet.key ? [...sheet.strokes] : []
  if ('all' in m) sheet = { key: m.key, strokes: m.all }
  else {
    while (strokes.length < m.n) strokes.push({ c: 0, p: [] })
    strokes[m.n] = { c: m.stroke.c, p: [...(strokes[m.n]?.p.slice(0, m.from) ?? []), ...m.stroke.p] }
    sheet = { key: m.key, strokes }
  }
  watchers.forEach((w) => w())
}
const watch = (w: () => void) => { watchers.add(w); return () => { watchers.delete(w) } }
/** Il disegno di questo giro, aggiornato in diretta. */
export function useDrawing(key: string): Stroke[] {
  const now = useSyncExternalStore(watch, () => sheet)
  return now.key === key ? now.strokes : BLANK
}

import type { ReactNode, SVGProps } from 'react'
import { INKS, PAPER, type Stroke } from './net/drawing'

/** Il foglio: lo stesso disegno sul telefono di chi disegna e sulla TV. */
export function Sketch({ strokes, children, ...svg }: { strokes: Stroke[]; children?: ReactNode } & SVGProps<SVGSVGElement>) {
  return (
    <svg className="sketch" viewBox={`0 0 ${PAPER.w} ${PAPER.h}`} {...svg}>
      {strokes.map(({ c, p }, i) => (
        // Un tocco singolo deve lasciare un puntino.
        <polyline key={i} points={(p.length === 2 ? [...p, p[0] + 0.1, p[1]] : p).join(' ')} stroke={INKS[c] ?? INKS[0]} />
      ))}
      {children}
    </svg>
  )
}

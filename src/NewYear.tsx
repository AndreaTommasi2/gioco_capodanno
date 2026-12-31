import { useCountdown } from './net/hooks'

const DAY = 86_400
const two = (n: number) => String(n).padStart(2, '0')

/** Il vero conto alla rovescia, sull'orologio della Regia. Quando scocca l'ora resta l'augurio. */
export function NewYear({ at, clockOffset }: { at: number | null; clockOffset: number }) {
  const left = useCountdown(at, clockOffset)
  if (at === null || left === null) return null
  // Mezza giornata oltre la mezzanotte: l'anno giusto qualunque sia il fuso di questo schermo.
  const coming = new Date(at + DAY * 500).getFullYear()
  if (left > DAY) return <p className="festive">Buon {coming - 1}! 🥂</p>
  if (left === 0) return <p className="festive newyear">🎆 Buon {coming}! 🎆</p>
  if (left <= 10) return <p className="timer">{left}</p>
  const clock = `${two(Math.floor(left / 3600))}:${two(Math.floor(left / 60) % 60)}:${two(left % 60)}`
  return <p className="countdown">Al {coming} mancano <b>{clock}</b></p>
}

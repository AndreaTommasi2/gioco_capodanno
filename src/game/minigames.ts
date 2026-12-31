import type { Award } from './scoring'
import { inSeconds } from './text'
import type { TurnKind } from './turns'
import type { Mini, MiniResult, MiniSecret, MinigameKind, Player } from './types'

/** 3-2-1 prima di ogni prova. */
export const LEAD_MS = 3500
export const CLOCK_VISIBLE_MS = 1500
/** Sotto questa soglia nessuno reagisce davvero: ha tirato a indovinare. */
export const HUMAN_MS = 100
export const FALSE_START = 'false'
const RANK_POINTS = [30, 20, 10, 0]
/** Mezzanotte: 5 punti al secondo, piu' un premio a chi brinda per ultimo senza far saltare il tappo. */
export const potAt = (ms: number) => Math.floor(Math.max(0, ms) / 200)
export const LAST_TOAST = 20

/** Le prove in un colpo solo; quelle a giri sono in turns.ts. */
export type SingleKind = Exclude<MinigameKind, TurnKind>

/** Prepara la prova. Gli istanti sono secondo l'orologio della Regia. */
export function setupMini(kind: SingleKind, now: number, rng: () => number): { mini: Mini; deadline: number } {
  const startAt = now + LEAD_MS
  const base = { kind, stage: 'play' as const, startAt, results: [] }
  switch (kind) {
    case 'clock': {
      const target = 5000 + Math.floor(rng() * 5) * 1000
      return { mini: { ...base, target }, deadline: startAt + target + 6000 }
    }
    case 'reflex': {
      const goAt = startAt + 3000 + Math.floor(rng() * 8000)
      return { mini: { ...base, goAt }, deadline: goAt + 5000 }
    }
    case 'midnight': {
      const popMs = 5000 + Math.floor(rng() * 17_000)
      return { mini: { ...base, popMs }, deadline: startAt + popMs + 4000 }
    }
  }
}

/** Formato delle risposte: ms | 'false'. Null se non valida. */
export function parseAnswer(mini: Mini, value: string): string | null {
  switch (mini.kind) {
    case 'midnight':
    case 'clock': return /^\d{1,6}$/.test(value) ? value : null
    case 'reflex': return value === FALSE_START || /^\d{1,6}$/.test(value) ? value : null
    default: return null
  }
}

/** Il tempo misurato dal telefono; -1 se ha toccato prima del verde. */
export function pressedAt(mini: Mini, answer: string): number {
  return mini.kind === 'reflex' && !(Number(answer) >= HUMAN_MS) ? -1 : Number(answer)
}

/** Punti per posizione; a parita' di risultato, stessi punti. scores: piu' basso e' meglio. */
function rank(scores: Record<string, number>, points: number[]): Record<string, number> {
  const all = Object.values(scores)
  return Object.fromEntries(Object.entries(scores).map(([id, x]) => [id, points[all.filter((y) => y < x).length] ?? 0]))
}

export function scoreMini(
  mini: Mini, secret: MiniSecret, players: Player[], multiplier: number,
): { results: MiniResult[]; awards: Award[]; times: Record<string, number> } {
  const points: Record<string, number> = {}
  const texts: Record<string, string> = {}
  const { answers } = secret
  const times = Object.fromEntries(Object.keys(answers).map((id) => [id, pressedAt(mini, answers[id])]))

  if (mini.kind === 'clock') {
    const target = mini.target!
    const gap = (id: string) => Math.abs(Number(answers[id]) - target)
    Object.assign(points, rank(Object.fromEntries(Object.keys(answers).map((id) => [id, gap(id)])), RANK_POINTS))
    for (const id of Object.keys(answers)) {
      const diff = Number(answers[id]) - target
      texts[id] = `${inSeconds(Number(answers[id]))} s (${diff < 0 ? '−' : '+'}${inSeconds(Math.abs(diff))})`
    }
  }
  if (mini.kind === 'reflex') {
    const valid = Object.keys(answers).filter((id) => times[id] >= 0)
    Object.assign(points, rank(Object.fromEntries(valid.map((id) => [id, Number(answers[id])])), RANK_POINTS))
    for (const id of Object.keys(answers)) texts[id] = valid.includes(id) ? `${answers[id]} ms` : '🚫 Falsa partenza'
  }
  if (mini.kind === 'midnight') {
    const safe = Object.keys(answers).filter((id) => Number(answers[id]) < mini.popMs!)
    const last = Math.max(...safe.map((id) => Number(answers[id])))
    for (const { id } of players) {
      const ms = Number(answers[id])
      if (!safe.includes(id)) texts[id] = '💥 Travolto dal tappo'
      else {
        const bonus = ms === last
        points[id] = potAt(ms) + (bonus ? LAST_TOAST : 0)
        texts[id] = `🥂 Brinda a ${inSeconds(ms)} s${bonus ? ` · ultimo brindisi +${LAST_TOAST}` : ''}`
      }
    }
  }
  const results = players
    .map(({ id }) => ({ playerId: id, text: texts[id] ?? 'Nessuna risposta', points: (points[id] ?? 0) * multiplier }))
    .sort((a, b) => b.points - a.points)
  const awards = results.filter((r) => r.points > 0).map(({ playerId, points: p }) => ({ playerId, points: p, reason: 'Minigioco' }))
  return { results, awards, times }
}

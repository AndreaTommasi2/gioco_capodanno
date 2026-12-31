import type { Award } from './scoring'
import type { Mini, MiniResult, MiniSecret, MinigameKind, Option, Player } from './types'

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
/** Chi di noi: punti a chi vota come la maggioranza, doppi se tutti d'accordo. */
const WHO_POINTS = 5
export const WHO_QUESTIONS = 5
export const WHO_MS = 20_000

export const formatNumber = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, '.')
const seconds = (ms: number) => (ms / 1000).toFixed(2).replace('.', ',')

/** Prepara la prova. Gli istanti sono secondo l'orologio della Regia. */
export function setupMini(kind: MinigameKind, now: number, rng: () => number, question?: string): { mini: Mini; deadline: number } {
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
    case 'who':
      return { mini: { ...base, startAt: now, question, index: 0, total: WHO_QUESTIONS }, deadline: now + WHO_MS }
    case 'midnight': {
      const popMs = 5000 + Math.floor(rng() * 17_000)
      return { mini: { ...base, popMs }, deadline: startAt + popMs + 4000 }
    }
    case 'estimate':
      return { mini: { ...base, startAt: now, question }, deadline: now + 40_000 }
  }
}
export const BET_MS = 25_000

/** Formato delle risposte: ms | 'false' | intero | id del giocatore votato. Null se non valida. */
export function parseAnswer(mini: Mini, value: string, players: Player[]): string | null {
  switch (mini.kind) {
    case 'midnight':
    case 'clock': return /^\d{1,6}$/.test(value) ? value : null
    case 'reflex': return value === FALSE_START || /^\d{1,6}$/.test(value) ? value : null
    case 'who': return players.some((p) => p.id === value) ? value : null
    case 'estimate': return /^\d{1,12}$/.test(value) ? String(Number(value)) : null
  }
}

/** Conta i voti di una domanda. Con tutti voti diversi non c'e' maggioranza; 2 a 2 vale per entrambi. */
export function tallyWho(answers: Record<string, string>, players: Player[]) {
  const votes = Object.values(answers)
  const count = (id: string) => votes.filter((v) => v === id).length
  const counts = players.map(({ id }) => ({ playerId: id, votes: count(id) })).sort((a, b) => b.votes - a.votes)
  const top = counts[0]?.votes ?? 0
  const winners = top >= 2 ? Object.keys(answers).filter((id) => count(answers[id]) === top) : []
  const unanimous = players.length > 2 && top === players.length
  return { counts, winners, points: unanimous ? WHO_POINTS * 2 : WHO_POINTS }
}

/** Stime uguali diventano una sola opzione. In ordine crescente, senza autori. */
export function buildBets(answers: Record<string, string>): { options: Option[]; values: Record<string, number> } {
  const numbers = Object.values(answers).map(Number).filter((n, i, all) => all.indexOf(n) === i).sort((a, b) => a - b)
  const values: Record<string, number> = {}
  const options = numbers.map((n, i) => {
    const id = 'ABCDEFGH'[i]
    values[id] = n
    return { id, text: formatNumber(n) }
  })
  return { options, values }
}

/** Punti per posizione; a parita' di risultato, stessi punti. scores: piu' basso e' meglio. */
function rank(scores: Record<string, number>, points: number[]): Record<string, number> {
  const all = Object.values(scores)
  return Object.fromEntries(Object.entries(scores).map(([id, x]) => [id, points[all.filter((y) => y < x).length] ?? 0]))
}

export function scoreMini(
  mini: Mini, secret: MiniSecret, players: Player[], bets: Record<string, string>, multiplier: number,
): { results: MiniResult[]; awards: Award[] } {
  const points: Record<string, number> = {}
  const texts: Record<string, string> = {}
  const { answers } = secret

  if (mini.kind === 'clock') {
    const target = mini.target!
    const gap = (id: string) => Math.abs(Number(answers[id]) - target)
    Object.assign(points, rank(Object.fromEntries(Object.keys(answers).map((id) => [id, gap(id)])), RANK_POINTS))
    for (const id of Object.keys(answers)) {
      const diff = Number(answers[id]) - target
      texts[id] = `${seconds(Number(answers[id]))} s (${diff < 0 ? '−' : '+'}${seconds(Math.abs(diff))})`
    }
  }
  if (mini.kind === 'reflex') {
    const valid = Object.keys(answers).filter((id) => answers[id] !== FALSE_START && Number(answers[id]) >= HUMAN_MS)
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
        texts[id] = `🥂 Brinda a ${seconds(ms)} s${bonus ? ` · ultimo brindisi +${LAST_TOAST}` : ''}`
      }
    }
  }
  if (mini.kind === 'who') {
    const asked = mini.index! + (mini.stage === 'show' ? 1 : 0)
    for (const { id } of players) {
      points[id] = secret.scores?.[id] ?? 0
      texts[id] = `in sintonia ${secret.hits?.[id] ?? 0} su ${asked}`
    }
  }
  if (mini.kind === 'estimate') {
    const gap = (n: number) => Math.abs(n - secret.answer!)
    const best = Math.min(...Object.values(answers).map((a) => gap(Number(a))))
    for (const { id } of players) {
      const bet = secret.values[bets[id]]
      const own = answers[id]
      if (own === undefined && bet === undefined) continue
      points[id] = (own !== undefined && gap(Number(own)) === best ? 20 : 0) + (bet !== undefined && gap(bet) === best ? 10 : 0)
      texts[id] = [own !== undefined && `stima ${formatNumber(Number(own))}`, bet !== undefined && `punta su ${formatNumber(bet)}`]
        .filter(Boolean).join(' · ')
    }
  }

  const results = players
    .map(({ id }) => ({ playerId: id, text: texts[id] ?? 'Nessuna risposta', points: (points[id] ?? 0) * multiplier }))
    .sort((a, b) => b.points - a.points)
  const awards = results.filter((r) => r.points > 0).map(({ playerId, points: p }) => ({ playerId, points: p, reason: 'Minigioco' }))
  return { results, awards }
}

import type { Award } from './scoring'
import { shuffle } from './random'
import { clean, inSeconds, MAX_ANSWER, same, similar } from './text'
import type {
  Author, Decks, Gift, GameState, Mini, MiniResult, MinigameKind, MiniSecret, Option, Player, Rejection, Secret, Turn,
} from './types'

/**
 * Minigiochi a giri: per ogni giro si gioca (play), a volte c'e' un secondo passo (voto o furto),
 * poi il tabellone mostra com'e' andata (show). I punti del round si danno tutti alla fine.
 */
export const TURN_MS = {
  who: 20_000, facts: 15_000, quiz: 20_000, emoji: 40_000, mime: 45_000, gifts: 20_000, joke: 60_000, taboo: 45_000, draw: 60_000,
  // Gli indizi si danno a voce: avanza la Regia quando hanno parlato tutti.
  impostor: 0,
}
export type TurnKind = keyof typeof TURN_MS
export const isTurnKind = (kind?: MinigameKind): kind is TurnKind => !!kind && kind in TURN_MS
/** Il tempo di leggere la propria parola prima che parta il cronometro. */
export const PREP_MS = 6000
export const hasPrep = (kind?: MinigameKind) => kind === 'mime' || kind === 'taboo' || kind === 'draw'
/** Uno conduce e gli altri scrivono la risposta. */
export const isGuessing = (kind?: MinigameKind) => kind === 'taboo' || kind === 'draw'
const VOTE_MS = 30_000
const STEAL_MS = 20_000

export const WHO_QUESTIONS = 7
export const FACTS = 10
export const QUIZ_QUESTIONS = 4
export const JOKES = 4
const IMPOSTOR_TURNS = 2
const GIFT_TURNS = 3

/** Chi di noi: punti a chi vota come la maggioranza, doppi se tutti d'accordo. */
const WHO_POINTS = 5
export const FACT_POINTS = { right: 4, first: 2 }
export const QUIZ_POINTS = 10
export const EMOJI_POINTS = [8, 6, 4, 2]
export const MIME_POINTS = { guess: 10, actor: 5 }
export const JOKE_POINTS = 10
/** Parola Proibita e Scarabocchio: chi indovina prende come nei film, chi conduce per ogni risposta giusta. */
export const LEAD_POINTS = 5
export const IMPOSTOR_POINTS = { found: 10, safe: 20 }
export const GIFT_POINTS: Record<Gift, number> = { big: 20, small: 10, coal: -10, steal: 10 }
export const GIFT_TEXT: Record<Gift, string> = { big: 'Regalone', small: 'Regalino', coal: 'Carbone', steal: 'Ruba punti' }
const GIFTS: Gift[] = ['big', 'small', 'coal', 'steal']
const PARCELS = ['Rosso', 'Verde', 'Blu', 'Oro']
/** Quanti tentativi sbagliati restano sul tabellone, e quanto lunghi. */
const WRONG = { kept: 6, length: 40 }

const letters = (texts: string[]): Option[] => texts.map((text, i) => ({ id: 'ABCDEFGH'[i], text }))

/** Prende le prime n carte e le rimette in fondo: ripetendo la prova ne escono di nuove. */
function draw<T>(deck: T[], n: number, fits: (card: T) => boolean = () => true): [T[], T[]] {
  const taken = deck.filter(fits).slice(0, n)
  return [taken, [...deck.filter((c) => !taken.includes(c)), ...taken]]
}

/** star: il protagonista di "Quanto mi conosci?". A Dicembre i film sono quelli di Natale. */
export function drawTurns(
  kind: TurnKind, december: boolean, decks: Decks, players: Player[], star: string | undefined, rng: () => number,
): { turns: Turn[]; decks: Decks } {
  switch (kind) {
    case 'who': {
      const [cards, who] = draw(decks.who, WHO_QUESTIONS)
      return { turns: cards.map((question) => ({ question })), decks: { ...decks, who } }
    }
    case 'facts': {
      const [cards, facts] = draw(decks.facts, FACTS)
      const options = letters(['Vero', 'Balla'])
      return { turns: shuffle(cards, rng).map((f) => ({ question: f.text, options, accept: [f.truth ? 'A' : 'B'], note: f.note })), decks: { ...decks, facts } }
    }
    case 'quiz': {
      const [cards, quiz] = draw(decks.quiz, QUIZ_QUESTIONS)
      return { turns: cards.map((q) => ({ question: q.question, options: letters([q.a, q.b]), playerId: star })), decks: { ...decks, quiz } }
    }
    case 'emoji': {
      const films = decks.films.filter((f) => f.pack === (december ? 'natale' : 'famosi'))
      return { turns: films.map((f) => ({ question: f.emoji, accept: f.titles })), decks }
    }
    case 'mime': {
      const options = letters(shuffle(decks.mimes, rng).slice(0, 8))
      return { turns: options.length ? shuffle(players, rng).map((p) => ({ options, playerId: p.id })) : [], decks }
    }
    case 'gifts': {
      const options = letters(PARCELS)
      return { turns: Array.from({ length: GIFT_TURNS }, () => ({ options, gifts: shuffle(GIFTS, rng) })), decks }
    }
    case 'joke': {
      const [cards, jokes] = draw(decks.jokes, JOKES)
      return { turns: cards.map((question) => ({ question })), decks: { ...decks, jokes } }
    }
    case 'taboo': {
      const [cards, taboo] = draw(decks.taboo, players.length)
      const leads = shuffle(players, rng)
      const turns = cards.map(({ accept, banned }, i) => ({ accept, playerId: leads[i].id, hands: { [leads[i].id]: { word: accept[0], banned } } }))
      return { turns, decks: { ...decks, taboo } }
    }
    case 'draw': {
      const [cards, drawings] = draw(decks.drawings, players.length)
      const leads = shuffle(players, rng)
      const turns = cards.map((accept, i) => ({ accept, playerId: leads[i].id, hands: { [leads[i].id]: { word: accept[0] } } }))
      return { turns, decks: { ...decks, drawings } }
    }
    case 'impostor': {
      const [cards, pairs] = draw(decks.pairs, IMPOSTOR_TURNS)
      const suspects = shuffle(players, rng)
      const turns = cards.map((pair, i) => {
        const [common, odd] = shuffle(pair, rng)
        const impostor = suspects[i % suspects.length].id
        return {
          impostor, order: shuffle(players, rng).map((p) => p.id),
          hands: Object.fromEntries(players.map((p) => [p.id, { word: p.id === impostor ? odd : common }])),
        }
      })
      return { turns, decks: { ...decks, pairs } }
    }
  }
}

/** Parte pubblica di un giro: mai soluzioni ne' contenuto dei pacchi (per hands vedi types.ts). */
export function openTurn(kind: TurnKind, index: number, turns: Turn[], now: number, used: string[] = []) {
  const { question, playerId, hands, order, options = [] } = turns[index]
  const startAt = hasPrep(kind) ? now + PREP_MS : now
  const mini: Mini = { kind, stage: 'play', startAt, index, total: turns.length, question, playerId, hands, order, used, results: [] }
  return { mini, options, deadline: TURN_MS[kind] ? startAt + TURN_MS[kind] : null }
}

/** Risposta valida (answer), da rifare (reason) oppure null se malformata. */
export function judge(
  { mini, options, players }: GameState, m: MiniSecret, value: string,
): { answer: string } | { reason: Rejection['reason'] } | null {
  switch (mini!.kind) {
    case 'who': return players.some((p) => p.id === value) ? { answer: value } : null
    case 'taboo':
    case 'draw':
    case 'emoji': {
      if (!clean(value)) return null
      return m.turns![mini!.index!].accept!.some((t) => similar(t, value)) ? { answer: value } : { reason: 'wrong' }
    }
    case 'joke': {
      const answer = clean(value).slice(0, MAX_ANSWER)
      if (!answer) return null
      return Object.values(m.answers).some((other) => same(other, answer)) ? { reason: 'duplicate' } : { answer }
    }
    default:
      return options.some((o) => o.id === value) && !mini!.used?.includes(value) ? { answer: value } : null
  }
}

export const addWrong = (wrong: Mini['wrong'] = [], playerId: string, value: string) =>
  [...wrong, { playerId, text: clean(value).slice(0, WRONG.length) }].slice(-WRONG.kept)

/** Secondo passo del giro, se serve: voto (battute, infiltrato) o scelta di chi derubare. */
export function followUp(s: GameState, secret: Secret, now: number, rng: () => number): { pub: Partial<GameState>; secret: Partial<Secret> } | null {
  const mini = s.mini!
  if (mini.stage !== 'play') return null
  const { answers } = secret.mini
  if (mini.kind === 'impostor') return { pub: { mini: { ...mini, stage: 'vote' }, deadline: now + VOTE_MS }, secret: {} }
  if (mini.kind === 'joke' && Object.keys(answers).length > 1) {
    const authors: Record<string, Author> = {}
    const options = shuffle(Object.entries(answers), rng).map(([authorId, text], i) => {
      const id = 'ABCDEFGH'[i]
      authors[id] = { kind: 'lie', authorId }
      return { id, text }
    })
    return { pub: { options, mini: { ...mini, stage: 'vote' }, deadline: now + VOTE_MS }, secret: { authors } }
  }
  if (mini.kind === 'gifts') {
    const boxes = openBoxes(s, secret)
    if (thievesOf(boxes).length) return { pub: { mini: { ...mini, stage: 'steal', boxes }, deadline: now + STEAL_MS }, secret: {} }
  }
  return null
}
function openBoxes(s: GameState, secret: Secret): NonNullable<Mini['boxes']> {
  const { turns, answers } = secret.mini
  return turns![s.mini!.index!].gifts!.map((gift, i) => ({
    gift, players: s.players.map((p) => p.id).filter((id) => answers[id] === s.options[i].id),
  }))
}
export const thievesOf = (boxes: Mini['boxes']): string[] => boxes?.find((b) => b.gift === 'steal')?.players ?? []

/** Raccoglie i voti di una domanda. Con tutti voti diversi non c'e' maggioranza; 2 a 2 vale per entrambi. */
export function tallyWho(answers: Record<string, string>, players: Player[]) {
  const counts = players
    .map(({ id }) => ({ playerId: id, voters: Object.keys(answers).filter((voter) => answers[voter] === id) }))
    .sort((a, b) => b.voters.length - a.voters.length)
  const top = counts[0]?.voters.length ?? 0
  const winners = top >= 2 ? counts.filter((c) => c.voters.length === top).flatMap((c) => c.voters) : []
  const unanimous = players.length > 2 && top === players.length
  return { counts, winners, points: unanimous ? WHO_POINTS * 2 : WHO_POINTS }
}

/**
 * Chiude il giro. In s.done c'e' chi ha risposto, in ordine di arrivo.
 * hits: quante cose ha azzeccato ciascuno, per il riepilogo finale.
 */
export function closeTurn(s: GameState, secret: Secret): { mini: Mini; scores: Record<string, number>; hits: Record<string, number> } {
  const { done } = s
  const mini = s.mini!
  const { answers, turns } = secret.mini
  const everyone = s.players.map((p) => p.id)
  const name = (id: string) => s.players.find((p) => p.id === id)?.name ?? ''
  const textOf = (id?: string) => s.options.find((o) => o.id === id)?.text
  const after = (id: string) => (mini.times?.[id] === undefined ? '' : ` · ${inSeconds(mini.times[id], 1)} s`)
  const guessed = (id: string) => `✅ ${done.indexOf(id) + 1}º${after(id)}`
  const missed = (id: string) => {
    const last = mini.wrong?.filter((w) => w.playerId === id).pop()
    return last ? `❌ «${last.text}»` : 'Non trovato'
  }
  const scores: Record<string, number> = {}
  const hits: Record<string, number> = {}
  const give = (id: string, points: number, hit = 1) => {
    scores[id] = (scores[id] ?? 0) + points
    hits[id] = (hits[id] ?? 0) + hit
  }
  const rows = (ids: string[], text: (id: string) => string): MiniResult[] =>
    ids.map((id) => ({ playerId: id, text: text(id), points: scores[id] ?? 0 }))
  const close = (patch: Partial<Mini>) => ({ mini: { ...mini, ...patch, stage: 'show' as const }, scores, hits })

  switch (mini.kind) {
    case 'who': {
      const { counts, winners, points } = tallyWho(answers, s.players)
      winners.forEach((id) => give(id, points))
      return close({ counts })
    }
    case 'facts': {
      const { accept, note } = turns![mini.index!]
      const right = done.filter((id) => answers[id] === accept![0])
      right.forEach((id, i) => give(id, FACT_POINTS.right + (i ? 0 : FACT_POINTS.first)))
      const others = [...done, ...everyone.filter((id) => !done.includes(id))].filter((id) => !right.includes(id))
      return close({
        solution: textOf(accept![0]), note,
        turn: rows([...right, ...others], (id) => (answers[id] ? `${right[0] === id ? '⚡ ' : ''}${textOf(answers[id])}${after(id)}` : 'Nessuna risposta')),
      })
    }
    case 'quiz':
    case 'mime': {
      const lead = mini.playerId!
      const truth = answers[lead]
      const others = everyone.filter((id) => id !== lead)
      const right = truth ? others.filter((id) => answers[id] === truth) : []
      const quiz = mini.kind === 'quiz'
      right.forEach((id) => give(id, quiz ? QUIZ_POINTS : MIME_POINTS.guess))
      if (quiz && right.length * 2 > others.length) give(lead, QUIZ_POINTS)
      if (!quiz && right.length) give(lead, MIME_POINTS.actor * right.length, 0)
      return close({
        solution: textOf(truth) ?? '',
        // Solo le frasi del mimo non si ripetono: nel quiz A e B tornano a ogni domanda.
        used: !quiz && truth ? [...mini.used!, truth] : mini.used,
        turn: rows([lead, ...others], (id) => (id === lead ? (quiz ? '⭐ Protagonista' : '🎭 Mimo')
          : answers[id] ? textOf(answers[id]) + (quiz ? '' : after(id)) : 'Nessuna risposta')),
      })
    }
    case 'emoji': {
      done.forEach((id, i) => give(id, EMOJI_POINTS[i] ?? 0))
      const others = everyone.filter((id) => !done.includes(id))
      return close({
        solution: turns![mini.index!].accept![0],
        turn: rows([...done, ...others], (id) => (done.includes(id) ? guessed(id) : missed(id))),
      })
    }
    case 'taboo':
    case 'draw': {
      const lead = mini.playerId!
      done.forEach((id, i) => give(id, EMOJI_POINTS[i] ?? 0))
      if (done.length) give(lead, LEAD_POINTS * done.length, 0)
      const others = everyone.filter((id) => id !== lead && !done.includes(id))
      const role = mini.kind === 'taboo' ? '🗣️ Parlava' : '🎨 Disegnava'
      return close({
        solution: turns![mini.index!].accept![0],
        turn: rows([lead, ...done, ...others], (id) => (id === lead ? role : done.includes(id) ? guessed(id) : missed(id))),
      })
    }
    case 'impostor': {
      const impostor = turns![mini.index!].impostor!
      const others = everyone.filter((id) => id !== impostor)
      const right = others.filter((id) => secret.votes[id] === impostor)
      const caught = right.length * 2 > others.length
      right.forEach((id) => give(id, IMPOSTOR_POINTS.found))
      // Se la Regia salta il voto non c'e' niente da premiare.
      if (!caught && Object.keys(secret.votes).length) give(impostor, IMPOSTOR_POINTS.safe)
      return close({
        impostor, solution: `L'infiltrato era ${name(impostor)}`,
        turn: rows([impostor, ...others], (id) => (id === impostor ? (caught ? '🕵️ Copertura saltata' : '🕵️ Missione compiuta')
          : secret.votes[id] ? `Sospettava di ${name(secret.votes[id])}` : 'Nessun voto')),
      })
    }
    case 'gifts': {
      const boxes = mini.boxes ?? openBoxes(s, secret)
      const notes: Record<string, string[]> = Object.fromEntries(everyone.map((id) => [id, []]))
      for (const { gift, players } of boxes) {
        for (const id of players) {
          const share = Math.trunc(GIFT_POINTS[gift] / players.length)
          const victim = secret.votes[id]
          if (gift !== 'steal') {
            give(id, share)
            notes[id].push(GIFT_TEXT[gift] + (players.length > 1 ? ` diviso in ${players.length}` : ''))
          } else if (victim) {
            give(id, share)
            give(victim, -share, 0)
            notes[id].push(`Ruba ${share} a ${name(victim)}`)
            notes[victim]?.push(`Furto subito −${share}`)
          } else notes[id].push('Non ha rubato a nessuno')
        }
      }
      return close({ boxes, turn: rows(everyone, (id) => notes[id].join(' · ') || 'Nessun pacco').sort((a, b) => b.points - a.points) })
    }
    default: {
      // Battute: una riga per battuta, dalla piu' votata.
      const jokes = s.options.length ? s.options.map((o) => ({ id: o.id, text: o.text, playerId: secret.authors[o.id]?.authorId ?? '' }))
        : Object.entries(answers).map(([playerId, text]) => ({ id: '', text, playerId }))
      const turn = jokes.map(({ id, text, playerId }) => {
        const voters = Object.keys(secret.votes).filter((voter) => secret.votes[voter] === id)
        const points = voters.length * JOKE_POINTS
        if (points) give(playerId, points, voters.length)
        return { playerId, text, points, voters }
      })
      return close({ turn: turn.sort((a, b) => b.points - a.points) })
    }
  }
}

export const addTo = (total: Record<string, number> = {}, more: Record<string, number>) => {
  const out = { ...total }
  for (const id of Object.keys(more)) out[id] = (out[id] ?? 0) + more[id]
  return out
}

/** Riepilogo della prova, quando i giri sono finiti (o la Regia li interrompe). */
export function scoreTurns(mini: Mini, m: MiniSecret, players: Player[], multiplier: number): { results: MiniResult[]; awards: Award[] } {
  const asked = (mini.index ?? 0) + (mini.stage === 'show' ? 1 : 0)
  const text = (id: string): string => {
    const n = m.hits?.[id] ?? 0
    switch (mini.kind) {
      case 'who': return `in sintonia ${n} su ${asked}`
      case 'facts': return `indovinate ${n} su ${asked}`
      case 'quiz': return id === mini.playerId ? `⭐ intesa ${n} su ${asked}` : `indovinate ${n} su ${asked}`
      case 'emoji': return `film ${n} su ${asked}`
      case 'mime': return `frasi indovinate ${n}`
      case 'joke': return `voti ricevuti ${n}`
      case 'taboo': return `parole indovinate ${n}`
      case 'draw': return `disegni riconosciuti ${n}`
      case 'impostor': return `giri vinti ${n} su ${asked}`
      default: return 'bottino finale'
    }
  }
  const results = players
    .map(({ id }) => ({ playerId: id, text: text(id), points: (m.scores?.[id] ?? 0) * multiplier }))
    .sort((a, b) => b.points - a.points)
  const awards = results.filter((r) => r.points).map(({ playerId, points }) => ({ playerId, points, reason: 'Minigioco' }))
  return { results, awards }
}

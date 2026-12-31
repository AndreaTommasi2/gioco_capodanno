import { BET_MS, buildBets, parseAnswer, scoreMini, setupMini, tallyWho, WHO_MS, WHO_QUESTIONS } from './minigames'
import { scoreBluff, type Award } from './scoring'
import { clean, same, similar } from './text'
import type {
  Anecdote, Author, Estimate, Game, GameState, LedgerEntry, MinigameKind, Phase, Player, Prompt, Question, Rejection, RoundPlan, Secret, Submission,
} from './types'

export const MONTHS = [
  'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno',
  'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre',
]
export const LAST_MONTH = 11
/** Casella finale dopo Dicembre. */
export const MIDNIGHT = 12
export const stepName = (month: number) => MONTHS[month] ?? 'Mezzanotte'
export const MAX_PLAYERS = 4
export const MAX_ANSWER = 70

export const DURATIONS: Partial<Record<Phase, number>> = {
  BLUFF_INPUT: 45_000,
  VOTING: 30_000,
}

export type Action =
  | { type: 'START'; questions: Question[]; estimates: Estimate[]; who: string[]; anecdotes: Record<string, Anecdote> }
  /** expect: se presente, l'azione vale solo se siamo ancora in quel passo (evita doppi avanzamenti). */
  | { type: 'NEXT'; expect?: string }
  | { type: 'SUBMISSIONS'; key: string; items: Submission[] }
  | { type: 'REVEAL_NOW' }
  | { type: 'REPEAT_ROUND' }
  | { type: 'MOVE_MONTH'; delta: 1 | -1 }
  | { type: 'BONUS'; playerId: string; points: number }
  | { type: 'SYNC_PLAYERS'; players: Player[] }

const BLANK_ROUND = { prompt: null, done: [], rejected: {}, options: [], revealed: [], revealLeft: 0, mini: null }
const BLANK_SECRET = { bluffs: {}, votes: {}, authors: {}, queue: [], mini: { answers: {}, values: {} } }

export function initialState(): GameState {
  return {
    version: 0, phase: 'LOBBY', month: 0, attempt: 0,
    players: [], rounds: [], ledger: [], deadline: null, ...BLANK_ROUND,
  }
}
export const initialSecret = (): Secret => ({ prompts: [], spare: [], estimates: [], who: [], ...BLANK_SECRET })

export const roundKey = (s: GameState) => `${s.month}-${s.attempt}`
export const stepKey = (s: GameState) => `${roundKey(s)}-${s.phase}-${s.mini?.stage ?? ''}${s.mini?.index ?? ''}-${s.revealLeft}`
export const currentRound = (s: GameState): RoundPlan | undefined => s.rounds[s.month]

/** Chi vota in questo round: tutti tranne il protagonista dell'aneddoto. */
export function votersOf(s: GameState): string[] {
  return s.players.map((p) => p.id).filter((id) => id !== currentRound(s)?.playerId)
}
/** Che cosa si aspetta la Regia dai telefoni in questo momento. */
export type SubmissionKind = 'bluff' | 'vote' | 'mini' | 'bet' | `who${number}`
export function submissionKind(s: GameState): SubmissionKind | null {
  if (s.phase === 'BLUFF_INPUT') return 'bluff'
  if (s.phase === 'VOTING') return 'vote'
  if (s.phase !== 'MINIGAME_PLAY' || !s.mini || s.mini.stage === 'show') return null
  // Ogni domanda di "Chi di noi" ha il suo tipo: nel DB le risposte non si sovrascrivono.
  if (s.mini.kind === 'who') return `who${s.mini.index!}`
  return s.mini.stage === 'bet' ? 'bet' : 'mini'
}
export const expectedPlayers = (s: GameState) => (s.phase === 'VOTING' ? votersOf(s) : s.players.map((p) => p.id))
/** Nelle prove a tempo il conto alla rovescia farebbe da suggerimento. */
export const showsTimer = (s: GameState) => s.phase !== 'MINIGAME_PLAY' || s.mini?.kind === 'estimate' || s.mini?.kind === 'who'
const sum = (entries: LedgerEntry[]) => entries.reduce((n, e) => n + e.points, 0)
export const scoreOf = (s: GameState, playerId: string) => sum(s.ledger.filter((e) => e.playerId === playerId))
export const roundScoreOf = (s: GameState, playerId: string) =>
  sum(s.ledger.filter((e) => e.playerId === playerId && e.kind === 'round' && e.month === s.month))

export function shuffle<T>(items: T[], rng: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const t = out[i]
    out[i] = out[j]
    out[j] = t
  }
  return out
}

const MINIGAMES: MinigameKind[] = ['clock', 'who', 'estimate', 'reflex']

/**
 * bluffMonths (0-11): i mesi dei fatti scelti. Negli altri si alternano minigiochi e aneddoti.
 * Dicembre vale doppio e non e' mai un aneddoto: il protagonista non vota e sarebbe svantaggiato.
 * Se manca un aneddoto, la casella diventa una domanda assurda.
 */
export function buildRounds(players: Player[], bluffMonths: number[], rng: () => number = Math.random): RoundPlan[] {
  const stars = shuffle(players.filter((p) => p.ready), rng).slice(0, MAX_PLAYERS)
  const minigames = [...MINIGAMES]
  let gameTurn = bluffMonths.includes(LAST_MONTH)
  const year = MONTHS.map((_, month): RoundPlan => {
    if (bluffMonths.includes(month)) return { type: 'bluff' }
    const minigame = gameTurn ? minigames.shift() : undefined
    gameTurn = !gameTurn
    if (minigame) return { type: 'minigame', minigame }
    const star = stars.shift()
    return star ? { type: 'anecdote', playerId: star.id } : { type: 'bluff' }
  })
  return [...year, { type: 'minigame', minigame: 'midnight' }]
}

/** Toglie da spare la domanda del mese (0-11); se non c'e', una di un mese che non la usera'. */
function takeQuestion(spare: Prompt[], month: number, reserved: number[]): Prompt | null {
  let i = spare.findIndex((q) => q.month === month + 1)
  if (i < 0) i = spare.findIndex((q) => !reserved.includes((q.month ?? 0) - 1))
  if (i < 0) i = 0
  return spare.splice(i, 1)[0] ?? null
}

function assignPrompts(rounds: RoundPlan[], questions: Question[], anecdotes: Record<string, Anecdote>) {
  const spare: Prompt[] = questions.map(({ month, question, truth, decoys }) => ({ month, question, truth, decoys }))
  const reserved = rounds.flatMap((r, i) => (r.type === 'bluff' ? [i] : []))
  const prompts = rounds.map((r, i): Prompt | null => {
    if (r.type === 'minigame') return null
    const a = r.playerId ? anecdotes[r.playerId] : undefined
    return a ? { question: a.question, truth: a.truth, decoys: [a.decoy] } : takeQuestion(spare, i, reserved)
  })
  return { prompts, spare }
}

/** Verita' + bugie, piu' le riserve finche' le opzioni sono una in piu' dei giocatori. */
function buildOptions(s: GameState, secret: Secret, rng: () => number) {
  const prompt = secret.prompts[s.month]
  if (!prompt) return { options: [], authors: {} }
  const items: (Author & { text: string })[] = [
    { kind: 'truth', text: clean(prompt.truth) },
    ...Object.entries(secret.bluffs).map(([authorId, text]) => ({ kind: 'lie' as const, authorId, text })),
  ]
  for (const decoy of prompt.decoys) {
    if (items.length > s.players.length) break
    if (!items.some((i) => similar(i.text, decoy))) items.push({ kind: 'decoy', text: clean(decoy) })
  }
  const authors: Record<string, Author> = {}
  const options = shuffle(items, rng).map(({ text, ...author }, i) => {
    const id = 'ABCDEFGH'[i]
    authors[id] = author
    return { id, text }
  })
  return { options, authors }
}

/** Prima le bugie senza voti tutte insieme, poi quelle votate dalla meno alla piu' creduta, infine la verita'. */
function buildQueue(secret: Secret): string[][] {
  const count = (id: string) => Object.values(secret.votes).filter((v) => v === id).length
  const ids = Object.keys(secret.authors)
  const lies = ids.filter((id) => secret.authors[id].kind !== 'truth')
  const ignored = lies.filter((id) => count(id) === 0)
  const voted = lies.filter((id) => count(id) > 0).sort((a, b) => count(a) - count(b))
  return [ignored, ...voted.map((id) => [id]), ids.filter((id) => secret.authors[id].kind === 'truth')]
    .filter((group) => group.length)
}

const withoutRoundPoints = (ledger: LedgerEntry[], month: number) =>
  ledger.filter((e) => !(e.kind === 'round' && e.month === month))

/** Unica funzione che cambia lo stato. La esegue solo la Regia. Se non cambia nulla restituisce g. */
export function reduce(g: Game, a: Action, now: number, rng: () => number = Math.random): Game {
  const s = g.pub
  const commit = (pub: Partial<GameState>, secret: Partial<Secret> = {}): Game => ({
    pub: { ...s, ...pub, version: s.version + 1 },
    secret: { ...g.secret, ...secret },
  })
  const enter = (phase: Phase, pub: Partial<GameState> = {}, secret: Partial<Secret> = {}): Game => {
    const duration = DURATIONS[phase]
    return commit({ phase, deadline: duration ? now + duration : null, done: [], rejected: {}, ...pub }, secret)
  }
  const intro = (pub: Partial<GameState>) => enter('ROUND_INTRO', { ...BLANK_ROUND, ...pub }, BLANK_SECRET)
  const playing = s.phase !== 'LOBBY' && s.phase !== 'FINISHED'

  function startRound(): Game {
    // I punti del mese si azzerano solo quando lo si rigioca davvero, non quando ci si passa sopra.
    const ledger = withoutRoundPoints(s.ledger, s.month)
    const kind = currentRound(s)?.minigame
    if (kind) {
      const unused = g.secret.estimates.filter((e) => !e.used)
      const chosen = kind === 'estimate'
        ? unused.find((e) => e.month === s.month + 1) ?? unused[0] ?? g.secret.estimates[0] : undefined
      const questions = kind === 'who' ? g.secret.who.slice(0, WHO_QUESTIONS) : undefined
      const { mini, deadline } = setupMini(kind, now, rng, chosen?.question ?? questions?.[0])
      if (questions) mini.total = questions.length
      return enter('MINIGAME_PLAY', { ledger, mini, deadline }, {
        mini: { answers: {}, values: {}, answer: chosen?.answer, questions },
        // Le domande usate tornano in fondo: ripetendo il round ne escono di nuove.
        who: questions ? [...g.secret.who.slice(questions.length), ...questions] : g.secret.who,
        estimates: g.secret.estimates.map((e) => (e === chosen ? { ...e, used: true } : e)),
      })
    }
    const prompts = [...g.secret.prompts]
    const spare = [...g.secret.spare]
    if (prompts[s.month]?.burned && currentRound(s)?.type === 'bluff' && spare.length) {
      prompts[s.month] = takeQuestion(spare, s.month, [])
    }
    return enter('BLUFF_INPUT', { ledger, prompt: prompts[s.month]?.question ?? null }, { prompts, spare })
  }
  function startVoting(secret: Secret): Game {
    const { options, authors } = buildOptions(s, secret, rng)
    return enter('VOTING', { options }, { ...secret, authors })
  }
  function startReveal(secret: Secret): Game {
    // "Rivela subito" durante la scrittura: le opzioni non esistono ancora.
    const built = s.phase === 'BLUFF_INPUT' ? buildOptions(s, secret, rng) : { options: s.options, authors: secret.authors }
    const full = { ...secret, authors: built.authors }
    const queue = buildQueue(full)
    return enter('REVEAL', { options: built.options, revealLeft: queue.length }, { ...full, queue })
  }
  const multiplier = s.month === LAST_MONTH ? 2 : 1
  const withAwards = (awards: Award[]) =>
    [...s.ledger, ...awards.map((x): LedgerEntry => ({ ...x, kind: 'round', month: s.month }))]

  /** Asta: dopo le stime si scommette, se ce ne sono almeno due diverse. Chi di noi: voti, poi domanda dopo. */
  function endMini(secret: Secret): Game {
    if (s.mini?.kind === 'who') {
      const m = secret.mini
      if (s.mini.stage === 'play') {
        const { counts, winners, points } = tallyWho(m.answers, s.players)
        const scores = { ...m.scores }
        const hits = { ...m.hits }
        for (const id of winners) {
          scores[id] = (scores[id] ?? 0) + points
          hits[id] = (hits[id] ?? 0) + 1
        }
        return enter('MINIGAME_PLAY', { mini: { ...s.mini, stage: 'show', counts } },
          { ...secret, mini: { ...m, answers: {}, scores, hits } })
      }
      const index = s.mini.index! + 1
      const question = m.questions?.[index]
      if (question) {
        return enter('MINIGAME_PLAY',
          { mini: { ...s.mini, stage: 'play', index, question, counts: undefined }, deadline: now + WHO_MS }, secret)
      }
    }
    if (s.mini?.kind === 'estimate' && s.mini.stage === 'play') {
      const { options, values } = buildBets(secret.mini.answers)
      if (options.length > 1) {
        return enter('MINIGAME_PLAY', { options, mini: { ...s.mini, stage: 'bet' }, deadline: now + BET_MS },
          { ...secret, mini: { ...secret.mini, values } })
      }
    }
    return revealMini(secret)
  }
  function revealMini(secret: Secret): Game {
    if (!s.mini) return enter('REVEAL')
    const { results, awards } = scoreMini(s.mini, secret.mini, s.players, secret.votes, multiplier)
    return enter('REVEAL', { mini: { ...s.mini, results, answer: secret.mini.answer }, ledger: withAwards(awards) }, secret)
  }
  function revealGroups(n: number): Game {
    const { votes, authors, queue, prompts } = g.secret
    const shown = queue.slice(0, n).flat().map((id) => ({
      id, ...authors[id], voters: Object.keys(votes).filter((p) => votes[p] === id),
    }))
    const left = queue.slice(n)
    const pub: Partial<GameState> = { revealed: [...s.revealed, ...shown], revealLeft: left.length }
    if (left.length) return commit(pub, { queue: left })
    // Con la verita' si assegnano i punti e la domanda e' bruciata.
    const awards = scoreBluff(votersOf(s), votes, authors, multiplier)
    return commit(
      { ...pub, ledger: withAwards(awards) },
      { queue: left, prompts: prompts.map((p, i) => (p && i === s.month ? { ...p, burned: true } : p)) },
    )
  }

  function receive(items: Submission[]): Game {
    const kind = submissionKind(s)
    if (!kind) return g
    const expected = expectedPlayers(s)
    const done = [...s.done]
    const rejected = { ...s.rejected }
    const bluffs = { ...g.secret.bluffs }
    const votes = { ...g.secret.votes }
    const mini = { ...g.secret.mini, answers: { ...g.secret.mini.answers } }
    let changed = false

    for (const { playerId, kind: k, payload } of items) {
      if (k !== kind || !expected.includes(playerId) || done.includes(playerId)) continue
      const { value, n } = (payload ?? {}) as { value?: unknown; n?: unknown }
      if (typeof value !== 'string' || typeof n !== 'number' || rejected[playerId]?.n === n) continue
      let reason: Rejection['reason'] | null = null
      if (kind === 'bluff') {
        const text = clean(value).slice(0, MAX_ANSWER)
        if (!text) continue
        if (similar(text, g.secret.prompts[s.month]?.truth ?? '')) reason = 'truth'
        else if (Object.values(bluffs).some((other) => same(other, text))) reason = 'duplicate'
        else bluffs[playerId] = text
      } else if (kind === 'mini' || kind.startsWith('who')) {
        const answer = parseAnswer(s.mini!, value, s.players)
        if (answer === null) continue
        mini.answers[playerId] = answer
      } else if (kind === 'bet') {
        if (mini.values[value] === undefined) continue
        if (mini.values[value] === Number(mini.answers[playerId] ?? NaN)) reason = 'own'
        else votes[playerId] = value
      } else {
        const author = g.secret.authors[value]
        if (!author) continue
        if (author.authorId === playerId) reason = 'own'
        else votes[playerId] = value
      }
      changed = true
      if (reason) rejected[playerId] = { reason, n }
      else {
        done.push(playerId)
        delete rejected[playerId]
      }
    }
    if (!changed) return g
    const secret = { ...g.secret, bluffs, votes, mini }
    if (!expected.every((id) => done.includes(id))) return commit({ done, rejected }, secret)
    if (s.phase === 'MINIGAME_PLAY') return endMini(secret)
    return kind === 'bluff' ? startVoting(secret) : startReveal(secret)
  }

  switch (a.type) {
    case 'START': {
      if (s.phase !== 'LOBBY' || s.players.length < 2) return g
      const main = a.questions.filter((q) => q.main)
      const others = shuffle(a.questions.filter((q) => !q.main), rng)
      const players = s.players.map((p) => ({ ...p, ready: !!a.anecdotes[p.id] }))
      const rounds = buildRounds(players, main.map((q) => q.month - 1), rng)
      return enter('ROUND_INTRO', { rounds, month: 0 },
        { ...assignPrompts(rounds, [...main, ...others], a.anecdotes), estimates: a.estimates, who: a.who })
    }
    case 'NEXT':
      if (a.expect && a.expect !== stepKey(s)) return g
      switch (s.phase) {
        case 'ROUND_INTRO': return startRound()
        case 'BLUFF_INPUT': return startVoting(g.secret)
        case 'VOTING': return startReveal(g.secret)
        case 'MINIGAME_PLAY': return endMini(g.secret)
        case 'REVEAL': return s.revealLeft > 0 ? revealGroups(1)
          // Dopo la Mezzanotte si proclama subito il vincitore.
          : enter(s.month === MIDNIGHT ? 'FINISHED' : 'SCOREBOARD')
        case 'SCOREBOARD': return intro({ month: s.month + 1 })
        default: return g
      }
    case 'SUBMISSIONS':
      return a.key === roundKey(s) ? receive(a.items) : g
    case 'REVEAL_NOW':
      if (s.phase === 'REVEAL' && s.revealLeft > 0) return revealGroups(s.revealLeft)
      if (s.phase === 'BLUFF_INPUT' || s.phase === 'VOTING') return startReveal(g.secret)
      return s.phase === 'MINIGAME_PLAY' ? revealMini(g.secret) : g
    case 'REPEAT_ROUND':
      if (!playing) return g
      return intro({ attempt: s.attempt + 1, ledger: withoutRoundPoints(s.ledger, s.month) })
    case 'MOVE_MONTH': {
      const month = s.month + a.delta
      if (!playing || month < 0 || month > MIDNIGHT) return g
      return intro({ month, attempt: s.attempt + 1 })
    }
    case 'BONUS':
      if (!s.players.some((p) => p.id === a.playerId)) return g
      return commit({
        ledger: [...s.ledger, { playerId: a.playerId, points: a.points, kind: 'manual', month: s.month, reason: 'Regia' }],
      })
    case 'SYNC_PLAYERS':
      return JSON.stringify(a.players) === JSON.stringify(s.players) ? g : commit({ players: a.players })
  }
}

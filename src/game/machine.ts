import type { GameState, LedgerEntry, Phase, Player, RoundPlan } from './types'

export const MONTHS = [
  'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno',
  'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre',
]
export const LAST_MONTH = 11
export const MAX_PLAYERS = 4

export const DURATIONS: Partial<Record<Phase, number>> = {
  BLUFF_INPUT: 45_000,
  VOTING: 30_000,
}

export type Action =
  /** expect: se presente, l'azione vale solo se siamo ancora in quel passo (evita doppi avanzamenti). */
  | { type: 'NEXT'; expect?: string }
  | { type: 'REVEAL_NOW' }
  | { type: 'REPEAT_ROUND' }
  | { type: 'MOVE_MONTH'; delta: 1 | -1 }
  | { type: 'BONUS'; playerId: string; points: number }
  | { type: 'SYNC_PLAYERS'; players: Player[] }

export function initialState(): GameState {
  return {
    version: 0, phase: 'LOBBY', month: 0, attempt: 0,
    players: [], rounds: [], ledger: [], deadline: null,
  }
}

export const roundKey = (s: GameState) => `${s.month}-${s.attempt}`
export const stepKey = (s: GameState) => `${roundKey(s)}-${s.phase}`

export function currentRound(s: GameState): RoundPlan | undefined {
  return s.rounds[s.month]
}

export function scoreOf(s: GameState, playerId: string): number {
  return s.ledger.reduce((sum, e) => (e.playerId === playerId ? sum + e.points : sum), 0)
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * 4 domande assurde, 4 minigiochi, 4 aneddoti. Dicembre vale doppio, quindi e' una
 * domanda assurda: in un aneddoto il protagonista non vota e sarebbe svantaggiato.
 * Se manca un aneddoto, la casella diventa una domanda assurda.
 */
export function buildRounds(players: Player[], rng: () => number = Math.random): RoundPlan[] {
  const stars = shuffle(players.filter((p) => p.ready), rng).slice(0, MAX_PLAYERS)
  const anecdote = (i: number): RoundPlan =>
    stars[i] ? { type: 'anecdote', playerId: stars[i].id } : { type: 'bluff' }
  return [
    { type: 'bluff' }, { type: 'minigame', minigame: 'clock' }, anecdote(0),
    { type: 'bluff' }, { type: 'minigame', minigame: 'memory' }, anecdote(1),
    { type: 'bluff' }, { type: 'minigame', minigame: 'estimate' }, anecdote(2),
    { type: 'minigame', minigame: 'reflex' }, anecdote(3), { type: 'bluff' },
  ]
}

function nextPhase(s: GameState): Phase {
  switch (s.phase) {
    case 'LOBBY': return 'ROUND_INTRO'
    case 'ROUND_INTRO': return currentRound(s)?.type === 'minigame' ? 'MINIGAME_PLAY' : 'BLUFF_INPUT'
    case 'BLUFF_INPUT': return 'VOTING'
    case 'VOTING':
    case 'MINIGAME_PLAY': return 'REVEAL'
    case 'REVEAL': return 'SCOREBOARD'
    case 'SCOREBOARD': return s.month >= LAST_MONTH ? 'FINISHED' : 'ROUND_INTRO'
    case 'FINISHED': return 'FINISHED'
  }
}

const withoutRoundPoints = (ledger: LedgerEntry[], month: number) =>
  ledger.filter((e) => !(e.kind === 'round' && e.month === month))

/** Unica funzione che cambia lo stato. La esegue solo la Regia. Se non cambia nulla restituisce s. */
export function reduce(s: GameState, a: Action, now: number, rng: () => number = Math.random): GameState {
  const commit = (patch: Partial<GameState>): GameState => ({ ...s, ...patch, version: s.version + 1 })
  const enter = (phase: Phase, patch: Partial<GameState> = {}): GameState => {
    const duration = DURATIONS[phase]
    return commit({ phase, deadline: duration ? now + duration : null, ...patch })
  }
  const playing = s.phase !== 'LOBBY' && s.phase !== 'FINISHED'

  switch (a.type) {
    case 'NEXT': {
      if (a.expect && a.expect !== stepKey(s)) return s
      if (s.phase === 'FINISHED') return s
      const phase = nextPhase(s)
      if (s.phase === 'LOBBY') {
        if (s.players.length < 2) return s
        return enter(phase, { rounds: buildRounds(s.players, rng), month: 0 })
      }
      // I punti del mese si azzerano solo quando lo si rigioca davvero, non quando ci si passa sopra.
      if (s.phase === 'ROUND_INTRO') return enter(phase, { ledger: withoutRoundPoints(s.ledger, s.month) })
      if (s.phase === 'SCOREBOARD' && phase === 'ROUND_INTRO') return enter(phase, { month: s.month + 1 })
      return enter(phase)
    }
    case 'REVEAL_NOW':
      return s.phase === 'BLUFF_INPUT' || s.phase === 'VOTING' || s.phase === 'MINIGAME_PLAY' ? enter('REVEAL') : s
    case 'REPEAT_ROUND':
      if (!playing) return s
      return enter('ROUND_INTRO', { attempt: s.attempt + 1, ledger: withoutRoundPoints(s.ledger, s.month) })
    case 'MOVE_MONTH': {
      const month = s.month + a.delta
      if (!playing || month < 0 || month > LAST_MONTH) return s
      return enter('ROUND_INTRO', { month, attempt: s.attempt + 1 })
    }
    case 'BONUS':
      if (!s.players.some((p) => p.id === a.playerId)) return s
      return commit({
        ledger: [...s.ledger, { playerId: a.playerId, points: a.points, kind: 'manual', month: s.month, reason: 'Regia' }],
      })
    case 'SYNC_PLAYERS':
      return JSON.stringify(a.players) === JSON.stringify(s.players) ? s : commit({ players: a.players })
  }
}

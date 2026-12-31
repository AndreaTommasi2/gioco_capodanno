export type Phase =
  | 'LOBBY' | 'ROUND_INTRO' | 'BLUFF_INPUT' | 'VOTING'
  | 'MINIGAME_PLAY' | 'REVEAL' | 'SCOREBOARD' | 'FINISHED'

export type RoundType = 'bluff' | 'anecdote' | 'minigame'
export type MinigameKind = 'clock' | 'estimate' | 'reflex' | 'memory'

export interface RoundPlan {
  type: RoundType
  minigame?: MinigameKind
  /** Protagonista dell'aneddoto. */
  playerId?: string
}

export interface Player {
  id: string
  name: string
  seat: number
  /** Ha scritto il proprio aneddoto. */
  ready: boolean
}

export interface LedgerEntry {
  playerId: string
  points: number
  kind: 'round' | 'manual'
  month: number
  reason: string
}

/** Stato pubblico: arriva a tutti i telefoni, quindi mai risposte vere o autori prima del REVEAL. */
export interface GameState {
  version: number
  phase: Phase
  /** 0 = Gennaio ... 11 = Dicembre */
  month: number
  /** Cresce a ogni ripetizione o salto di mese, cosi' le risposte vecchie non contano piu'. */
  attempt: number
  players: Player[]
  rounds: RoundPlan[]
  ledger: LedgerEntry[]
  /** Scadenza secondo l'orologio della Regia (ms), null se la fase non ha timer. */
  deadline: number | null
}

export interface Anecdote {
  /** Contiene sempre ____ */
  question: string
  truth: string
  /** Bugia di riserva, se qualcuno non risponde in tempo. */
  decoy: string
}

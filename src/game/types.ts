export type Phase =
  | 'LOBBY' | 'ROUND_INTRO' | 'BLUFF_INPUT' | 'VOTING'
  | 'MINIGAME_PLAY' | 'REVEAL' | 'SCOREBOARD' | 'FINISHED'

export type RoundType = 'bluff' | 'anecdote' | 'minigame'
export type MinigameKind = 'clock' | 'estimate' | 'reflex' | 'memory'

export interface RoundPlan {
  type: RoundType
  minigame?: MinigameKind
  /** Protagonista dell'aneddoto: scrive un bluff ma non vota. */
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

export interface Option { id: string; text: string }
export type OptionKind = 'truth' | 'lie' | 'decoy'
export interface Author { kind: OptionKind; authorId?: string }
export interface Revealed extends Author { id: string; voters: string[] }

/** n identifica l'invio rifiutato, senza ripeterne il testo a tutti i telefoni. */
export interface Rejection { reason: 'truth' | 'duplicate' | 'own'; n: number }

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

  prompt: string | null
  /** Chi ha gia' risposto (o votato) in questa fase. */
  done: string[]
  rejected: Record<string, Rejection>
  options: Option[]
  /** Opzioni gia' svelate, nell'ordine in cui sono state svelate. */
  revealed: Revealed[]
  /** Quante rivelazioni mancano. */
  revealLeft: number
}

/** Una voce di content/questions.json. */
export interface Question {
  /** 1 = Gennaio ... 12 = Dicembre: la domanda esce nel mese del fatto. */
  month: number
  /** Una delle 4 in gioco: il suo mese diventa una domanda assurda. Le altre sono di riserva. */
  main?: boolean
  question: string
  truth: string
  decoys: string[]
  source?: string
}

export interface Prompt {
  /** Contiene sempre ____ */
  question: string
  truth: string
  /** Bugie di riserva, se qualcuno non risponde in tempo. */
  decoys: string[]
  month?: number
  /** Verita' gia' svelata: se si rigioca il mese serve un'altra domanda. */
  burned?: boolean
}

/** Parte segreta: resta alla Regia e nel DB dietro il suo segreto. */
export interface Secret {
  /** Una per mese, null per i minigiochi. */
  prompts: (Prompt | null)[]
  spare: Prompt[]
  bluffs: Record<string, string>
  /** giocatore -> id opzione */
  votes: Record<string, string>
  authors: Record<string, Author>
  /** Gruppi di opzioni ancora da svelare; l'ultimo e' la verita'. */
  queue: string[][]
}

export interface Game { pub: GameState; secret: Secret }

export interface Submission { playerId: string; kind: string; payload: unknown }

export interface Anecdote { question: string; truth: string; decoy: string }

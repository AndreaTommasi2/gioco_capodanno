export type Phase =
  | 'LOBBY' | 'ROUND_INTRO' | 'BLUFF_INPUT' | 'VOTING'
  | 'MINIGAME_PLAY' | 'REVEAL' | 'SCOREBOARD' | 'FINISHED'

export type RoundType = 'bluff' | 'anecdote' | 'minigame'
export type MinigameKind = 'clock' | 'estimate' | 'reflex' | 'who' | 'midnight'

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

export interface MiniResult { playerId: string; text: string; points: number }

export interface Mini {
  kind: MinigameKind
  /** bet: scommesse dell'Asta. show: voti di una domanda di "Chi di noi". */
  stage: 'play' | 'bet' | 'show'
  /** Istante di partenza secondo l'orologio della Regia. */
  startAt: number
  /** Orologio: ms da indovinare. */
  target?: number
  /** Riflessi: quando diventa verde. */
  goAt?: number
  /** Mezzanotte: dopo quanti ms dalla partenza salta il tappo. */
  popMs?: number
  /** Chi di noi: domanda corrente (da 0) su quante, e voti ricevuti da ciascuno. */
  index?: number
  total?: number
  counts?: { playerId: string; votes: number }[]
  /** Asta e Chi di noi. */
  question?: string
  /** Asta: il numero esatto, solo alla rivelazione. */
  answer?: number
  results: MiniResult[]
}

export interface MiniSecret {
  answers: Record<string, string>
  /** Asta: valore di ogni opzione e numero esatto. */
  values: Record<string, number>
  answer?: number
  /** Chi di noi: domande del round, punti e volte in maggioranza finora. */
  questions?: string[]
  scores?: Record<string, number>
  hits?: Record<string, number>
}

/** Una voce di content/estimates.json. */
export interface Estimate { month: number; question: string; answer: number; source?: string; used?: boolean }

/** Stato pubblico: arriva a tutti i telefoni, quindi mai risposte vere o autori prima del REVEAL. */
export interface GameState {
  version: number
  phase: Phase
  /** 0 = Gennaio ... 11 = Dicembre, 12 = Mezzanotte */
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
  mini: Mini | null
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
  mini: MiniSecret
  estimates: Estimate[]
  /** Domande di "Chi di noi": le prossime sono in testa. */
  who: string[]
}

export interface Game { pub: GameState; secret: Secret }

export interface Submission { playerId: string; kind: string; payload: unknown }

export interface Anecdote { question: string; truth: string; decoy: string }

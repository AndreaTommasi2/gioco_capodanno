export type Phase =
  | 'LOBBY' | 'ROUND_INTRO' | 'BLUFF_INPUT' | 'VOTING'
  | 'MINIGAME_PLAY' | 'REVEAL' | 'SCOREBOARD' | 'AWARDS' | 'FINISHED'

export type RoundType = 'bluff' | 'anecdote' | 'minigame'
export type MinigameKind =
  | 'clock' | 'estimate' | 'reflex' | 'midnight'
  // A giri: vedi turns.ts
  | 'who' | 'quiz' | 'emoji' | 'mime' | 'gifts' | 'joke' | 'taboo' | 'draw' | 'impostor'

export interface RoundPlan {
  type: RoundType
  minigame?: MinigameKind
  /** Protagonista dell'aneddoto (scrive un bluff ma non vota) o di "Quanto mi conosci?". */
  playerId?: string
  /** Seconda prova dello stesso mese. */
  second?: RoundPlan
}

export interface Player {
  id: string
  name: string
  seat: number
  /** Ha scritto il proprio aneddoto. */
  ready: boolean
}

/** Prima o seconda prova del mese. */
export type Part = 0 | 1

export interface LedgerEntry {
  playerId: string
  points: number
  kind: 'round' | 'manual'
  month: number
  part: Part
  reason: string
}

export interface Option { id: string; text: string }
export type OptionKind = 'truth' | 'lie' | 'decoy'
export interface Author { kind: OptionKind; authorId?: string }
export interface Revealed extends Author { id: string; voters: string[] }

/** n identifica l'invio rifiutato, senza ripeterne il testo a tutti i telefoni. */
export interface Rejection { reason: 'truth' | 'duplicate' | 'own' | 'wrong'; n: number }

export interface MiniResult { playerId: string; text: string; points: number }

export interface Mini {
  kind: MinigameKind
  /** bet: scommesse dell'Asta. vote: battute o infiltrato. steal: furto. show: com'e' andato il giro. */
  stage: 'play' | 'bet' | 'vote' | 'steal' | 'show'
  /** Istante di partenza secondo l'orologio della Regia. */
  startAt: number
  /** Orologio: ms da indovinare. */
  target?: number
  /** Riflessi: quando diventa verde. */
  goAt?: number
  /** Mezzanotte: dopo quanti ms dalla partenza salta il tappo. */
  popMs?: number
  /** Giochi a giri: giro corrente (da 0) su quanti. */
  index?: number
  total?: number
  /** Chi di noi: voti ricevuti da ciascuno. */
  counts?: { playerId: string; votes: number }[]
  /** Chi conduce il giro: protagonista del quiz, mimo, chi parla o chi disegna. */
  playerId?: string
  /**
   * La parola di ciascuno in Parola Proibita, Scarabocchio e Infiltrato. Arriva a tutti gli schermi, ma ogni
   * telefono mostra solo la propria: e' l'unica eccezione alla regola "niente segreti nello stato pubblico".
   */
  hands?: Record<string, Hand>
  /** Infiltrato: in che ordine si parla; chi era, solo a fine giro. */
  order?: string[]
  impostor?: string
  /** Mimo: frasi gia' uscite. */
  used?: string[]
  /** Regalo o Carbone: contenuto e proprietari, solo dopo l'apertura. */
  boxes?: { gift: Gift; players: string[] }[]
  /** A fine giro: soluzione ed esito per ciascuno. */
  solution?: string
  turn?: MiniResult[]
  /** Domanda, frase da completare o emoji. */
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
  /** Giochi a giri: contenuto dei giri, punti e risposte azzeccate finora. */
  turns?: Turn[]
  scores?: Record<string, number>
  hits?: Record<string, number>
}

export interface Hand { word: string; banned?: string[] }

export type Gift = 'big' | 'small' | 'coal' | 'steal'

/** Un giro di gioco. Prima della fine diventano pubblici solo question, options, playerId, order e hands. */
export interface Turn {
  question?: string
  options?: Option[]
  playerId?: string
  /** Risposte scritte: quelle accettate, la prima e' quella mostrata. */
  accept?: string[]
  hands?: Record<string, Hand>
  order?: string[]
  impostor?: string
  gifts?: Gift[]
}

export interface Film { pack: string; emoji: string; titles: string[] }
/** I mazzi di content/: le prossime carte sono in testa. */
export interface Decks {
  who: string[]
  quiz: { question: string; a: string; b: string }[]
  films: Film[]
  jokes: string[]
  mimes: string[]
  taboo: { accept: string[]; banned: string[] }[]
  /** Risposte accettate per ogni disegno, la prima e' quella da disegnare. */
  drawings: string[][]
  /** Coppie di parole simili per l'Infiltrato. */
  pairs: string[][]
}

/** Una voce di content/estimates.json. */
export interface Estimate { month: number; question: string; answer: number; source?: string; used?: boolean }

/** Stato pubblico: arriva a tutti i telefoni, quindi mai risposte vere o autori prima del REVEAL. */
export interface GameState {
  version: number
  phase: Phase
  /** 0 = Gennaio ... 11 = Dicembre, 12 = Mezzanotte */
  month: number
  part: Part
  /** Cresce a ogni ripetizione o salto di mese, cosi' le risposte vecchie non contano piu'. */
  attempt: number
  players: Player[]
  rounds: RoundPlan[]
  ledger: LedgerEntry[]
  /** Scadenza secondo l'orologio della Regia (ms), null se la fase non ha timer. */
  deadline: number | null
  /** Timer in pausa: quanti ms mancavano. */
  pausedLeft: number | null
  /** Il prossimo Capodanno secondo il telefono della Regia, calcolato a fine partita. */
  newYearAt: number | null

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
  decks: Decks
}

export interface Game { pub: GameState; secret: Secret }

export interface Submission { playerId: string; kind: string; payload: unknown }

export interface Anecdote { question: string; truth: string; decoy: string }

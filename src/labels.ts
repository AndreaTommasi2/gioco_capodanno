import { currentRound, MIDNIGHT, stepName } from './game/machine'
import { WHO_QUESTIONS } from './game/minigames'
import type { GameState, MinigameKind, Phase, RoundPlan } from './game/types'

export const PHASE_LABEL: Record<Phase, string> = {
  LOBBY: 'Lobby', ROUND_INTRO: 'Presentazione', BLUFF_INPUT: 'Scrittura bluff', VOTING: 'Voto',
  MINIGAME_PLAY: 'Minigioco', REVEAL: 'Rivelazione', SCOREBOARD: 'Classifica', FINISHED: 'Finale',
}
const NEXT_LABEL: Record<Phase, string> = {
  LOBBY: 'Avvia la partita', ROUND_INTRO: 'Comincia il round', BLUFF_INPUT: 'Passa al voto',
  VOTING: 'Rivela', MINIGAME_PLAY: 'Rivela', REVEAL: 'Mostra la classifica',
  SCOREBOARD: 'Mese successivo', FINISHED: 'Partita finita',
}
export function nextLabel(s: GameState): string {
  if (s.phase === 'REVEAL' && s.revealLeft > 0) return s.revealLeft === 1 ? 'Svela la verità' : 'Svela la prossima'
  if (s.mini?.kind === 'estimate' && s.mini.stage === 'play' && s.phase === 'MINIGAME_PLAY') return 'Passa alle scommesse'
  if (s.mini?.kind === 'who' && s.phase === 'MINIGAME_PLAY') {
    if (s.mini.stage === 'play') return 'Mostra i voti'
    return s.mini.index! + 1 < s.mini.total! ? 'Prossima domanda' : 'Rivela i punti'
  }
  if (s.phase === 'REVEAL' && s.month === MIDNIGHT) return '🏆 Proclama il vincitore'
  if (s.phase === 'SCOREBOARD') return `Vai a ${stepName(s.month + 1)}`
  return NEXT_LABEL[s.phase]
}
const MINIGAME: Record<MinigameKind, string> = {
  clock: 'Orologio Cieco', estimate: 'Asta della Stima', reflex: 'Riflessi con Finta', who: 'Chi di noi…?',
  midnight: 'Il Gioco della Mezzanotte',
}
export interface Rules { steps: [string, string][]; points: string }

const BLUFF_POINTS = 'Verità trovata +20 · Ogni avversario ingannato +10 · Li inganni tutti: altri +10'
const MINI_RULES: Record<MinigameKind, Rules> = {
  clock: {
    steps: [['⏱️', 'Il cronometro parte e dopo un secondo e mezzo sparisce'], ['🧠', 'Continua a contare a mente'],
      ['🛑', 'Premi STOP il più vicino possibile al tempo indicato']],
    points: 'I più precisi: +30 · +20 · +10',
  },
  who: {
    steps: [['❓', `${WHO_QUESTIONS} domande su di voi, 20 secondi l'una`], ['🤫', 'Vota in segreto un giocatore, anche te stesso'],
      ['🤝', 'Vince chi vota come la maggioranza']],
    points: 'Con la maggioranza +5 · Se siete tutti d\'accordo +10',
  },
  estimate: {
    steps: [['🔢', 'Scrivi in segreto la tua stima'], ['👀', 'Le stime appaiono senza nomi'],
      ['🎯', 'Scommetti su quella più vicina al vero, ma non sulla tua']],
    points: 'Stima migliore +20 · Scommessa giusta +10',
  },
  reflex: {
    steps: [['📱', 'Guarda il tuo telefono e non farti ingannare dalle scritte'], ['🟢', 'Tocca appena diventa verde'],
      ['🚫', 'Se tocchi prima, sei fuori']],
    points: 'I più veloci: +30 · +20 · +10',
  },
  midnight: {
    steps: [['🍾', 'La bottiglia è sotto pressione e il bottino cresce'], ['🥂', 'Tocca BRINDA per incassarlo'],
      ['💥', 'Il tappo salta a sorpresa: chi non ha brindato non prende nulla']],
    points: '5 punti al secondo · L\'ultimo a brindare in tempo +20',
  },
}
export function rulesOf(s: GameState): Rules | null {
  const r = currentRound(s)
  if (!r) return null
  if (r.minigame) return MINI_RULES[r.minigame]
  const star = s.players.find((p) => p.id === r.playerId)?.name
  return star
    ? {
      steps: [['📖', `Una frase su un fatto vero di ${star}`], ['✍️', `Tutti inventano una bugia, anche ${star}`],
        ['🗳️', `Gli altri votano la risposta vera. ${star} la sa e non vota`]],
      points: BLUFF_POINTS,
    }
    : {
      steps: [['✍️', 'Completa la frase con una bugia credibile'], ['🗳️', 'Vota la risposta che ti sembra vera'],
        ['🎭', 'Si scopre chi ha ingannato chi']],
      points: BLUFF_POINTS,
    }
}
export const roundIcon = (r: RoundPlan | undefined) => (!r ? '' : r.minigame === 'midnight' ? '🍾' : ROUND_ICON[r.type])
const ROUND_ICON = { bluff: '🤥', anecdote: '🎭', minigame: '⚡' } as const

export function roundTitle(s: GameState): string {
  const r = currentRound(s)
  if (!r) return ''
  if (r.type === 'minigame') return MINIGAME[r.minigame!]
  if (r.type === 'anecdote') return `Aneddoto di ${s.players.find((p) => p.id === r.playerId)?.name ?? '???'}`
  return 'Domanda assurda'
}

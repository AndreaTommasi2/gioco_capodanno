import { currentRound, MIDNIGHT, stepName } from './game/machine'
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
  if (s.phase === 'REVEAL' && s.month === MIDNIGHT) return '🏆 Proclama il vincitore'
  if (s.phase === 'SCOREBOARD') return `Vai a ${stepName(s.month + 1)}`
  return NEXT_LABEL[s.phase]
}
const MINIGAME: Record<MinigameKind, string> = {
  clock: 'Orologio Cieco', estimate: 'Asta della Stima', reflex: 'Riflessi con Finta', memory: 'Memoria Lampo',
  midnight: 'Il Gioco della Mezzanotte',
}
const MINI_RULES: Record<MinigameKind, string> = {
  clock: 'Il cronometro parte e dopo un secondo e mezzo sparisce. Premi STOP il più vicino possibile al tempo indicato.',
  estimate: 'Scrivi la tua stima in segreto. Poi scommetti sul numero che ti sembra più vicino al vero.',
  reflex: 'Tocca lo schermo del telefono solo quando diventa verde. Se tocchi prima sei squalificato.',
  memory: 'Sul tabellone appaiono 5 simboli per 3 secondi. Ripetili sul telefono nell\'ordine giusto, in fretta.',
  midnight: 'La bottiglia è sotto pressione e il bottino cresce. Tocca BRINDA per incassarlo, ma se il tappo salta prima perdi tutto. L\'ultimo a brindare prende 20 punti in più.',
}
export function rulesOf(r: RoundPlan | undefined): string {
  if (!r) return ''
  if (r.minigame) return MINI_RULES[r.minigame]
  return r.playerId
    ? 'Tutti inventano una bugia, protagonista compreso. Poi gli altri tre votano la risposta vera.'
    : 'Inventa una bugia credibile, poi vota la risposta vera.'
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

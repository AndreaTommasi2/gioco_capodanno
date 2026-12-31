import { currentRound } from './game/machine'
import type { GameState, MinigameKind, Phase } from './game/types'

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
  return NEXT_LABEL[s.phase]
}
const MINIGAME: Record<MinigameKind, string> = {
  clock: 'Orologio Cieco', estimate: 'Asta della Stima', reflex: 'Riflessi con Finta', memory: 'Memoria Lampo',
}
export const ROUND_ICON = { bluff: '🤥', anecdote: '🎭', minigame: '⚡' } as const

export function roundTitle(s: GameState): string {
  const r = currentRound(s)
  if (!r) return ''
  if (r.type === 'minigame') return MINIGAME[r.minigame!]
  if (r.type === 'anecdote') return `Aneddoto di ${s.players.find((p) => p.id === r.playerId)?.name ?? '???'}`
  return 'Domanda assurda'
}

import { currentRound, LAST_MONTH, MIDNIGHT, stepName } from './game/machine'
import { EMOJI_POINTS, JOKE_POINTS, MIME_POINTS, QUIZ_POINTS, WHO_QUESTIONS, isTurnKind, type TurnKind } from './game/turns'
import type { GameState, MinigameKind, Phase, RoundPlan } from './game/types'

/** +5, −5, +0 */
export const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`)

export const PHASE_LABEL: Record<Phase, string> = {
  LOBBY: 'Lobby', ROUND_INTRO: 'Presentazione', BLUFF_INPUT: 'Scrittura bluff', VOTING: 'Voto',
  MINIGAME_PLAY: 'Minigioco', REVEAL: 'Rivelazione', SCOREBOARD: 'Classifica', FINISHED: 'Finale',
}
const NEXT_LABEL: Record<Phase, string> = {
  LOBBY: 'Avvia la partita', ROUND_INTRO: 'Comincia la prova', BLUFF_INPUT: 'Passa al voto',
  VOTING: 'Rivela', MINIGAME_PLAY: 'Rivela', REVEAL: 'Mostra la classifica',
  SCOREBOARD: 'Mese successivo', FINISHED: 'Partita finita',
}
/** Chiudi il giro / passa al prossimo. */
const TURN_LABEL: Record<TurnKind, [string, string]> = {
  who: ['Mostra i voti', 'Prossima domanda'], quiz: ['Mostra la risposta', 'Prossima domanda'],
  emoji: ['Svela il film', 'Prossimo film'], mime: ['Svela la frase', 'Prossimo mimo'],
  gifts: ['Apri i pacchi', 'Prossimo giro'], joke: ['Passa al voto', 'Prossima frase'],
}
export function nextLabel(s: GameState): string {
  if (s.phase === 'REVEAL' && s.revealLeft > 0) return s.revealLeft === 1 ? 'Svela la verità' : 'Svela la prossima'
  if (s.mini?.kind === 'estimate' && s.mini.stage === 'play' && s.phase === 'MINIGAME_PLAY') return 'Passa alle scommesse'
  if (s.phase === 'MINIGAME_PLAY' && s.mini && isTurnKind(s.mini.kind)) {
    const { kind, stage, index, total } = s.mini
    if (stage === 'show') return index! + 1 < total! ? TURN_LABEL[kind][1] : 'Rivela i punti'
    return stage === 'vote' ? 'Mostra i voti' : stage === 'steal' ? 'Avanti senza furto' : TURN_LABEL[kind][0]
  }
  if (s.phase === 'REVEAL' && s.part === 0 && s.rounds[s.month]?.second) return 'Vai alla seconda prova'
  if (s.phase === 'REVEAL' && s.month === MIDNIGHT) return '🏆 Proclama il vincitore'
  if (s.phase === 'SCOREBOARD') return `Vai a ${stepName(s.month + 1)}`
  return NEXT_LABEL[s.phase]
}
const MINIGAME: Record<MinigameKind, string> = {
  clock: 'Orologio Cieco', estimate: 'Asta della Stima', reflex: 'Riflessi con Finta', who: 'Chi di noi…?',
  midnight: 'Il Gioco della Mezzanotte',
  quiz: 'Quanto mi conosci?', emoji: 'Film in Emoji', mime: 'Il Mimo', gifts: 'Regalo o Carbone', joke: 'La Battuta Migliore',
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
  quiz: {
    steps: [['⭐', 'Il protagonista risponde in segreto a 3 domande su di sé'], ['💭', 'Gli altri indovinano che cosa ha scelto'],
      ['💞', 'Il protagonista guadagna se la maggioranza lo conosce bene']],
    points: `Risposta indovinata +${QUIZ_POINTS} · Protagonista capito dalla maggioranza +${QUIZ_POINTS}`,
  },
  emoji: {
    steps: [['🎬', 'Sulla TV compaiono le emoji di un film'], ['⌨️', 'Scrivi il titolo: gli errori di battitura non contano'],
      ['🏁', 'Se sbagli puoi riprovare. Chi arriva prima prende di più']],
    points: `In ordine di arrivo: ${EMOJI_POINTS.map((p) => `+${p}`).join(' · ')}`,
  },
  mime: {
    steps: [['🎭', 'A turno uno mima la frase che legge sul telefono, in 45 secondi'], ['🤐', 'Niente parole e niente suoni'],
      ['👆', 'Gli altri toccano la frase giusta tra 8: un solo tentativo']],
    points: `Chi indovina +${MIME_POINTS.guess} · Il mimo +${MIME_POINTS.actor} per ognuno che indovina`,
  },
  gifts: {
    steps: [['🎁', '3 giri, 4 pacchi misteriosi: scegline uno in segreto'], ['👥', 'Se scegliete lo stesso pacco, il contenuto si divide'],
      ['😈', 'Dentro ci sono punti, carbone o un furto a chi vuoi tu']],
    points: 'Regalone +20 · Regalino +10 · Carbone −10 · Furto 10',
  },
  joke: {
    steps: [['✍️', 'Completa la frase nel modo più divertente'], ['🙈', 'Le risposte appaiono senza nomi'],
      ['😂', 'Vota la migliore, ma non la tua. Due frasi in tutto']],
    points: `Ogni voto ricevuto +${JOKE_POINTS}`,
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
const MINI_ICON: Record<MinigameKind, string> = {
  clock: '⏱️', estimate: '💰', reflex: '⚡', who: '👉', midnight: '🍾', quiz: '💞', emoji: '🎬', mime: '🎭', gifts: '🎁', joke: '😂',
}
export const roundIcon = (r: RoundPlan) => (r.minigame ? MINI_ICON[r.minigame] : r.type === 'anecdote' ? '📖' : '🤥')

export function roundTitle(s: GameState, r = currentRound(s)): string {
  if (!r) return ''
  const star = s.players.find((p) => p.id === r.playerId)?.name ?? '???'
  if (r.minigame === 'quiz') return `Quanto conoscete ${star}?`
  if (r.minigame === 'emoji' && s.month === LAST_MONTH) return 'Film in Emoji: Natale'
  if (r.minigame) return MINIGAME[r.minigame]
  return r.type === 'anecdote' ? `Aneddoto di ${star}` : 'Domanda assurda'
}

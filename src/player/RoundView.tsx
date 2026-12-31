import { useEffect, useState, type FormEvent } from 'react'
import { currentRound, roundKey, roundScoreOf, submissionKind, type SubmissionKind } from '../game/machine'
import { formatNumber } from '../game/minigames'
import { clean, MAX_ANSWER } from '../game/text'
import type { GameState } from '../game/types'
import { signed } from '../labels'
import { RulesCard } from '../RulesCard'
import { honours } from '../game/honours'
import { NewYear } from '../NewYear'
import type { PlayerCreds } from '../net/backend'
import type { DrawMessage } from '../net/drawing'
import { load } from '../net/session'
import { ClockPlay, EstimatePlay, MidnightPlay, ReflexPlay, WhoPlay } from './MiniPlay'
import {
  DrawPlay, EmojiPlay, GiftPlay, ImpostorPlay, JokePlay, MimePlay, QuizPlay, StealPlay, SuspectVote, TabooPlay, TurnResult,
} from './TurnPlay'
import { REASON, useSubmit, type Sent } from './useSubmit'

export interface Props {
  me: PlayerCreds
  state: GameState
  seconds: number | null
  /** Orologio Regia meno orologio di questo telefono. */
  clockOffset: number
  onSent: () => void
  onDraw: (message: DrawMessage) => void
}

/** Montato da capo a ogni fase (key), cosi' ogni invio parte pulito. */
export function RoundView(props: Props) {
  const { me, state, clockOffset } = props
  const isStar = currentRound(state)?.playerId === me.id
  switch (state.phase) {
    case 'BLUFF_INPUT': return <Bluff {...props} isStar={isStar} />
    case 'VOTING': return isStar
      ? <><h2>🤫 Tu sai la verità</h2><p>In questo round non voti. Faccia da poker!</p></>
      : <Vote {...props} kind="vote" mine="bluff" ask="Qual è la risposta vera?" />
    case 'ROUND_INTRO': return <RulesCard state={state} />
    case 'MINIGAME_PLAY':
      if (!state.mini) return null
      if (state.mini.stage === 'bet') return <Vote {...props} kind="bet" mine="mini" ask="Quale stima è la più vicina?" />
      if (state.mini.stage === 'vote' && state.mini.kind === 'impostor') return <SuspectVote {...props} mini={state.mini} />
      if (state.mini.stage === 'vote') {
        return <Vote {...props} kind={submissionKind(state)!} mine={`joke-play${state.mini.index!}`} ask="Qual è la più divertente?" />
      }
      if (state.mini.stage === 'steal') return <StealPlay {...props} mini={state.mini} />
      if (state.mini.stage === 'show' && state.mini.kind !== 'who') return <TurnResult {...props} mini={state.mini} />
      switch (state.mini.kind) {
        case 'clock': return <ClockPlay {...props} mini={state.mini} />
        case 'reflex': return <ReflexPlay {...props} mini={state.mini} />
        case 'who': return <WhoPlay {...props} mini={state.mini} />
        case 'midnight': return <MidnightPlay {...props} mini={state.mini} />
        case 'estimate': return <EstimatePlay {...props} mini={state.mini} />
        case 'quiz': return <QuizPlay {...props} mini={state.mini} />
        case 'emoji': return <EmojiPlay {...props} mini={state.mini} />
        case 'mime': return <MimePlay {...props} mini={state.mini} />
        case 'gifts': return <GiftPlay {...props} mini={state.mini} />
        case 'joke': return <JokePlay {...props} mini={state.mini} />
        case 'taboo': return <TabooPlay {...props} mini={state.mini} />
        case 'draw': return <DrawPlay {...props} mini={state.mini} />
        case 'impostor': return <ImpostorPlay {...props} mini={state.mini} />
      }
    case 'AWARDS': {
      const mine = honours(state).find((h) => h.playerId === me.id)
      return mine ? <><p className="emoji">{mine.icon}</p><p className="festive award">{mine.title}</p><p>{mine.detail}</p></> : null
    }
    case 'FINISHED': return <NewYear at={state.newYearAt} clockOffset={clockOffset} />
    case 'REVEAL':
    case 'SCOREBOARD': {
      const month = state.phase === 'SCOREBOARD'
      const points = roundScoreOf(state, me.id, month ? undefined : state.part)
      return state.revealLeft === 0
        ? <><p className="timer">{signed(points)}</p><p>{points ? 'Punti di' : 'Niente punti in'} {month ? 'questo mese' : 'questa prova'}</p></>
        : <p>👀 Guarda il tabellone</p>
    }
    default: return <p>👀 Guarda il tabellone</p>
  }
}

function Bluff(props: Props & { isStar: boolean }) {
  const { state, seconds, isStar } = props
  const { submit, sent, accepted, waiting, message } = useSubmit(props, 'bluff', REASON)
  const [text, setText] = useState(sent?.value ?? '')
  const [auto, setAuto] = useState(false)

  // Tempo scaduto: meglio inviare quello che c'e' scritto che perderlo.
  useEffect(() => {
    if (seconds !== null && seconds <= 1 && !auto && !accepted && !waiting && text.trim()) {
      setAuto(true)
      void submit(text)
    }
  })

  if (accepted) return <><h2>✅ Bugia registrata</h2><p>«{sent && clean(sent.value)}»</p><p>Aspettiamo gli altri.</p></>
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); void submit(text) }}>
      <p className="prompt">{state.prompt}</p>
      <label>{isStar ? 'Parla di te: scrivi una bugia per confonderli' : 'Scrivi una bugia credibile'}
        <input value={text} maxLength={MAX_ANSWER} autoFocus autoComplete="off" enterKeyHint="send"
          disabled={waiting} onChange={(e) => setText(e.target.value)} />
      </label>
      {message && <p className="error" role="alert">{message}</p>}
      <button className="primary" disabled={waiting || !text.trim()}>{waiting ? 'Controllo…' : 'Invia la bugia'}</button>
    </form>
  )
}

/** Voto sulla verita' o sulla battuta migliore, scommessa sulla stima. mine: l'invio che contiene la propria risposta. */
function Vote(props: Props & { kind: SubmissionKind; mine: SubmissionKind; ask: string }) {
  const { state, kind, ask } = props
  const { submit, sent, accepted, waiting, message } = useSubmit(props, kind, REASON)
  const mine = load<Sent>(props.mine)
  const isMine = mine?.step === `${roundKey(state)}-${props.mine}`
  const myText = !isMine ? null : kind === 'bet' ? formatNumber(Number(mine.value)) : clean(mine.value)
  const chosen = accepted || waiting ? sent?.value : null

  return (
    <div className="votes">
      <p className="prompt">{state.prompt ?? state.mini?.question}</p>
      <p>{accepted ? '✅ Registrato' : ask}</p>
      {state.options.map((o) => {
        const own = o.text === myText
        return (
          <button key={o.id} className={chosen === o.id ? 'primary' : ''} disabled={own || accepted || waiting}
            onClick={() => void submit(o.id)}>
            <b>{o.id}</b> {o.text}{own && ' (la tua)'}
          </button>
        )
      })}
      {message && <p className="error" role="alert">{message}</p>}
    </div>
  )
}

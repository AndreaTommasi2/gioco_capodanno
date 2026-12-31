import { useEffect, useState, type FormEvent } from 'react'
import { currentRound, MAX_ANSWER, roundKey, roundScoreOf } from '../game/machine'
import { formatNumber } from '../game/minigames'
import { clean } from '../game/text'
import type { GameState, Rejection } from '../game/types'
import { rulesOf } from '../labels'
import type { PlayerCreds } from '../net/backend'
import { load } from '../net/session'
import { ClockPlay, EstimatePlay, MemoryPlay, MidnightPlay, ReflexPlay } from './MiniPlay'
import { useSubmit, type Sent } from './useSubmit'

export interface Props {
  me: PlayerCreds
  state: GameState
  seconds: number | null
  /** Orologio Regia meno orologio di questo telefono. */
  clockOffset: number
  onSent: () => void
}

const REASON: Record<Rejection['reason'], string> = {
  truth: 'Ottimo intuito! È la risposta vera: non puoi usarla come bluff, scrivi altro.',
  duplicate: 'Qualcuno ha già scritto la stessa bugia. Inventane un\'altra.',
  own: 'È la tua risposta: non puoi votarla.',
}

/** Montato da capo a ogni fase (key), cosi' ogni invio parte pulito. */
export function RoundView(props: Props) {
  const { me, state } = props
  const isStar = currentRound(state)?.playerId === me.id
  switch (state.phase) {
    case 'BLUFF_INPUT': return <Bluff {...props} isStar={isStar} />
    case 'VOTING': return isStar
      ? <><h2>🤫 Tu sai la verità</h2><p>In questo round non voti. Faccia da poker!</p></>
      : <Vote {...props} kind="vote" />
    case 'ROUND_INTRO': return <p>{rulesOf(currentRound(state))}</p>
    case 'MINIGAME_PLAY':
      if (!state.mini) return null
      if (state.mini.stage === 'bet') return <Vote {...props} kind="bet" />
      switch (state.mini.kind) {
        case 'clock': return <ClockPlay {...props} mini={state.mini} />
        case 'reflex': return <ReflexPlay {...props} mini={state.mini} />
        case 'memory': return <MemoryPlay {...props} mini={state.mini} />
        case 'midnight': return <MidnightPlay {...props} mini={state.mini} />
        case 'estimate': return <EstimatePlay {...props} mini={state.mini} />
      }
    case 'FINISHED': return <p>🎆 Buon 2027!</p>
    case 'REVEAL':
    case 'SCOREBOARD': {
      const points = roundScoreOf(state, me.id)
      return state.revealLeft === 0
        ? <><p className="timer">+{points}</p><p>{points ? 'Punti di questo mese' : 'Niente punti questo mese'}</p></>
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

/** Voto sulla verita' (vote) o scommessa sulla stima migliore (bet). */
function Vote(props: Props & { kind: 'vote' | 'bet' }) {
  const { state, kind } = props
  const { submit, sent, accepted, waiting, message } = useSubmit(props, kind, REASON)
  const mine = load<Sent>(kind === 'vote' ? 'bluff' : 'mini')
  const isMine = mine?.step === `${roundKey(state)}-${kind === 'vote' ? 'bluff' : 'mini'}`
  const myText = !isMine ? null : kind === 'vote' ? clean(mine.value) : formatNumber(Number(mine.value))
  const chosen = accepted || waiting ? sent?.value : null

  return (
    <div className="votes">
      <p className="prompt">{state.prompt ?? state.mini?.question}</p>
      <p>{accepted ? '✅ Registrato' : kind === 'vote' ? 'Qual è la risposta vera?' : 'Quale stima è la più vicina?'}</p>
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

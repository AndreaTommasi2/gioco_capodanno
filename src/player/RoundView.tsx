import { useEffect, useState, type FormEvent } from 'react'
import { currentRound, MAX_ANSWER, roundKey, roundScoreOf } from '../game/machine'
import { clean } from '../game/text'
import type { GameState, Rejection } from '../game/types'
import { backend, errorText, type PlayerCreds } from '../net/backend'
import { load, save } from '../net/session'

interface Props { me: PlayerCreds; state: GameState; seconds: number | null; onSent: () => void }
interface Sent { step: string; value: string; n: number }

const REASON: Record<Rejection['reason'], string> = {
  truth: 'Ottimo intuito! È la risposta vera: non puoi usarla come bluff, scrivi altro.',
  duplicate: 'Qualcuno ha già scritto la stessa bugia. Inventane un\'altra.',
  own: 'È la tua bugia: non puoi votarla.',
}

/** Montato da capo a ogni fase (key), cosi' ogni invio parte pulito. */
export function RoundView(props: Props) {
  const { me, state } = props
  const isStar = currentRound(state)?.playerId === me.id
  switch (state.phase) {
    case 'BLUFF_INPUT': return <Bluff {...props} isStar={isStar} />
    case 'VOTING': return isStar
      ? <><h2>🤫 Tu sai la verità</h2><p>In questo round non voti. Faccia da poker!</p></>
      : <Vote {...props} />
    case 'REVEAL':
    case 'SCOREBOARD': {
      const points = roundScoreOf(state, me.id)
      return state.prompt && state.revealLeft === 0
        ? <><p className="timer">+{points}</p><p>{points ? 'Punti di questo mese' : 'Niente punti questo mese'}</p></>
        : <p>👀 Guarda il tabellone</p>
    }
    default: return <p>👀 Guarda il tabellone</p>
  }
}

/** Invio di una risposta: resta in attesa finche' la Regia non la accetta o la rifiuta. */
function useSubmit({ me, state, onSent }: Props, kind: 'bluff' | 'vote') {
  const step = `${roundKey(state)}-${kind}`
  const [sent, setSent] = useState<Sent | null>(() => {
    const last = load<Sent>(kind)
    return last?.step === step ? last : null
  })
  const [error, setError] = useState('')
  const accepted = state.done.includes(me.id)
  const rejection = state.rejected[me.id]
  const rejected = !!sent && rejection?.n === sent.n

  async function submit(value: string) {
    const next = { step, value, n: Date.now() }
    setSent(next)
    setError('')
    save(kind, next)
    try {
      await backend.submit(me, roundKey(state), kind, { value, n: next.n })
      onSent()
    } catch (e) {
      setSent(null)
      save(kind, null)
      setError(errorText(e))
    }
  }
  return {
    submit, sent, accepted,
    waiting: !!sent && !accepted && !rejected,
    message: error || (rejected ? REASON[rejection.reason] : ''),
  }
}

function Bluff(props: Props & { isStar: boolean }) {
  const { state, seconds, isStar } = props
  const { submit, sent, accepted, waiting, message } = useSubmit(props, 'bluff')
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

function Vote(props: Props) {
  const { state } = props
  const { submit, sent, accepted, waiting, message } = useSubmit(props, 'vote')
  const mine = load<Sent>('bluff')
  const myText = mine?.step === `${roundKey(state)}-bluff` ? clean(mine.value) : null
  const chosen = accepted || waiting ? sent?.value : null

  return (
    <div className="votes">
      <p className="prompt">{state.prompt}</p>
      <p>{accepted ? '✅ Voto registrato' : 'Qual è la risposta vera?'}</p>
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

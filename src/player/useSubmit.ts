import { useEffect, useRef, useState } from 'react'
import { roundKey, type SubmissionKind } from '../game/machine'
import type { Rejection } from '../game/types'
import { backend, errorCode, errorText } from '../net/backend'
import { load, save } from '../net/session'
import type { Props } from './RoundView'

export interface Sent { step: string; value: string; n: number }
const RETRIES = 8

export const REASON: Record<Rejection['reason'], string> = {
  truth: 'Ottimo intuito! È la risposta vera: non puoi usarla come bluff, scrivi altro.',
  duplicate: 'Qualcuno ha già scritto la stessa bugia. Inventane un\'altra.',
  own: 'È la tua risposta: non puoi votarla.',
  wrong: '❌ Non è questo. Riprova!',
}

/** Invio di una risposta: resta in attesa finche' la Regia non la accetta o la rifiuta. */
export function useSubmit(
  { me, state, onSent }: Props, kind: SubmissionKind, reasons?: Record<Rejection['reason'], string>,
) {
  const step = `${roundKey(state)}-${kind}`
  const [sent, setSent] = useState<Sent | null>(() => {
    const last = load<Sent>(kind)
    return last?.step === step ? last : null
  })
  const [error, setError] = useState('')
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const accepted = state.done.includes(me.id)
  const rejection = state.rejected[me.id]
  const rejected = !!sent && rejection?.n === sent.n

  async function submit(value: string) {
    const next = { step, value, n: Date.now() }
    setSent(next)
    setError('')
    save(kind, next)
    for (let i = 0; mounted.current; i++) {
      try {
        await backend.submit(me, roundKey(state), kind, { value, n: next.n })
        onSent()
        return
      } catch (e) {
        // Senza rete si ripete lo stesso invio: un tempo misurato non si puo' rifare.
        if (errorCode(e) || i >= RETRIES) {
          setSent(null)
          save(kind, null)
          setError(errorText(e))
          return
        }
        await new Promise((r) => setTimeout(r, 700))
      }
    }
  }
  return {
    submit, sent, accepted,
    waiting: !!sent && !accepted && !rejected,
    message: error || (rejected && reasons ? reasons[rejection.reason] : ''),
  }
}

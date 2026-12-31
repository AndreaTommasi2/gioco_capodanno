import { useState, type FormEvent } from 'react'
import { errorText } from '../net/backend'
import type { Anecdote } from '../game/types'

const BLANK = '____'
const TEMPLATES = [
  `La scusa più assurda che {nome} ha usato nel 2026 è stata: ${BLANK}`,
  `L'acquisto più inutile di {nome} nel 2026 è stato: ${BLANK}`,
  `Nel 2026 {nome} ha fatto una figuraccia tremenda quando ${BLANK}`,
  `La cosa più strana che {nome} ha mangiato nel 2026 è: ${BLANK}`,
  `Nel 2026 {nome} ha perso ore della sua vita per ${BLANK}`,
  `Durante l'infanzia {nome} credeva davvero che ${BLANK}`,
]
const CUSTOM = -1

export function AnecdoteForm({ name, onSave }: { name: string; onSave: (a: Anecdote) => Promise<void> }) {
  const [choice, setChoice] = useState(0)
  const [custom, setCustom] = useState('')
  const [truth, setTruth] = useState('')
  const [decoy, setDecoy] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const own = custom.trim().replace(/_{2,}/g, BLANK)
  const question = choice === CUSTOM
    ? (own.includes(BLANK) ? own : `${own} ${BLANK}`)
    : TEMPLATES[choice].replace('{nome}', name)
  const valid = truth.trim() && decoy.trim() && (choice !== CUSTOM || own.replace(BLANK, '').trim())
  const same = !!truth.trim() && truth.trim().toLowerCase() === decoy.trim().toLowerCase()

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await onSave({ question, truth: truth.trim(), decoy: decoy.trim() })
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>Il tuo aneddoto</h2>
      <p>Racconta un fatto vero su di te. Gli altri inventeranno bugie e dovranno scoprire la verità.</p>
      <label>Scegli la frase
        <select value={choice} onChange={(e) => setChoice(Number(e.target.value))}>
          {TEMPLATES.map((t, i) => <option key={t} value={i}>{t.replace('{nome}', name)}</option>)}
          <option value={CUSTOM}>✏️ Ne scrivo una io</option>
        </select>
      </label>
      {choice === CUSTOM && (
        <label>La tua frase (metti {BLANK} al posto della risposta)
          <textarea value={custom} maxLength={140} rows={3} onChange={(e) => setCustom(e.target.value)} />
        </label>
      )}
      <blockquote>{question}</blockquote>
      <label>La risposta vera
        <input value={truth} maxLength={70} autoComplete="off" onChange={(e) => setTruth(e.target.value)} />
      </label>
      <label>Una bugia di riserva credibile
        <input value={decoy} maxLength={70} autoComplete="off" onChange={(e) => setDecoy(e.target.value)} />
      </label>
      {same && <p className="error">La bugia deve essere diversa dalla verità.</p>}
      <button className="primary" disabled={busy || !valid || same}>{busy ? 'Salvo…' : 'Sono pronto'}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  )
}

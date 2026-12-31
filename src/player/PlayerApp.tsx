import { useEffect, useRef, useState, type FormEvent } from 'react'
import { GAME_NAME, ROOM_PARAM } from '../config'
import { roundKey, scoreOf, stepName } from '../game/machine'
import { PHASE_LABEL, roundTitle } from '../labels'
import { backend, errorCode, errorText, type PlayerCreds } from '../net/backend'
import { useRoom, useTimer, useWakeLock } from '../net/hooks'
import { load, save } from '../net/session'
import { AnecdoteForm } from './AnecdoteForm'
import { RoundView } from './RoundView'
import { useAnnounce } from './useAnnounce'

export function PlayerApp() {
  // Un link con un PIN diverso porta alla nuova stanza, non a quella salvata.
  const [me, setMe] = useState(() => {
    const saved = load<PlayerCreds>('player')
    return saved && (!ROOM_PARAM || ROOM_PARAM === saved.code) ? saved : null
  })
  const [error, setError] = useState('')
  useWakeLock()

  const leave = (e: unknown) => { save('player', null); setMe(null); setError(errorText(e)) }
  const joined = (c: PlayerCreds) => {
    // Cosi' un ricaricamento torna in questa stanza anche se il link ne indicava un'altra.
    const url = new URL(location.href)
    url.searchParams.set('room', c.code)
    history.replaceState(null, '', url)
    save('player', c)
    setMe(c)
    setError('')
  }
  if (me) return <InRoom key={me.id} me={me} onLeave={leave} />
  return <Join error={error} setError={setError} onJoined={joined} />
}

function Join({ error, setError, onJoined }: {
  error: string; setError: (e: string) => void; onJoined: (c: PlayerCreds) => void
}) {
  const [code, setCode] = useState(ROOM_PARAM)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try { onJoined(await backend.joinRoom(code, name)) } catch (err) { setError(errorText(err)); setBusy(false) }
  }
  return (
    <main className="panel">
      <h1>🎄 {GAME_NAME}</h1>
      <form onSubmit={submit}>
        <label>PIN della stanza
          <input className="pin" value={code} maxLength={4} autoCapitalize="characters" autoComplete="off"
            onChange={(e) => setCode(e.target.value.toUpperCase().trim())} />
        </label>
        <label>Il tuo nome
          <input value={name} maxLength={16} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        </label>
        <button className="primary" disabled={busy || code.length !== 4 || !name.trim()}>{busy ? 'Entro…' : 'Entra'}</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
    </main>
  )
}

function InRoom({ me, onLeave }: { me: PlayerCreds; onLeave: (e: unknown) => void }) {
  const { state, online, clockOffset, send } = useRoom(me.code, me.id, onLeave)
  const [editing, setEditing] = useState(false)
  const [justSaved, setJustSaved] = useState(false)
  const { seconds, paused } = useTimer(state, clockOffset)

  // Appena entrati, la Regia deve accorgersi di noi anche se il primo avviso si perde.
  const inList = !!state?.players.some((p) => p.id === me.id)
  const announced = useAnnounce(online && !!state && !inList, send)

  // Eravamo in lista e non ci siamo piu': la Regia ci ha rimossi.
  const wasIn = useRef(false)
  useEffect(() => {
    if (inList) wasIn.current = true
    else if (wasIn.current) onLeave('BAD_PLAYER')
  }, [inList, onLeave])

  if (!state) return <main className="panel"><p>{online ? 'Carico la partita…' : 'Collegamento…'}</p></main>

  const ready = justSaved || !!state.players.find((p) => p.id === me.id)?.ready
  return (
    <main className="panel">
      <header>
        <strong>{me.name}</strong>
        <span className="tag">{online ? `${scoreOf(state, me.id)} pt` : 'Riconnessione…'}</span>
      </header>
      {!inList && announced > 4 && <p className="error">La Regia non risponde: controlla che abbia lo schermo acceso.</p>}
      {state.phase === 'LOBBY' ? (
        ready && !editing ? (
          <section className="card">
            <h2>✅ Sei pronto</h2>
            <p>Non dire a nessuno cosa hai scritto. Aspettiamo gli altri.</p>
            <p><strong>Come si gioca:</strong> 12 mesi, due prove al mese tra bugie, film, mimi e battute. Prima di
              ognuna leggi le regole. Dicembre vale doppio e a mezzanotte può cambiare tutto.</p>
            <button onClick={() => setEditing(true)}>Riscrivi l'aneddoto</button>
          </section>
        ) : (
          <AnecdoteForm name={me.name} onSave={async (a) => {
            try {
              await backend.saveAnecdote(me, a)
              setJustSaved(true)
              setEditing(false)
              send('players')
            } catch (e) {
              if (errorCode(e) === 'BAD_PLAYER') onLeave(e)
              throw e
            }
          }} />
        )
      ) : (
        <section className="card center" data-testid="phase" data-phase={state.phase}>
          <p>{stepName(state.month)}{state.rounds[state.month]?.second && ` · prova ${state.part + 1} di 2`}</p>
          <h2>{state.phase === 'FINISHED' ? 'Partita finita' : state.phase === 'AWARDS' ? 'Premi della serata' : roundTitle(state)}</h2>
          {state.phase !== 'MINIGAME_PLAY' && <p>{PHASE_LABEL[state.phase]}</p>}
          {seconds !== null && <p className="timer count">{paused && '⏸ '}{seconds}</p>}
          <RoundView key={`${roundKey(state)}-${state.phase}-${state.mini?.stage}${state.mini?.index}`} me={me} state={state}
            seconds={paused ? null : seconds} clockOffset={clockOffset}
            onSent={() => send('submission')} onDraw={(m) => send('draw', m)} />
        </section>
      )}
    </main>
  )
}

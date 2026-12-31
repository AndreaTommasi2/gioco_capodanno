import { useEffect, useState } from 'react'
import { BoardView } from '../board/BoardView'
import { linkFor, tvLink } from '../config'
import { decks, questions } from '../content'
import { unlockAudio, useSounds } from '../board/sounds'
import {
  canPause, expectedPlayers, MAX_PLAYERS, MIDNIGHT, scoreOf, skippable, stepKey, stepName, submissionKind,
} from '../game/machine'
import type { Anecdote } from '../game/types'
import { nextLabel, PHASE_LABEL, roundTitle } from '../labels'
import { errorText, type HostCreds } from '../net/backend'
import { pairTv, useHost, useTimer } from '../net/hooks'
import { load, save } from '../net/session'

const BONUSES = [-5, 5, 10]
/** Appena compare un risultato i pulsanti per proseguire restano fermi: un secondo tocco non lo fa sparire. */
const HOLD_MS = 1500

export function HostRoom({ creds, onLeave }: { creds: HostCreds; onLeave: (message?: string) => void }) {
  const host = useHost(creds, (e) => onLeave(errorText(e)))
  const { state, dispatch, present } = host
  const [tv, setTv] = useState(() => load<boolean>('tv') ?? false)
  const [notice, setNotice] = useState('')
  const [sound, setSound] = useState(false)
  const { seconds, paused } = useTimer(state)
  useSounds(state, 0, sound)
  const step = state ? stepKey(state) : ''
  const result = state?.phase === 'REVEAL' || state?.phase === 'SCOREBOARD' || state?.phase === 'AWARDS' || state?.mini?.stage === 'show'
  const [seen, setSeen] = useState('')
  useEffect(() => {
    if (!result) return
    const t = setTimeout(() => setSeen(step), HOLD_MS)
    return () => clearTimeout(t)
  }, [step, result])
  const hold = result && seen !== step

  if (!state) return <main className="panel"><p>Collegamento a {creds.code}…</p></main>

  const lobby = state.phase === 'LOBBY'
  const finished = state.phase === 'FINISHED'
  const ready = state.players.filter((p) => p.ready).length
  const complete = ready === MAX_PLAYERS
  const waiting = submissionKind(state) !== null
  const canReveal = state.phase === 'MINIGAME_PLAY' || waiting
  const expected = expectedPlayers(state)
  const missing = state.players.filter((p) => expected.includes(p.id) && !state.done.includes(p.id)).map((p) => p.name)

  const toggleTv = (on: boolean) => { save('tv', on); setTv(on) }
  // expect: un doppio tocco, o un tocco proprio allo scadere del timer, non salta una fase.
  const next = () => {
    if (!lobby) return dispatch({ type: 'NEXT', expect: stepKey(state) })
    if (!complete && !confirm(`Aneddoti pronti: ${ready} su ${MAX_PLAYERS}. Avvio lo stesso?`)) return
    const anecdotes: Record<string, Anecdote> = {}
    for (const r of host.rows) if (r.anecdote) anecdotes[r.id] = r.anecdote
    dispatch({ type: 'START', questions, decks, anecdotes })
  }
  const linkTv = async () => {
    setNotice('')
    try { await pairTv(creds.code, load<string>('lastRoom')) } catch (e) { setNotice(errorText(e)) }
  }
  const release = async (id: string, remove: boolean) => {
    try { await host.release(id, remove); setNotice('') } catch (e) { setNotice(errorText(e)) }
  }

  const nextButton = (
    <button className="primary" onClick={next} disabled={hold || finished || state.players.length < 2}>
      {nextLabel(state)}
    </button>
  )
  const timerButtons = canPause(state) && (
    <div className="row pause">
      <button aria-pressed={paused} onClick={() => dispatch({ type: 'PAUSE' })}>{paused ? '▶️ Riprendi' : '⏸ Pausa'}</button>
      <button onClick={() => dispatch({ type: 'EXTEND', ms: 15_000 })}>+15 secondi</button>
    </div>
  )
  const second = skippable(state)
  const skipButton = second && (
    <button disabled={hold} onClick={() => dispatch({ type: 'SKIP_SECOND' })}>⏭️ Salta «{roundTitle(state, second)}»</button>
  )

  if (tv) {
    return (
      <div className="tv">
        <BoardView code={creds.code} state={state} online={host.online} present={present} clockOffset={0} />
        <nav className="tvbar">
          <button onClick={() => toggleTv(false)} aria-label="Apri i comandi della Regia">⚙️</button>
          {timerButtons}
          {skipButton}
          {nextButton}
        </nav>
      </div>
    )
  }

  return (
    <main className="panel host">
      <header>
        <h1>🎬 Regia</h1>
        <span className="tag" data-testid="pin">{creds.code}</span>
      </header>
      {!host.online && <p className="error">Riconnessione in corso…</p>}
      {host.unsaved && <p className="error">Salvataggio in ritardo, riprovo da solo.</p>}
      {notice && <p className="error" role="alert">{notice}</p>}

      <section className="card">
        <p data-testid="phase" data-phase={state.phase}>
          <strong>{lobby ? 'Lobby' : state.phase === 'AWARDS' || finished ? 'Gran finale' : `${stepName(state.month)} · ${roundTitle(state)}`}</strong><br />
          {!lobby && state.rounds[state.month]?.second && `Prova ${state.part + 1} di 2 · `}
          {PHASE_LABEL[state.phase]}{seconds !== null && ` · ${paused ? '⏸ ' : ''}${seconds}s`}
        </p>
        {(state.prompt ?? state.mini?.question) && <p>{state.prompt ?? state.mini?.question}</p>}
        {waiting && <p>{missing.length ? `Mancano: ${missing.join(', ')}` : 'Hanno risposto tutti'}</p>}
        {nextButton}
        {skipButton}
        {timerButtons}
      </section>

      <section className="card">
        <h2>Giocatori</h2>
        {state.players.length === 0 && <p>Ancora nessuno. Link: {linkFor('player', creds.code)}</p>}
        {state.players.map((p) => (
          <div key={p.id} className="row">
            <span className={present.has(p.id) ? 'dot on' : 'dot'} aria-label={present.has(p.id) ? 'Online' : 'Offline'} />
            <strong>{p.name}</strong>
            {lobby ? (
              <>
                <span>{p.ready ? '✅' : '✍️'}</span>
                <button onClick={() => confirm(`Rimuovo ${p.name}?`) && release(p.id, true)}>Rimuovi</button>
              </>
            ) : (
              <>
                <span>{scoreOf(state, p.id)} pt</span>
                {BONUSES.map((b) => (
                  <button key={b} onClick={() => dispatch({ type: 'BONUS', playerId: p.id, points: b })}>
                    {b > 0 ? `+${b}` : b}
                  </button>
                ))}
              </>
            )}
            {!lobby && !present.has(p.id) && (
              <button onClick={() => confirm(`${p.name} rientra da un altro telefono?`) && release(p.id, false)}>
                Libera posto
              </button>
            )}
          </div>
        ))}
      </section>

      {!lobby && (
        <section className="card">
          <h2>Emergenze</h2>
          <button onClick={() => dispatch({ type: 'REVEAL_NOW' })} disabled={!canReveal}>Rivela subito</button>
          <button disabled={finished}
            onClick={() => confirm('Ripeto questa prova? I suoi punti si azzerano.') && dispatch({ type: 'REPEAT_ROUND' })}>
            Ripeti la prova
          </button>
          <div className="row">
            <button onClick={() => dispatch({ type: 'MOVE', delta: -1 })} disabled={finished || (state.month === 0 && state.part === 0)}>◀ Prova precedente</button>
            <button onClick={() => dispatch({ type: 'MOVE', delta: 1 })} disabled={finished || state.month === MIDNIGHT}>Prova successiva ▶</button>
          </div>
        </section>
      )}

      <section className="card">
        <h2>Tabellone {present.has('board') ? '🟢 collegato' : '🔴 non collegato'}</h2>
        <p>Apri <strong>{tvLink()}</strong> nel browser della TV, poi tocca qui. Sulla TV non serve scrivere altro.</p>
        <button onClick={linkTv}>📺 Collega la TV</button>
        <button aria-pressed={sound} onClick={() => { unlockAudio(); setSound(!sound) }}>
          {sound ? '🔊 Suoni da questo telefono: attivi' : '🔈 La TV è muta? Suoni da questo telefono'}
        </button>
        <button onClick={() => toggleTv(true)}>Usa questo telefono come tabellone</button>
      </section>

      <section className="card">
        <button onClick={() => confirm('Esco da questa stanza? Da qui non potrai più comandarla.') && onLeave()}>Nuova stanza</button>
      </section>
    </main>
  )
}

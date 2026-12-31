import { useState } from 'react'
import { BoardView } from '../board/BoardView'
import { linkFor } from '../config'
import { LAST_MONTH, MAX_PLAYERS, MONTHS, scoreOf, stepKey } from '../game/machine'
import { NEXT_LABEL, PHASE_LABEL, roundTitle } from '../labels'
import { errorText, type HostCreds } from '../net/backend'
import { useCountdown, useHost } from '../net/hooks'
import { load, save } from '../net/session'

const BONUSES = [-5, 5, 10]

export function HostRoom({ creds, onLeave }: { creds: HostCreds; onLeave: (message?: string) => void }) {
  const host = useHost(creds, (e) => onLeave(errorText(e)))
  const { state, dispatch, present } = host
  const [tv, setTv] = useState(() => load<boolean>('tv') ?? false)
  const [notice, setNotice] = useState('')
  const seconds = useCountdown(state?.deadline ?? null)

  if (!state) return <main className="panel"><p>Collegamento a {creds.code}…</p></main>

  const lobby = state.phase === 'LOBBY'
  const finished = state.phase === 'FINISHED'
  const ready = state.players.filter((p) => p.ready).length
  const complete = ready === MAX_PLAYERS
  const canReveal = state.phase === 'BLUFF_INPUT' || state.phase === 'VOTING' || state.phase === 'MINIGAME_PLAY'

  const toggleTv = (on: boolean) => { save('tv', on); setTv(on) }
  // expect: un doppio tocco, o un tocco proprio allo scadere del timer, non salta una fase.
  const next = () => {
    if (lobby && !complete && !confirm(`Aneddoti pronti: ${ready} su ${MAX_PLAYERS}. Avvio lo stesso?`)) return
    dispatch({ type: 'NEXT', expect: stepKey(state) })
  }
  const release = async (id: string, remove: boolean) => {
    try { await host.release(id, remove); setNotice('') } catch (e) { setNotice(errorText(e)) }
  }

  const nextButton = (
    <button className="primary" onClick={next} disabled={finished || state.players.length < 2}>
      {NEXT_LABEL[state.phase]}
    </button>
  )

  if (tv) {
    return (
      <div className="tv">
        <BoardView code={creds.code} state={state} online={host.online} present={present} clockOffset={0} />
        <nav className="tvbar">
          <button onClick={() => toggleTv(false)} aria-label="Apri i comandi della Regia">⚙️</button>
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
          <strong>{lobby ? 'Lobby' : `${MONTHS[state.month]} · ${roundTitle(state)}`}</strong><br />
          {PHASE_LABEL[state.phase]}{seconds !== null && ` · ${seconds}s`}
        </p>
        {nextButton}
        <button onClick={() => toggleTv(true)}>📺 Modalità TV</button>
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
            onClick={() => confirm('Ripeto il round? I suoi punti si azzerano.') && dispatch({ type: 'REPEAT_ROUND' })}>
            Ripeti round
          </button>
          <div className="row">
            <button onClick={() => dispatch({ type: 'MOVE_MONTH', delta: -1 })} disabled={finished || state.month === 0}>◀ Mese</button>
            <button onClick={() => dispatch({ type: 'MOVE_MONTH', delta: 1 })} disabled={finished || state.month === LAST_MONTH}>Mese ▶</button>
          </div>
        </section>
      )}

      <section className="card">
        <p>Tabellone su un altro schermo:<br /><a href={linkFor('board', creds.code)} target="_blank" rel="noreferrer">{linkFor('board', creds.code)}</a></p>
        <button onClick={() => confirm('Esco da questa stanza? Da qui non potrai più comandarla.') && onLeave()}>Nuova stanza</button>
      </section>
    </main>
  )
}

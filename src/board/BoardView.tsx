import { linkFor } from '../config'
import { LAST_MONTH, MAX_PLAYERS, MONTHS, scoreOf } from '../game/machine'
import type { GameState } from '../game/types'
import { PHASE_LABEL, ROUND_ICON, roundTitle } from '../labels'
import { useCountdown } from '../net/hooks'

interface Props {
  code: string
  state: GameState
  online: boolean
  present: Set<string>
  clockOffset: number
}

/** Usato dal Tabellone e dalla Modalita' TV della Regia: qui non deve mai comparire uno spoiler. */
export function BoardView({ code, state, online, present, clockOffset }: Props) {
  const seconds = useCountdown(state.deadline, clockOffset)
  const ranking = [...state.players].sort((a, b) => scoreOf(state, b.id) - scoreOf(state, a.id))

  return (
    <main className="board">
      <header>
        <h1>🎄 Il Processo dell'Anno</h1>
        <span className="tag">PIN {code}{!online && ' · riconnessione…'}</span>
      </header>

      {state.phase === 'LOBBY' ? (
        <section className="stage">
          <p>Dal telefono apri</p>
          <p className="link">{linkFor('player', code).replace(/^https?:\/\//, '')}</p>
          <p className="bigpin" data-testid="pin">{code}</p>
          <p>{state.players.length}/{MAX_PLAYERS} giocatori</p>
        </section>
      ) : (
        <>
          <ol className="track">
            {MONTHS.map((m, i) => (
              <li key={m} className={i === state.month ? 'now' : i < state.month ? 'past' : ''}>
                <span>{state.rounds[i] ? ROUND_ICON[state.rounds[i].type] : ''}</span>{m.slice(0, 3)}
              </li>
            ))}
          </ol>
          <section className="stage" data-testid="phase" data-phase={state.phase}>
            {state.phase === 'FINISHED' ? (
              <><p>Il verdetto dell'anno</p><h2>🏆 {ranking[0]?.name}</h2></>
            ) : (
              <>
                <p>{MONTHS[state.month]}{state.month === LAST_MONTH && ' · punti doppi'}</p>
                <h2>{roundTitle(state)}</h2>
                <p>{PHASE_LABEL[state.phase]}</p>
                {seconds !== null && <p className="timer">{seconds}</p>}
              </>
            )}
          </section>
        </>
      )}

      <ul className="players">
        {(state.phase === 'LOBBY' ? state.players : ranking).map((p) => (
          <li key={p.id} className={present.has(p.id) ? '' : 'offline'}>
            <strong>{p.name}</strong>
            <span>{state.phase === 'LOBBY' ? (p.ready ? '✅ pronto' : '✍️ scrive…') : `${scoreOf(state, p.id)} pt`}</span>
          </li>
        ))}
      </ul>
    </main>
  )
}

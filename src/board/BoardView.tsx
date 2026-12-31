import { QRCodeSVG } from 'qrcode.react'
import { linkFor } from '../config'
import { LAST_MONTH, MAX_PLAYERS, MONTHS, roundScoreOf, scoreOf } from '../game/machine'
import type { GameState } from '../game/types'
import { PHASE_LABEL, ROUND_ICON, roundTitle } from '../labels'
import { useCountdown } from '../net/hooks'
import { BluffStage } from './BluffStage'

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
  const { phase } = state
  const lobby = phase === 'LOBBY'
  const ranking = [...state.players].sort((a, b) => scoreOf(state, b.id) - scoreOf(state, a.id))
  const answering = phase === 'BLUFF_INPUT' || phase === 'VOTING'
  const inBluff = !!state.prompt && (answering || phase === 'REVEAL')

  return (
    <main className="board">
      <header>
        <h1>🎄 Il Processo dell'Anno</h1>
        {inBluff && <span className="now">{MONTHS[state.month]} · {PHASE_LABEL[phase]}</span>}
        {seconds !== null && <span className="timer">{seconds}</span>}
        <span className="tag">PIN {code}{!online && ' · riconnessione…'}</span>
      </header>

      {!lobby && (
        <ol className="track">
          {MONTHS.map((m, i) => (
            <li key={m} className={i === state.month ? 'now' : i < state.month ? 'past' : ''}>
              <span>{state.rounds[i] ? ROUND_ICON[state.rounds[i].type] : ''}</span>{m.slice(0, 3)}
            </li>
          ))}
        </ol>
      )}

      <section className="stage" data-testid="phase" data-phase={phase} data-left={state.revealLeft}>
        {lobby ? (
          <div className="join">
            <QRCodeSVG value={linkFor('player', code)} marginSize={2} />
            <div>
              <p>Inquadra il codice oppure apri</p>
              <p className="link">{location.host}{location.pathname}</p>
              <p className="bigpin" data-testid="pin">{code}</p>
              <p>{state.players.length}/{MAX_PLAYERS} giocatori</p>
            </div>
          </div>
        ) : inBluff ? (
          <BluffStage state={state} />
        ) : phase === 'SCOREBOARD' || phase === 'FINISHED' ? (
          <>
            <h2>{phase === 'FINISHED' ? `🏆 ${ranking[0]?.name}` : `Classifica di ${MONTHS[state.month]}`}</h2>
            <ol className="ranking">
              {ranking.map((p) => (
                <li key={p.id}>
                  <strong>{p.name}</strong>
                  <span>{phase === 'SCOREBOARD' && `+${roundScoreOf(state, p.id)}`}</span>
                  <b>{scoreOf(state, p.id)}</b>
                </li>
              ))}
            </ol>
          </>
        ) : (
          <>
            <p>{MONTHS[state.month]}{state.month === LAST_MONTH && ' · punti doppi'}</p>
            <h2>{roundTitle(state)}</h2>
            <p>{PHASE_LABEL[phase]}</p>
          </>
        )}
      </section>

      <ul className="players">
        {state.players.map((p) => (
          <li key={p.id} className={present.has(p.id) ? '' : 'offline'}>
            <strong>{p.name}</strong>
            <span>
              {lobby ? (p.ready ? '✅ pronto' : '✍️ scrive…')
                : answering && state.done.includes(p.id) ? '✅ fatto' : `${scoreOf(state, p.id)} pt`}
            </span>
          </li>
        ))}
      </ul>
    </main>
  )
}

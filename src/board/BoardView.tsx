import { QRCodeSVG } from 'qrcode.react'
import { GAME_NAME, linkFor } from '../config'
import {
  LAST_MONTH, MAX_PLAYERS, roundKey, roundScoreOf, scoreOf, stepName, submissionKind,
} from '../game/machine'
import type { GameState } from '../game/types'
import { doneLabel, PHASE_LABEL, roundIcon, roundTitle, signed } from '../labels'
import { useTimer } from '../net/hooks'
import { honours } from '../game/honours'
import { NewYear } from '../NewYear'
import { RulesCard } from '../RulesCard'
import { BluffStage } from './BluffStage'
import { Fit } from './Fit'
import { Fireworks } from '../Festive'
import { MiniStage } from './MiniStage'

interface Props {
  code: string
  state: GameState
  online: boolean
  present: Set<string>
  clockOffset: number
}

/** Usato dal Tabellone e dalla Modalita' TV della Regia: qui non deve mai comparire uno spoiler. */
export function BoardView({ code, state, online, present, clockOffset }: Props) {
  const { seconds, paused } = useTimer(state, clockOffset)
  const { phase } = state
  const lobby = phase === 'LOBBY'
  const ranking = [...state.players].sort((a, b) => scoreOf(state, b.id) - scoreOf(state, a.id))
  const best = ranking.length ? scoreOf(state, ranking[0].id) : 0
  const winners = ranking.filter((p) => scoreOf(state, p.id) === best).map((p) => p.name)
  const answering = submissionKind(state) !== null
  const inRound = answering || phase === 'MINIGAME_PLAY' || phase === 'REVEAL'

  return (
    <main className="board">
      {phase === 'FINISHED' && <Fireworks />}
      <header>
        <h1>🎄 {GAME_NAME}</h1>
        {inRound && <span className="now">{stepName(state.month)} · {state.mini ? roundTitle(state) : PHASE_LABEL[phase]}</span>}
        {seconds !== null && <span className="timer">{paused && '⏸ '}{seconds}</span>}
        <span className="tag">PIN {code}{!online && ' · riconnessione…'}</span>
      </header>

      {!lobby && (
        <ol className="track">
          {state.rounds.map((r, i) => (
            <li key={i} className={i === state.month ? 'now' : i < state.month ? 'past' : ''}>
              <span>{roundIcon(r)}{r.second && roundIcon(r.second)}</span>{stepName(i).slice(0, 3)}
            </li>
          ))}
        </ol>
      )}

      <section className="stage" data-testid="phase" data-phase={phase}>
        <Fit>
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
        ) : inRound && state.mini ? (
          <MiniStage key={`${roundKey(state)}-${state.mini.index}`} state={state} mini={state.mini} clockOffset={clockOffset} />
        ) : inRound && state.prompt ? (
          <BluffStage state={state} />
        ) : phase === 'AWARDS' ? (
          <>
            <h2>Premi della serata</h2>
            <ul className="honours">
              {honours(state).map((h, i) => {
                const open = i < state.players.length - state.awardsLeft
                return (
                  <li key={h.playerId} className={open ? 'open' : ''}>
                    <span key={String(open)}>{open ? h.icon : '🎁'}</span><strong>{state.players.find((p) => p.id === h.playerId)?.name}</strong>
                    <em>{open ? h.title : '? ? ?'}</em><small>{open && h.detail}</small>
                  </li>
                )
              })}
            </ul>
          </>
        ) : phase === 'SCOREBOARD' || phase === 'FINISHED' ? (
          <>
            {phase === 'FINISHED' && <p className="festive">E a vincere è…</p>}
            <h2 className={phase === 'FINISHED' ? 'festive winner' : ''}>{phase === 'FINISHED' ? `🏆 ${winners.join(' e ')}` : `Classifica di ${stepName(state.month)}`}</h2>
            <ol className="ranking">
              {ranking.map((p) => (
                <li key={p.id}>
                  <strong>{p.name}</strong>
                  <span>{phase === 'SCOREBOARD' && signed(roundScoreOf(state, p.id))}</span>
                  <b>{scoreOf(state, p.id)}</b>
                </li>
              ))}
            </ol>
            {phase === 'FINISHED' && <NewYear at={state.newYearAt} clockOffset={clockOffset} />}
          </>
        ) : (
          <>
            <p>{stepName(state.month)}{state.rounds[state.month]?.second && ` · prova ${state.part + 1} di 2`}{state.month === LAST_MONTH && ' · punti doppi'}</p>
            <h2>{roundTitle(state)}</h2>
            <RulesCard state={state} />
          </>
        )}
        </Fit>
      </section>

      {/* In classifica e a fine giro i giocatori sono gia' al centro, e un disegno va visto in grande. */}
      {phase !== 'SCOREBOARD' && phase !== 'AWARDS' && phase !== 'FINISHED'
        && !(phase === 'MINIGAME_PLAY' && (state.mini?.stage === 'show' || state.mini?.kind === 'draw')) && <ul className="players">
        {state.players.map((p) => (
          <li key={p.id} className={present.has(p.id) ? '' : 'offline'}>
            <strong>{p.name}</strong>
            <span>
              {lobby ? (p.ready ? '✅ pronto' : '✍️ scrive…')
                : answering && state.done.includes(p.id) ? doneLabel(state, p.id) : `${scoreOf(state, p.id)} pt`}
            </span>
          </li>
        ))}
      </ul>}
    </main>
  )
}

import type { GameState, Mini } from '../game/types'
import { signed } from '../labels'

/** Quando ha premuto ciascuno: righe sulla stessa scala di tempo, con l'obiettivo o il botto come riferimento. */
export function Timeline({ state, mini }: { state: GameState; mini: Mini }) {
  const { kind, target = 0, popMs = 0, times = {} } = mini
  const pressed = Object.values(times).filter((ms) => ms >= 0)
  // Orologio: l'obiettivo sta al centro e la scala arriva a chi ha sbagliato di piu'.
  const reach = Math.max(1000, ...pressed.map((ms) => Math.abs(ms - target))) * 1.08
  const [from, to] = kind === 'clock' ? [target - reach, target + reach]
    : [0, kind === 'midnight' ? popMs * 1.08 : Math.max(400, ...pressed) * 1.08]
  const at = (ms: number) => (100 * (Math.min(ms, to) - from)) / (to - from)
  const goal = kind === 'clock' ? target : kind === 'midnight' ? popMs : null
  const zero = kind === 'clock' ? target : 0
  return (
    <>
      <ol className="ranking results timeline">
        {mini.results.map((r) => {
          const ms = times[r.playerId]
          const late = kind === 'midnight' && !(ms < popMs)
          const end = late ? popMs : ms
          return (
            <li key={r.playerId}>
              <strong>{state.players.find((p) => p.id === r.playerId)?.name}</strong>
              <div>
                <div className={late ? 'lane late' : 'lane'}>
                  {end >= 0 && <i className="bar" style={{ left: `${at(Math.min(zero, end))}%`, width: `${Math.abs(at(end) - at(zero))}%` }} />}
                  {goal !== null && <i className="goal" style={{ left: `${at(goal)}%` }} />}
                  {end >= 0 && !late && <i className="dot" style={{ left: `${at(end)}%` }} />}
                </div>
                <span>{r.text}</span>
              </div>
              <b>{signed(r.points)}</b>
            </li>
          )
        })}
      </ol>
      {kind === 'clock' && <p className="ends"><span>◀ troppo presto</span><span>troppo tardi ▶</span></p>}
    </>
  )
}

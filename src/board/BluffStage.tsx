import { currentRound } from '../game/machine'
import type { GameState, OptionKind } from '../game/types'

const KIND: Record<OptionKind, string> = { truth: '✅ Verità', lie: '🤥 Bugia', decoy: '🤖 Bugia del gioco' }

/** Domanda, opzioni anonime e rivelazione. Usa solo lo stato pubblico. */
export function BluffStage({ state }: { state: GameState }) {
  const name = (id?: string) => state.players.find((p) => p.id === id)?.name ?? ''
  const shown = new Map(state.revealed.map((r) => [r.id, r]))
  const truth = state.options.find((o) => shown.get(o.id)?.kind === 'truth')
  // Nelle domande assurde le risposte false sono tutte del gioco: inutile ripeterlo.
  const ready = currentRound(state)?.type === 'bluff'
  const [before, after] = (state.prompt ?? '').split('____')

  return (
    <>
      <h2 className="prompt">
        {before}{truth ? <mark>«{truth.text}»</mark> : <span className="blank">____</span>}{after}
      </h2>
      {state.options.length > 0 && (
        <ul className="options">
          {state.options.map((o) => {
            const r = shown.get(o.id)
            return (
              <li key={o.id} className={r ? `shown ${r.kind}` : ''}>
                <b>{o.id}</b>
                <div>
                  {o.text}
                  {r && (
                    <small>
                      {ready && r.kind === 'decoy' ? '🤥 Balla' : KIND[r.kind]}{r.authorId && ` di ${name(r.authorId)}`}
                      {r.voters.length > 0
                        ? ` · ${r.kind === 'truth' ? 'indovinata da' : r.voters.length > 1 ? 'ci cascano' : 'ci casca'} ${r.voters.map(name).join(', ')}`
                        : r.kind === 'truth' ? ' · non l\'ha trovata nessuno' : ''}
                    </small>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}

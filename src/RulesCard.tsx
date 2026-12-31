import { rulesOf } from './labels'
import type { GameState } from './game/types'

/** Regole in breve, mostrate prima di ogni sfida sul tabellone e sui telefoni. */
export function RulesCard({ state }: { state: GameState }) {
  const rules = rulesOf(state)
  if (!rules) return null
  return (
    <div className="rules">
      <ol>{rules.steps.map(([icon, text]) => <li key={text}><span>{icon}</span>{text}</li>)}</ol>
      <p><strong>Punti</strong> {rules.points}</p>
    </div>
  )
}

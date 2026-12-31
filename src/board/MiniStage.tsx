import { CLOCK_VISIBLE_MS, formatNumber, potAt } from '../game/minigames'
import type { GameState, Mini } from '../game/types'
import { signed } from '../labels'
import { useFrame, useLocalInstant } from '../net/hooks'
import { TurnStage } from './TurnStage'

const sec = (ms: number) => (ms / 1000).toFixed(2).replace('.', ',')

export function MiniStage({ state, mini, clockOffset }: { state: GameState; mini: Mini; clockOffset: number }) {
  const start = useLocalInstant(mini.startAt, clockOffset)
  const elapsed = useFrame() - start
  if (state.phase === 'REVEAL') return <Results state={state} mini={mini} />
  const lead = state.players.find((p) => p.id === mini.playerId)?.name
  if (elapsed < 0) return <><p>{PREPARE[mini.kind] ? `Tocca a ${lead}: ${PREPARE[mini.kind]}` : 'Pronti…'}</p><p className="timer">{Math.ceil(-elapsed / 1000)}</p></>

  const name = (id: string) => state.players.find((p) => p.id === id)?.name
  switch (mini.kind) {
    case 'midnight':
      return elapsed >= mini.popMs! ? <><p className="boom">🍾💥</p><h2>BOTTO!</h2></> : (
        <>
          <p className="bottle">🍾</p>
          <p className="timer">{potAt(elapsed)}</p>
          <p>{state.done.length ? `Hanno brindato: ${state.done.map(name).join(', ')}` : 'Chi brinda per primo?'}</p>
        </>
      )
    case 'clock':
      return (
        <>
          <p>Fermatelo a</p><h2>{sec(mini.target!)} secondi</h2>
          <p className="timer">{elapsed < CLOCK_VISIBLE_MS ? sec(elapsed) : '? ? ?'}</p>
        </>
      )
    case 'reflex':
      return <><h2>👀 Occhi sul telefono</h2><p>Toccate solo quando diventa verde</p></>
    case 'who':
      return (
        <>
          <p>Domanda {mini.index! + 1} di {mini.total}</p>
          <h2 className="prompt">{mini.question}</h2>
          {mini.stage === 'show' ? (
            <ol className="ranking results">
              {mini.counts!.map((c) => (
                <li key={c.playerId}><strong>{name(c.playerId)}</strong><span>{'👆'.repeat(c.votes)}</span><b>{c.votes}</b></li>
              ))}
            </ol>
          ) : <p>Votate in segreto dal telefono</p>}
        </>
      )
    case 'estimate':
      return (
        <>
          <h2 className="prompt">{mini.question}</h2>
          {mini.stage === 'bet'
            ? <><p>Quale stima è la più vicina? Scommettete dal telefono.</p>
                <ul className="options">{state.options.map((o) => <li key={o.id}><b>{o.id}</b><div>{o.text}</div></li>)}</ul></>
            : <p>Scrivete la vostra stima sul telefono</p>}
        </>
      )
    default: return <TurnStage state={state} mini={mini} />
  }
}

const PREPARE: Partial<Record<Mini['kind'], string>> = {
  mime: 'leggi la frase e alzati!', taboo: 'leggi la parola e quelle vietate!', draw: 'leggi la parola e prepara il dito!',
}
const TURN_RESULT: Partial<Record<Mini['kind'], string>> = {
  who: 'Chi vi conosce meglio', quiz: 'Chi si conosce davvero', emoji: 'Cinefili in classifica', mime: 'Applausi!',
  gifts: 'Chi porta a casa di più', joke: 'I più spiritosi',
  taboo: 'Chi ha la lingua più sciolta', draw: 'Mostra d\'arte', impostor: 'Spie e detective',
}

function Results({ state, mini }: { state: GameState; mini: Mini }) {
  const name = (id: string) => state.players.find((p) => p.id === id)?.name
  return (
    <>
      {mini.kind === 'clock' && <h2>Obiettivo: {sec(mini.target!)}</h2>}
      {mini.kind === 'midnight' && <h2>Il tappo salta a {sec(mini.popMs!)} s</h2>}
      {mini.kind === 'reflex' && <h2>I più veloci</h2>}
      {TURN_RESULT[mini.kind] && <h2>{TURN_RESULT[mini.kind]}</h2>}
      {mini.kind === 'estimate' && <><p className="asked">{mini.question}</p><h2>{formatNumber(mini.answer ?? 0)}</h2></>}
      <ol className="ranking results">
        {mini.results.map((r) => (
          <li key={r.playerId}><strong>{name(r.playerId)}</strong><span>{r.text}</span><b>{signed(r.points)}</b></li>
        ))}
      </ol>
    </>
  )
}

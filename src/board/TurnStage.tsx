import { thievesOf } from '../game/turns'
import type { GameState, Gift, Mini } from '../game/types'
import { signed } from '../labels'

const GIFT: Record<Gift, [string, string]> = {
  big: ['💎', 'Regalone +20'], small: ['🍬', 'Regalino +10'], coal: ['⚫', 'Carbone −10'], steal: ['😈', 'Furto di 10'],
}

/** Tabellone dei giochi a giri. Usa solo lo stato pubblico: niente soluzioni prima della fine del giro. */
export function TurnStage({ state, mini }: { state: GameState; mini: Mini }) {
  const name = (id?: string) => state.players.find((p) => p.id === id)?.name ?? ''
  const show = mini.stage === 'show'
  const step = `${mini.index! + 1} di ${mini.total}`
  const rows = show && (
    <ol className="ranking results">
      {mini.turn!.map((r) => (
        <li key={r.playerId}><strong>{name(r.playerId)}</strong><span>{r.text}</span><b>{signed(r.points)}</b></li>
      ))}
    </ol>
  )
  switch (mini.kind) {
    case 'quiz':
      return (
        <>
          <p>Domanda {step} su {name(mini.playerId)}</p>
          <h2 className="prompt">{mini.question}</h2>
          {show ? <><h2>{mini.solution || `${name(mini.playerId)} non ha risposto`}</h2>{rows}</>
            : <><ul className="options">{state.options.map((o) => <li key={o.id}><b>{o.id}</b><div>{o.text}</div></li>)}</ul>
                <p>{name(mini.playerId)} risponde in segreto, gli altri indovinano</p></>}
        </>
      )
    case 'emoji':
      return (
        <>
          <p>Film {step}</p>
          <p className={show ? 'emoji small' : 'emoji'}>{mini.question}</p>
          {show ? <><h2>{mini.solution}</h2>{rows}</>
            : <p>{state.done.length ? `✅ ${state.done.map(name).join(', ')}` : 'Scrivete il titolo sul telefono'}</p>}
        </>
      )
    case 'mime':
      return show
        ? <><p>{name(mini.playerId)} mimava</p><h2>{mini.solution || 'Un mistero'}</h2>{rows}
            {mini.index! + 1 < mini.total! && <p>Poi tocca a un altro: preparatevi!</p>}</>
        : <><p>Mimo {step}</p><h2>🎭 {name(mini.playerId)}</h2><p>Gli altri toccano la frase giusta sul telefono</p></>
    case 'gifts':
      return (
        <>
          <p>Giro {step}</p>
          <ul className="gifts">
            {state.options.map((o, i) => {
              const box = mini.boxes?.[i]
              return (
                <li key={o.id} className={`parcel${o.id} ${box ? 'open' : ''}`}>
                  <span>{box ? GIFT[box.gift][0] : '🎁'}</span>
                  <strong>{box ? GIFT[box.gift][1] : o.text}</strong>
                  <small>{box ? box.players.map(name).join(', ') || 'nessuno' : ''}</small>
                </li>
              )
            })}
          </ul>
          {show ? rows : <p>{mini.stage === 'steal'
            ? `😈 ${thievesOf(mini.boxes).map(name).join(' e ')}: a chi rubi?` : 'Scegliete un pacco dal telefono'}</p>}
        </>
      )
    default: {
      const [before, after] = (mini.question ?? '').split('____')
      return (
        <>
          <p>Frase {step}</p>
          <h2 className="prompt">{before}<span className="blank">____</span>{after}</h2>
          {show ? (
            <ul className="options">
              {mini.turn!.map((r, i) => (
                <li key={r.playerId} className={r.points && r.points === mini.turn![0].points ? 'shown truth' : ''}>
                  <b>{i === 0 && r.points ? '🏆' : '😂'}</b>
                  <div>{r.text}<small>{name(r.playerId)} · {signed(r.points)}</small></div>
                </li>
              ))}
              {!mini.turn!.length && <li>Nessuna battuta: pubblico difficile stasera!</li>}
            </ul>
          ) : mini.stage === 'vote' ? (
            <><ul className="options">{state.options.map((o) => <li key={o.id}><b>{o.id}</b><div>{o.text}</div></li>)}</ul>
              <p>Votate la più divertente dal telefono</p></>
          ) : <p>Scrivete sul telefono la risposta più divertente</p>}
        </>
      )
    }
  }
}

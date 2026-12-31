import { roundKey } from '../game/machine'
import { inSeconds } from '../game/text'
import { thievesOf } from '../game/turns'
import type { GameState, Gift, Mini } from '../game/types'
import { signed } from '../labels'
import { useDrawing } from '../net/drawing'
import { Sketch } from '../Sketch'

const GIFT: Record<Gift, [string, string]> = {
  big: ['💎', 'Regalone +20'], small: ['🍬', 'Regalino +10'], coal: ['⚫', 'Carbone −10'], steal: ['😈', 'Furto di 10'],
}

/** Tabellone dei giochi a giri. Usa solo lo stato pubblico: niente soluzioni prima della fine del giro. */
export function TurnStage({ state, mini }: { state: GameState; mini: Mini }) {
  const name = (id?: string) => state.players.find((p) => p.id === id)?.name ?? ''
  const drawing = useDrawing(`${roundKey(state)}-${mini.index}`)
  const show = mini.stage === 'show'
  const solved = state.done.length
    ? `✅ ${state.done.map((id) => `${name(id)} ${inSeconds(mini.times?.[id] ?? 0, 1)} s`).join(' · ')}` : ''
  const attempts = !!mini.wrong?.length && (
    <p className="attempts">{mini.wrong.slice(-4).map((w, i) => <span key={i}>❌ {name(w.playerId)}: «{w.text}»</span>)}</p>
  )
  const step = `${mini.index! + 1} di ${mini.total}`
  const rows = show && (
    <ol className="ranking results">
      {mini.turn!.map((r) => (
        <li key={r.playerId}><strong>{name(r.playerId)}</strong><span>{r.text}</span><b>{signed(r.points)}</b></li>
      ))}
    </ol>
  )
  switch (mini.kind) {
    case 'facts':
      return (
        <>
          <p>Frase {step}</p>
          <h2 className="prompt">«{mini.question}»</h2>
          {show ? <><h2>{mini.solution === 'Vero' ? '✅ Vero!' : '🤥 Balla!'}</h2><p className="asked">{mini.note}</p>{rows}</>
            : <p>Vero o balla? Rispondete dal telefono</p>}
        </>
      )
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
            : <><p>{solved || 'Scrivete il titolo sul telefono'}</p>{attempts}</>}
        </>
      )
    case 'mime':
      return show
        ? <><p>{name(mini.playerId)} mimava</p><h2>{mini.solution || 'Un mistero'}</h2>{rows}
            {mini.index! + 1 < mini.total! && <p>Poi tocca a un altro: preparatevi!</p>}</>
        : <><p>Mimo {step}</p><h2>🎭 {name(mini.playerId)}</h2><p>Gli altri toccano la frase giusta sul telefono</p></>
    case 'taboo':
      return show
        ? <><p>La parola di {name(mini.playerId)} era</p><h2>{mini.solution}</h2>
            <p>🚫 {mini.hands?.[mini.playerId!]?.banned?.join(' · ')}</p>{rows}</>
        : <><p>Parola {step}</p><h2>🗣️ {name(mini.playerId)}</h2><p>{solved || 'Ascoltate e scrivete la parola sul telefono'}</p>{attempts}</>
    case 'draw':
      return show
        ? <><h2>{mini.solution}</h2><div className="gallery"><Sketch strokes={drawing} />{rows}</div></>
        : <><p>Disegno {step} · 🎨 {name(mini.playerId)}</p><Sketch strokes={drawing} /><p>{solved || 'Che cos\'è? Scrivetelo sul telefono'}</p>{attempts}</>
    case 'impostor':
      return show ? (
        <><h2>{mini.solution}</h2>
          <p>{name(mini.impostor)} aveva <strong>{mini.hands?.[mini.impostor!]?.word}</strong>, gli altri{' '}
            <strong>{mini.hands?.[mini.order!.find((id) => id !== mini.impostor)!]?.word}</strong></p>{rows}</>
      ) : mini.stage === 'vote' ? <><p>Giro {step}</p><h2>🕵️ Chi è l'infiltrato?</h2><p>Votate dal telefono</p></> : (
        <><p>Giro {step} · un indizio a testa, ad alta voce</p>
          <ol className="speakers">{mini.order!.map((id, i) => <li key={id}><b>{i + 1}</b>{name(id)}</li>)}</ol>
          <p>Uno di voi ha una parola diversa…</p></>
      )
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
                  <div>{r.text}<small>{name(r.playerId)} · {signed(r.points)}{!!r.voters?.length && ` · 👆 ${r.voters.map(name).join(', ')}`}</small></div>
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

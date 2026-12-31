import { useEffect, useState, type FormEvent } from 'react'
import { MAX_ANSWER } from '../game/text'
import { roundKey } from '../game/machine'
import { signed } from '../labels'
import { DrawPad } from './DrawPad'
import { Waiting, type MiniProps } from './MiniPlay'
import { REASON, useSubmit } from './useSubmit'

/** Scelta con un tocco tra le opzioni del giro. */
function Choices(props: MiniProps & { className?: string }) {
  const { state, mini } = props
  const { submit, sent, accepted, waiting, message } = useSubmit(props, `${mini.kind}-play${mini.index!}`)
  return (
    <div className={`votes ${props.className ?? ''}`}>
      {state.options.map((o) => (
        <button key={o.id} data-option={o.id} className={sent?.value === o.id ? 'primary' : ''}
          disabled={accepted || waiting || mini.used?.includes(o.id)} onClick={() => void submit(o.id)}>{o.text}</button>
      ))}
      {accepted && <Waiting />}
      {message && <p className="error">{message}</p>}
    </div>
  )
}

export function FactsPlay(props: MiniProps) {
  const { mini } = props
  return <><p>Frase {mini.index! + 1} di {mini.total}</p><p className="prompt">«{mini.question}»</p><Choices {...props} className="truths" /></>
}

export function QuizPlay(props: MiniProps) {
  const { me, state, mini } = props
  const star = state.players.find((p) => p.id === mini.playerId)?.name
  return (
    <>
      <p>Domanda {mini.index! + 1} di {mini.total}</p>
      <p className="prompt">{mini.question}</p>
      <p>{mini.playerId === me.id ? '⭐ Parla di te: rispondi con sincerità' : `Che cosa ha scelto ${star}?`}</p>
      <Choices {...props} />
    </>
  )
}

export function GiftPlay(props: MiniProps) {
  return <><p>Giro {props.mini.index! + 1} di {props.mini.total}: quale pacco apri?</p><Choices {...props} className="parcels" /></>
}

/** Una risposta scritta: il titolo di un film o una battuta. Allo scadere parte da sola. */
function Written(props: MiniProps & { label: string; button: string; done: string }) {
  const { mini, seconds, label, button, done } = props
  const { submit, sent, accepted, waiting, message } = useSubmit(props, `${mini.kind}-play${mini.index!}`,
    { ...REASON, duplicate: 'Qualcuno ha già scritto la stessa battuta. Provane un\'altra.' })
  const [text, setText] = useState('')
  const [auto, setAuto] = useState(false)
  useEffect(() => {
    if (seconds !== null && seconds <= 1 && !auto && !accepted && !waiting && text.trim()) {
      setAuto(true)
      void submit(text)
    }
  })
  if (accepted) return <><h2>{done}</h2><p>«{sent?.value ?? text}»</p><Waiting /></>
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); if (!waiting) void submit(text) }}>
      <label>{label}
        {/* Resta attivo durante il controllo: la tastiera non si chiude tra un tentativo e l'altro. */}
        <input value={text} maxLength={MAX_ANSWER} autoFocus autoComplete="off" enterKeyHint="send" onChange={(e) => setText(e.target.value)} />
      </label>
      {message && <p className="error" role="alert">{message}</p>}
      <button className="primary" disabled={waiting || !text.trim()}>{waiting ? 'Controllo…' : button}</button>
    </form>
  )
}

export function EmojiPlay(props: MiniProps) {
  return (
    <>
      <p>Film {props.mini.index! + 1} di {props.mini.total}</p>
      <p className="emoji">{props.mini.question}</p>
      <Written {...props} label="Che film è?" button="È questo!" done="🎬 Indovinato!" />
    </>
  )
}

export function JokePlay(props: MiniProps) {
  return <><p className="prompt">{props.mini.question}</p><Written {...props} label="La tua risposta" button="Invia la battuta" done="😂 Battuta inviata" /></>
}

export function MimePlay(props: MiniProps) {
  const { me, state, mini } = props
  if (mini.playerId === me.id) return <MimePhrase {...props} />
  return <><p>{state.players.find((p) => p.id === mini.playerId)?.name} mima: che cos'è?</p><Choices {...props} className="phrases" /></>
}
/** La frase la sorteggia il telefono di chi mima: nessun altro schermo la riceve, nemmeno di nascosto. */
function MimePhrase(props: MiniProps) {
  const { state, mini } = props
  const { submit, sent, message } = useSubmit(props, `mime-play${mini.index!}`)
  const [picked] = useState(() => {
    const free = state.options.filter((o) => !mini.used?.includes(o.id))
    return sent?.value ?? free[Math.floor(Math.random() * free.length)]?.id
  })
  useEffect(() => {
    if (sent || !picked) return
    const t = setTimeout(() => void submit(picked), message ? 2000 : 0)
    return () => clearTimeout(t)
    // submit cambia a ogni disegno: contano solo l'esito e la frase.
  }, [!sent, picked, message])
  return (
    <>
      <p>🤐 Mima senza parlare:</p>
      <h2 className="phrase" data-phrase={picked}>{state.options.find((o) => o.id === picked)?.text}</h2>
      <p>Non far vedere il telefono!</p>
    </>
  )
}

const leadName = ({ state, mini }: MiniProps) => state.players.find((p) => p.id === mini.playerId)?.name

export function TabooPlay(props: MiniProps) {
  const hand = props.mini.hands?.[props.me.id]
  if (!hand) return <><p>{leadName(props)} parla: di che parola si tratta?</p><Written {...props} label="La parola è" button="È questa!" done="🗣️ Indovinata!" /></>
  return (
    <>
      <p>🗣️ Fai indovinare, parlando:</p>
      <h2 className="phrase" data-word={hand.word}>{hand.word}</h2>
      <p>Senza dire:</p>
      <ul className="banned">{hand.banned?.map((w) => <li key={w}>🚫 {w}</li>)}</ul>
    </>
  )
}

export function DrawPlay(props: MiniProps) {
  const hand = props.mini.hands?.[props.me.id]
  if (!hand) return <><p>{leadName(props)} disegna: guarda la TV!</p><Written {...props} label="Che cos'è?" button="È questo!" done="🎨 Indovinato!" /></>
  return (
    <>
      <p>Disegna: <strong className="phrase" data-word={hand.word}>{hand.word}</strong></p>
      <DrawPad drawingKey={`${roundKey(props.state)}-${props.mini.index}`} send={props.onDraw} />
    </>
  )
}

export function ImpostorPlay({ me, state, mini }: MiniProps) {
  const turn = (mini.order?.indexOf(me.id) ?? 0) + 1
  return (
    <>
      <p>La tua parola segreta:</p>
      <h2 className="phrase" data-word={mini.hands?.[me.id]?.word}>{mini.hands?.[me.id]?.word}</h2>
      <p>Quando tocca a te, di' ad alta voce <strong>un solo indizio</strong>.</p>
      <p>Parli per {turn}º su {state.players.length}. E se l'infiltrato fossi tu? 🕵️</p>
    </>
  )
}

export function SuspectVote(props: MiniProps) {
  const { me, state, mini } = props
  const { submit, sent, accepted, waiting, message } = useSubmit(props, `impostor-vote${mini.index!}`)
  return (
    <div className="votes">
      <p>La tua parola era <strong>{mini.hands?.[me.id]?.word}</strong></p>
      <p className="prompt">Chi ha la parola diversa?</p>
      {state.players.filter((p) => p.id !== me.id).map((p) => (
        <button key={p.id} className={sent?.value === p.id ? 'primary' : ''} disabled={accepted || waiting}
          onClick={() => void submit(p.id)}>{p.name}</button>
      ))}
      {accepted && <Waiting />}
      {message && <p className="error">{message}</p>}
    </div>
  )
}

export function StealPlay(props: MiniProps) {
  const { me, state, mini } = props
  const { submit, sent, accepted, waiting, message } = useSubmit(props, `gifts-steal${mini.index!}`)
  const thieves = mini.boxes?.find((b) => b.gift === 'steal')?.players ?? []
  if (!thieves.includes(me.id)) {
    return <><h2>😈 Attenti alle tasche!</h2><p>{thieves.map((id) => state.players.find((p) => p.id === id)?.name).join(' e ')} sta scegliendo a chi rubare.</p></>
  }
  return (
    <div className="votes">
      <h2>😈 A chi rubi {Math.trunc(10 / thieves.length)} punti?</h2>
      {state.players.filter((p) => p.id !== me.id).map((p) => (
        <button key={p.id} className={sent?.value === p.id ? 'primary' : ''} disabled={accepted || waiting}
          onClick={() => void submit(p.id)}>{p.name}</button>
      ))}
      {accepted && <Waiting />}
      {message && <p className="error">{message}</p>}
    </div>
  )
}

/** Com'e' andato il giro appena chiuso. */
export function TurnResult({ me, mini }: MiniProps) {
  const mine = mini.turn?.find((r) => r.playerId === me.id)
  return (
    <>
      {mini.solution && <p className="prompt">{mini.kind !== 'facts' ? mini.solution : mini.solution === 'Vero' ? '✅ Era vero!' : '🤥 Era una balla!'}</p>}
      <p className="timer">{signed(mine?.points ?? 0)}</p>
      <p>{mine && mini.kind !== 'joke' ? `${mini.kind === 'facts' ? 'Tu: ' : ''}${mine.text}` : '👀 Guarda il tabellone'}</p>
    </>
  )
}

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CLOCK_VISIBLE_MS, FALSE_START, formatNumber, HUMAN_MS, potAt } from '../game/minigames'
import type { Mini } from '../game/types'
import { useFrame, useLocalInstant } from '../net/hooks'
import type { Props } from './RoundView'
import { useSubmit } from './useSubmit'

export type MiniProps = Props & { mini: Mini }
const sec = (ms: number) => (ms / 1000).toFixed(2).replace('.', ',')
const BOOM_MS = 2200
export const Waiting = () => <p>Aspettiamo gli altri.</p>

export function ClockPlay(props: MiniProps) {
  const { mini, clockOffset } = props
  const { submit, sent, message } = useSubmit(props, 'mini')
  const start = useLocalInstant(mini.startAt, clockOffset)
  const elapsed = useFrame() - start

  if (sent) return <><h2>🛑 Fermato!</h2><p>Il tempo esatto lo scopri alla rivelazione.</p><Waiting /></>
  return (
    <>
      <p>Ferma il cronometro a <strong>{sec(mini.target!)}</strong> secondi</p>
      <p className="timer">{elapsed < 0 ? Math.ceil(-elapsed / 1000) : elapsed < CLOCK_VISIBLE_MS ? sec(elapsed) : '?'}</p>
      <button className="pad stop" disabled={elapsed < 0}
        onPointerDown={() => void submit(String(Math.round(performance.now() - start)))}>STOP</button>
      {message && <p className="error">{message}</p>}
    </>
  )
}

const TRAPS: [string, string][] = [
  ['ASPETTA…', 'red'], ['NON TOCCARE', 'grey'], ['QUASI…', 'orange'], ['ANCORA NO', 'red'], ['FERMO LÌ', 'grey'],
  ['ORA! …scherzavo', 'orange'], ['TOCCA! …no', 'red'], ['CI SIAMO QUASI', 'grey'], ['RESPIRA', 'orange'],
]

export function ReflexPlay(props: MiniProps) {
  const { mini, clockOffset } = props
  const { submit, sent, message } = useSubmit(props, 'mini')
  const go = useLocalInstant(mini.goAt!, clockOffset)
  // Chi apre la pagina a verde gia' scattato viene cronometrato dal vero via, non da quando lo vede.
  const [green, setGreen] = useState(() => performance.now() >= go)
  const shownAt = useRef(go)
  const [trap, setTrap] = useState(0)

  useEffect(() => {
    if (green) return
    const t = setTimeout(() => {
      setGreen(true)
      // Il tempo parte da quando il verde e' davvero sullo schermo.
      requestAnimationFrame(() => { shownAt.current = performance.now() })
      shownAt.current = performance.now()
    }, Math.max(0, go - performance.now()))
    const change = setInterval(() => setTrap((i) => (i + 1 + Math.floor(Math.random() * (TRAPS.length - 1))) % TRAPS.length), 850)
    return () => { clearTimeout(t); clearInterval(change) }
  }, [green, go])

  if (sent) {
    const early = sent.value === FALSE_START || Number(sent.value) < HUMAN_MS
    return <><h2>{early ? '🚫 FALSA PARTENZA' : `⚡ ${sent.value} ms`}</h2><Waiting /></>
  }
  const [text, color] = green ? ['TOCCA!', 'green'] : TRAPS[trap]
  return (
    <>
      <button className={`pad ${color}`} data-green={green}
        onPointerDown={() => void submit(green ? String(Math.round(Math.max(0, performance.now() - shownAt.current))) : FALSE_START)}>
        {text}
      </button>
      {message && <p className="error">{message}</p>}
    </>
  )
}

export function MidnightPlay(props: MiniProps) {
  const { mini, clockOffset } = props
  const { submit, sent, message } = useSubmit(props, 'mini')
  const start = useLocalInstant(mini.startAt, clockOffset)
  const elapsed = useFrame() - start
  const popped = elapsed >= mini.popMs!
  const send = () => void submit(String(Math.round(performance.now() - start)))

  // Chi non ha brindato lo comunica da solo, dopo aver lasciato a tutti il tempo di godersi il botto.
  const told = useRef(false)
  useEffect(() => {
    if (elapsed >= mini.popMs! + BOOM_MS && !sent && !told.current) { told.current = true; send() }
  })

  if (popped && (!sent || Number(sent.value) >= mini.popMs!)) {
    return <><p className="boom">💥</p><h2>Il tappo è saltato!</h2><p>Niente bottino.</p></>
  }
  if (sent) return <><h2>🥂 Hai brindato!</h2><p className="timer">+{potAt(Number(sent.value))}</p><p>Vediamo chi resiste ancora.</p></>
  return (
    <>
      <p className="timer">{elapsed < 0 ? Math.ceil(-elapsed / 1000) : potAt(elapsed)}</p>
      <button className="pad toast" disabled={elapsed < 0} onPointerDown={send}>🍾<br />BRINDA</button>
      {message && <p className="error">{message}</p>}
    </>
  )
}

export function WhoPlay(props: MiniProps) {
  const { me, state, mini } = props
  const { submit, sent, accepted, waiting, message } = useSubmit(props, `who-play${mini.index!}`)
  if (mini.stage === 'show') return <><p className="prompt">{mini.question}</p><p>👀 Guarda i voti sul tabellone</p></>
  return (
    <div className="votes">
      <p>Domanda {mini.index! + 1} di {mini.total}</p>
      <p className="prompt">{mini.question}</p>
      {state.players.map((p) => (
        <button key={p.id} className={sent?.value === p.id ? 'primary' : ''} disabled={accepted || waiting}
          onClick={() => void submit(p.id)}>{p.name}{p.id === me.id && ' (io!)'}</button>
      ))}
      {accepted && <Waiting />}
      {message && <p className="error">{message}</p>}
    </div>
  )
}

export function EstimatePlay(props: MiniProps) {
  const { mini, seconds } = props
  const { submit, sent, accepted, waiting, message } = useSubmit(props, 'mini')
  const [text, setText] = useState('')
  const [auto, setAuto] = useState(false)
  useEffect(() => {
    if (seconds !== null && seconds <= 1 && !auto && !accepted && !waiting && text) {
      setAuto(true)
      void submit(text)
    }
  })
  if (sent) return <><h2>✅ Stima inviata: {formatNumber(Number(sent.value))}</h2><Waiting /></>
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); void submit(text) }}>
      <p className="prompt">{mini.question}</p>
      <label>La tua stima
        <input className="number" value={text && formatNumber(Number(text))} inputMode="numeric" autoComplete="off" autoFocus
          onChange={(e) => setText(e.target.value.replace(/\D/g, '').slice(0, 12))} />
      </label>
      <button className="primary" disabled={!text}>Invia la stima</button>
      {message && <p className="error">{message}</p>}
    </form>
  )
}

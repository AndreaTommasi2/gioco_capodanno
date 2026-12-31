import { useRef, useState } from 'react'
import { GAME_NAME, ROOM_PARAM } from '../config'
import { errorText } from '../net/backend'
import { useRoom, useTvPairing, useWakeLock } from '../net/hooks'
import { load, save } from '../net/session'
import { BoardView } from './BoardView'
import { Lights, Snow } from './Festive'
import { useSounds } from './sounds'

export function BoardApp() {
  const [code, setCode] = useState(() => ROOM_PARAM || load<string>('board') || '')
  const [error, setError] = useState('')
  const [input, setInput] = useState('')
  useWakeLock()

  function open(next: string) {
    // Un eventuale ?room= vecchio non deve riportare indietro al prossimo ricaricamento.
    const url = new URL(location.href)
    url.searchParams.delete('room')
    history.replaceState(null, '', url)
    save('board', next || null)
    setCode(next)
  }
  // Una TV in uso segue solo la propria Regia; se quella non c'e' piu', torna libera.
  // Finche' non si sa chi e' presente, la si considera in uso.
  const hostOnline = useRef(true)
  useTvPairing((invite) => {
    if (invite.code === code || (code && hostOnline.current && invite.from !== code)) return
    hostOnline.current = true
    setError('')
    open(invite.code)
  })

  if (code) return <Connected key={code} code={code} hostOnline={hostOnline} onLost={(e) => { setError(errorText(e)); open('') }} />
  return (
    <main className="board">
      <Snow />
      <Lights />
      <section className="stage">
        <h1>🎄 {GAME_NAME}</h1>
        <h2>Tabellone pronto</h2>
        <p>Ora dal telefono della Regia tocca «Collega la TV»</p>
        {error && <p className="error" role="alert">{error}</p>}
        <form className="row" onSubmit={(e) => { e.preventDefault(); setError(''); open(input) }}>
          <label>oppure scrivi il PIN
            <input className="pin" value={input} maxLength={4} autoCapitalize="characters" autoComplete="off"
              onChange={(e) => setInput(e.target.value.toUpperCase().trim())} />
          </label>
          <button disabled={input.length !== 4}>Collega</button>
        </form>
      </section>
    </main>
  )
}

function Connected({ code, hostOnline, onLost }: {
  code: string; hostOnline: { current: boolean }; onLost: (e: string) => void
}) {
  const room = useRoom(code, 'board', onLost)
  useSounds(room.state, room.clockOffset, true)
  if (room.present.size) hostOnline.current = room.present.has('host')
  if (!room.state) return <main className="board"><section className="stage"><p>Collegamento a {code}…</p></section></main>
  save('board', code)
  return <BoardView code={code} {...room} state={room.state} />
}

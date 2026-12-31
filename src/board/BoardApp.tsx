import { useState } from 'react'
import { ROOM_PARAM } from '../config'
import { errorText } from '../net/backend'
import { useRoom, useWakeLock } from '../net/hooks'
import { load, save } from '../net/session'
import { BoardView } from './BoardView'

export function BoardApp() {
  const [code, setCode] = useState(() => ROOM_PARAM || load<string>('board') || '')
  const [error, setError] = useState('')
  const [input, setInput] = useState('')
  useWakeLock()

  if (code) {
    return (
      <Connected
        code={code}
        onLost={(e) => { save('board', null); setError(errorText(e)); setCode('') }}
      />
    )
  }
  return (
    <main className="panel">
      <h1>📺 Tabellone</h1>
      <form onSubmit={(e) => { e.preventDefault(); setError(''); setCode(input) }}>
        <label>PIN della stanza
          <input className="pin" value={input} maxLength={4} autoCapitalize="characters" autoComplete="off"
            onChange={(e) => setInput(e.target.value.toUpperCase().trim())} />
        </label>
        <button className="primary" disabled={input.length !== 4}>Collega</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
    </main>
  )
}

function Connected({ code, onLost }: { code: string; onLost: (e: string) => void }) {
  const room = useRoom(code, 'board', onLost)
  if (!room.state) return <main className="panel"><p>Collegamento a {code}…</p></main>
  save('board', code)
  return <BoardView code={code} {...room} state={room.state} />
}

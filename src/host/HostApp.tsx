import { useState } from 'react'
import { initialState } from '../game/machine'
import { backend, errorText, type HostCreds } from '../net/backend'
import { useWakeLock } from '../net/hooks'
import { load, save } from '../net/session'
import { HostRoom } from './HostRoom'

export function HostApp() {
  const [creds, setCreds] = useState(() => load<HostCreds>('host'))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useWakeLock()

  const leave = (message = '') => {
    if (creds) save('lastRoom', creds.code)
    save('host', null)
    setCreds(null)
    setError(message)
  }

  async function create() {
    setBusy(true)
    setError('')
    try {
      const c = await backend.createRoom(initialState())
      save('host', c)
      setCreds(c)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  if (creds) return <HostRoom key={creds.code} creds={creds} onLeave={leave} />
  return (
    <main className="panel">
      <h1>🎬 Regia</h1>
      <p>Crea la stanza e dai il PIN ai giocatori.</p>
      <button className="primary" onClick={create} disabled={busy}>{busy ? 'Creo…' : 'Crea la stanza'}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </main>
  )
}

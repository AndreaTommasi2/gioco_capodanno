import { useCallback, useEffect, useRef, useState } from 'react'
import { DURATIONS, reduce, stepKey, type Action } from '../game/machine'
import type { GameState } from '../game/types'
import { backend, errorCode, type Connection, type EventName, type HostCreds, type PlayerRow } from './backend'

interface StateMessage { state: GameState; sentAt: number }

const REFRESH_MS = 20_000
const LOBBY_REFRESH_MS = 4000
const SAVE_TIMEOUT_MS = 2500

/** Tabellone e giocatori: seguono lo stato della Regia. */
export function useRoom(code: string, presenceKey: string, onLost?: (code: string) => void) {
  const [state, setState] = useState<GameState | null>(null)
  const [online, setOnline] = useState(false)
  const [present, setPresent] = useState<Set<string>>(new Set())
  /** Orologio Regia meno orologio locale. */
  const [clockOffset, setClockOffset] = useState(0)
  const conn = useRef<Connection | null>(null)
  const lost = useRef(onLost)
  lost.current = onLost

  useEffect(() => {
    let alive = true
    const adopt = (next: GameState) => {
      if (alive) setState((cur) => (!cur || next.version > cur.version ? next : cur))
    }
    const refresh = () => {
      backend.getRoom(code).then(adopt).catch((e) => {
        if (alive && errorCode(e) === 'ROOM_NOT_FOUND') lost.current?.('ROOM_NOT_FOUND')
      })
    }
    const c = backend.connect(code, presenceKey, {
      onEvent(name, payload) {
        if (name !== 'state') return
        const msg = payload as StateMessage
        setClockOffset(msg.sentAt - Date.now())
        adopt(msg.state)
      },
      onPresence: setPresent,
      onStatus(ok) { setOnline(ok); if (ok) refresh() },
    })
    conn.current = c
    refresh()
    // Rete di sicurezza se un broadcast va perso: una lettura leggera ogni 20 secondi.
    const timer = setInterval(refresh, REFRESH_MS)
    return () => { alive = false; clearInterval(timer); c.close() }
  }, [code, presenceKey])

  const send = useCallback((name: EventName, payload?: unknown) => conn.current?.send(name, payload), [])
  return { state, online, present, clockOffset, send }
}

const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error('TIMEOUT')), ms))])

/** Regia: l'unica che esegue reduce(), salva e trasmette. */
export function useHost(creds: HostCreds, onLost: (code: string) => void) {
  const [state, setState] = useState<GameState | null>(null)
  const [rows, setRows] = useState<PlayerRow[]>([])
  const [online, setOnline] = useState(false)
  const [present, setPresent] = useState<Set<string>>(new Set())
  const [unsaved, setUnsaved] = useState(false)
  const current = useRef<GameState | null>(null)
  const priv = useRef<Record<string, unknown>>({})
  const conn = useRef<Connection | null>(null)
  const alive = useRef(true)
  const saving = useRef(false)
  const lost = useRef(onLost)
  lost.current = onLost

  const adopt = useCallback((next: GameState) => {
    if (current.current && next.version <= current.current.version) return
    current.current = next
    setState(next)
  }, [])

  /** Salva e trasmette l'ultimo stato. Se il DB non risponde trasmette comunque e riprova. */
  const publish = useCallback(async () => {
    if (saving.current) return
    saving.current = true
    let done = -1
    while (alive.current && current.current && current.current.version !== done) {
      const s = current.current
      let failed = false
      try {
        const accepted = await withTimeout(backend.hostSave(creds, s, priv.current), SAVE_TIMEOUT_MS)
        // Un'altra scheda della Regia e' piu' avanti: ci si allinea a quella.
        if (!accepted) adopt((await backend.hostLoad(creds)).state)
        done = s.version
      } catch (e) {
        if (errorCode(e) === 'BAD_HOST') { lost.current('BAD_HOST'); break }
        failed = true
      }
      setUnsaved(failed)
      conn.current?.send('state', { state: current.current, sentAt: Date.now() } satisfies StateMessage)
      if (failed) await new Promise((r) => setTimeout(r, 1500))
    }
    saving.current = false
  }, [creds, adopt])

  const dispatch = useCallback((action: Action) => {
    if (!current.current) return
    const next = reduce(current.current, action, Date.now())
    if (next === current.current) return
    adopt(next)
    void publish()
  }, [adopt, publish])

  const loadOnce = useCallback(async () => {
    try {
      const snap = await backend.hostLoad(creds)
      if (!alive.current) return
      if (!current.current) priv.current = snap.private
      adopt(snap.state)
      setRows(snap.players)
      dispatch({
        type: 'SYNC_PLAYERS',
        players: snap.players.map((p) => ({ id: p.id, name: p.name, seat: p.seat, ready: !!p.anecdote })),
      })
    } catch (e) {
      const code = errorCode(e)
      if (alive.current && (code === 'BAD_HOST' || code === 'ROOM_NOT_FOUND')) lost.current(code)
    }
  }, [creds, adopt, dispatch])

  /** Una lettura alla volta: due risposte fuori ordine riporterebbero indietro l'elenco dei giocatori. */
  const loading = useRef<Promise<void> | null>(null)
  const again = useRef(false)
  const refresh = useCallback((): Promise<void> => {
    again.current = true
    loading.current ??= (async () => {
      while (again.current && alive.current) {
        again.current = false
        await loadOnce()
      }
      loading.current = null
    })()
    return loading.current
  }, [loadOnce])

  useEffect(() => {
    alive.current = true
    const c = backend.connect(creds.code, 'host', {
      onEvent(name, payload) {
        if (name === 'players') void refresh()
        if (name === 'state') adopt((payload as StateMessage).state)
      },
      onPresence: setPresent,
      onStatus(ok) { setOnline(ok); if (ok) void refresh() },
    })
    conn.current = c
    void refresh()
    return () => { alive.current = false; c.close() }
  }, [creds, refresh, adopt])

  const inLobby = state?.phase === 'LOBBY'
  useEffect(() => {
    const timer = setInterval(() => void refresh(), inLobby ? LOBBY_REFRESH_MS : REFRESH_MS)
    return () => clearInterval(timer)
  }, [refresh, inLobby])

  // Allo scadere del timer si avanza da soli. Le fasi interattive arrivano con gli Step 2 e 3.
  useEffect(() => {
    if (!state?.deadline || !DURATIONS[state.phase]) return
    const expect = stepKey(state)
    const t = setTimeout(() => dispatch({ type: 'NEXT', expect }), Math.max(0, state.deadline - Date.now()))
    return () => clearTimeout(t)
  }, [state, dispatch])

  const release = useCallback(async (playerId: string, remove: boolean) => {
    await backend.hostRelease(creds, playerId, remove)
    conn.current?.send('players')
    await refresh()
  }, [creds, refresh])

  return { state, rows, online, present, unsaved, dispatch, release }
}

/** Tiene acceso lo schermo; il blocco va richiesto di nuovo a ogni ritorno in primo piano. */
export function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    const ask = async () => {
      if (document.visibilityState !== 'visible') return
      try { lock = await navigator.wakeLock?.request('screen') } catch { /* risparmio energetico attivo */ }
    }
    void ask()
    document.addEventListener('visibilitychange', ask)
    return () => { document.removeEventListener('visibilitychange', ask); void lock?.release() }
  }, [])
}

export function useCountdown(deadline: number | null, clockOffset = 0): number | null {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!deadline) return
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [deadline])
  return deadline ? Math.max(0, Math.ceil((deadline - (now + clockOffset)) / 1000)) : null
}

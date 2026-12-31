import { useCallback, useEffect, useRef, useState } from 'react'
import { initialSecret, initialState, maxSeconds, reduce, roundKey, showsTimer, stepKey, submissionKind, type Action } from '../game/machine'
import type { Game, GameState } from '../game/types'
import {
  backend, errorCode, TV_CHANNEL, type Connection, type EventName, type HostCreds, type HostSnapshot, type PlayerRow,
} from './backend'
import { receiveDrawing } from './drawing'

interface StateMessage { state: GameState; sentAt: number }

const REFRESH_MS = 20_000
const LOBBY_REFRESH_MS = 4000
const SAVE_TIMEOUT_MS = 2500
const COLLECT_MS = 3000
/** I telefoni inviano da soli all'ultimo secondo: si lascia il tempo di arrivare. */
const GRACE_MS = 800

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
        if (name === 'draw') receiveDrawing(payload)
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

/**
 * Una lettura alla volta: due risposte fuori ordine riporterebbero indietro i dati.
 * Le chiamate arrivate durante una lettura ne provocano una sola, subito dopo.
 */
function useSerial(fn: () => Promise<void>): () => Promise<void> {
  const latest = useRef(fn)
  latest.current = fn
  const running = useRef<Promise<void> | null>(null)
  const again = useRef(false)
  return useCallback(() => {
    again.current = true
    if (!running.current) {
      running.current = (async () => {
        while (again.current) {
          again.current = false
          await latest.current()
        }
        running.current = null
      })()
    }
    return running.current
  }, [])
}

/** Regia: l'unica che esegue reduce(), salva e trasmette. */
export function useHost(creds: HostCreds, onLost: (code: string) => void) {
  const [game, setGame] = useState<Game | null>(null)
  const [rows, setRows] = useState<PlayerRow[]>([])
  const [online, setOnline] = useState(false)
  const [present, setPresent] = useState<Set<string>>(new Set())
  const [unsaved, setUnsaved] = useState(false)
  const current = useRef<Game | null>(null)
  const conn = useRef<Connection | null>(null)
  const alive = useRef(true)
  const saving = useRef(false)
  const lost = useRef(onLost)
  lost.current = onLost

  const adopt = useCallback((next: Game) => {
    if (current.current && next.pub.version <= current.current.pub.version) return
    current.current = next
    setGame(next)
  }, [])
  const adoptSnapshot = useCallback((snap: HostSnapshot) => adopt({
    pub: { ...initialState(), ...snap.state },
    secret: { ...initialSecret(), ...snap.private },
  }), [adopt])

  /** Salva e trasmette l'ultimo stato. Se il DB non risponde trasmette comunque e riprova. */
  const publish = useCallback(async () => {
    if (saving.current) return
    saving.current = true
    let done = -1
    while (alive.current && current.current && current.current.pub.version !== done) {
      const g = current.current
      let failed = false
      try {
        const accepted = await withTimeout(backend.hostSave(creds, g.pub, g.secret), SAVE_TIMEOUT_MS)
        // Un'altra scheda della Regia e' piu' avanti: ci si allinea a quella.
        if (!accepted) adoptSnapshot(await backend.hostLoad(creds))
        done = g.pub.version
      } catch (e) {
        if (errorCode(e) === 'BAD_HOST') { lost.current('BAD_HOST'); break }
        failed = true
      }
      setUnsaved(failed)
      conn.current?.send('state', { state: current.current.pub, sentAt: Date.now() } satisfies StateMessage)
      if (failed) await new Promise((r) => setTimeout(r, 1500))
    }
    saving.current = false
  }, [creds, adoptSnapshot])

  const dispatch = useCallback((action: Action) => {
    if (!current.current) return
    const next = reduce(current.current, action, Date.now())
    if (next === current.current) return
    adopt(next)
    void publish()
  }, [adopt, publish])

  const refresh = useSerial(async () => {
    try {
      const snap = await backend.hostLoad(creds)
      if (!alive.current) return
      adoptSnapshot(snap)
      setRows(snap.players)
      dispatch({
        type: 'SYNC_PLAYERS',
        players: snap.players.map((p) => ({ id: p.id, name: p.name, seat: p.seat, ready: !!p.anecdote })),
      })
    } catch (e) {
      const code = errorCode(e)
      if (alive.current && (code === 'BAD_HOST' || code === 'ROOM_NOT_FOUND')) lost.current(code)
    }
  })

  /** Legge le risposte del round e le passa alla macchina a stati, che accetta o rifiuta. */
  const collect = useSerial(async () => {
    const s = current.current?.pub
    if (!s || !submissionKind(s)) return
    const key = roundKey(s)
    try {
      const items = await backend.hostSubmissions(creds, key)
      if (alive.current) dispatch({ type: 'SUBMISSIONS', key, items })
    } catch { /* si riprova al prossimo avviso o tra pochi secondi */ }
  })

  useEffect(() => {
    alive.current = true
    const c = backend.connect(creds.code, 'host', {
      onEvent(name, payload) {
        if (name === 'draw') receiveDrawing(payload)
        else if (name === 'submission') void collect()
        // 'state' arriva solo da un'altra Regia aperta: si rilegge tutto, segreti compresi.
        else if (name !== 'tv') void refresh()
      },
      onPresence: setPresent,
      onStatus(ok) { setOnline(ok); if (ok) { void refresh(); void collect() } },
    })
    conn.current = c
    void refresh()
    return () => { alive.current = false; c.close() }
  }, [creds, refresh, collect])

  const state = game?.pub ?? null
  const inLobby = state?.phase === 'LOBBY'
  useEffect(() => {
    const timer = setInterval(() => void refresh(), inLobby ? LOBBY_REFRESH_MS : REFRESH_MS)
    return () => clearInterval(timer)
  }, [refresh, inLobby])

  // Fasi a tempo: rete di sicurezza per le risposte e avanzamento alla scadenza.
  const step = state ? stepKey(state) : ''
  const deadline = state?.deadline ?? null
  useEffect(() => {
    if (!deadline) return
    let active = true
    const poll = setInterval(() => void collect(), COLLECT_MS)
    const end = setTimeout(async () => {
      await collect()
      if (active) dispatch({ type: 'NEXT', expect: step })
    }, Math.max(0, deadline + GRACE_MS - Date.now()))
    return () => { active = false; clearInterval(poll); clearTimeout(end) }
  }, [step, deadline, collect, dispatch])

  const release = useCallback(async (playerId: string, remove: boolean) => {
    await backend.hostRelease(creds, playerId, remove)
    conn.current?.send('players')
    await refresh()
  }, [creds, refresh])

  return { state, rows, online, present, unsaved, dispatch, release }
}

export interface TvInvite { code: string; from: string | null }

/**
 * Regia: porta su questa stanza i tabelloni in attesa, senza toccare la TV.
 * from: la stanza precedente di questa Regia, cosi' la sua TV la segue in quella nuova.
 */
export function pairTv(code: string, from: string | null): Promise<void> {
  return new Promise((resolve, reject) => {
    const c = backend.connect(TV_CHANNEL, `host-${code}`, {
      onEvent() {},
      onPresence() {},
      onStatus(ok) {
        if (!ok) return
        c.send('tv', { code, from } satisfies TvInvite)
        clearTimeout(limit)
        setTimeout(() => { c.close(); resolve() }, 600)
      },
    })
    const limit = setTimeout(() => { c.close(); reject(new Error('TIMEOUT')) }, 8000)
  })
}

/** Tabellone: resta in ascolto degli inviti delle Regie. */
export function useTvPairing(onInvite: (invite: TvInvite) => void) {
  const latest = useRef(onInvite)
  latest.current = onInvite
  useEffect(() => {
    const c = backend.connect(TV_CHANNEL, `tv-${Math.random().toString(36).slice(2)}`, {
      onEvent(name, payload) {
        const invite = payload as Partial<TvInvite> | null
        if (name === 'tv' && typeof invite?.code === 'string') latest.current({ code: invite.code, from: invite.from ?? null })
      },
      onPresence() {},
      onStatus() {},
    })
    return () => c.close()
  }, [])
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

/** Ridisegna di continuo e restituisce performance.now(). */
export function useFrame(): number {
  const [t, setT] = useState(() => performance.now())
  useEffect(() => {
    const timer = setInterval(() => setT(performance.now()), 40)
    return () => clearInterval(timer)
  }, [])
  return t
}

/**
 * Istante della Regia tradotto in performance.now() di questo schermo. Si calcola una volta
 * sola: cosi' durante la prova non cambia, anche se la stima dell'orologio si aggiusta.
 */
export function useLocalInstant(at: number, clockOffset: number): number {
  const [local] = useState(() => performance.now() + at - (Date.now() + clockOffset))
  return local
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

/** Secondi da mostrare in questa fase, anche con il timer in pausa. Null se non c'e' un timer visibile. */
export function useTimer(state: GameState | null, clockOffset = 0): { seconds: number | null; paused: boolean } {
  const running = useCountdown(state?.deadline ?? null, clockOffset)
  if (!state || !showsTimer(state)) return { seconds: null, paused: false }
  const paused = state.pausedLeft != null
  const seconds = paused ? Math.ceil(state.pausedLeft! / 1000) : running
  return { seconds: seconds === null ? null : Math.min(maxSeconds(state, Date.now() + clockOffset), seconds), paused }
}

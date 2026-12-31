import type { GameState, Secret, Submission } from '../game/types'
import type { Backend, Connection, Handlers, PlayerRow } from './backend'

// Imita supabase/schema.sql con localStorage + BroadcastChannel. Serve solo per le prove (?local=1).
interface Room {
  secret: string
  state: GameState
  priv: Partial<Secret>
  players: (PlayerRow & { token: string | null })[]
  submissions: (Submission & { key: string })[]
}
const slot = (code: string) => `cap26:local:${code}`

function read(code: string): Room {
  const raw = localStorage.getItem(slot(code))
  if (!raw) throw new Error('ROOM_NOT_FOUND')
  return JSON.parse(raw)
}
/** Il lock evita che due schede si sovrascrivano leggendo e scrivendo insieme. */
function change<T>(code: string, fn: (r: Room) => T): Promise<T> {
  return navigator.locks.request(slot(code), async () => {
    const room = read(code)
    const out = fn(room)
    localStorage.setItem(slot(code), JSON.stringify(room))
    return out
  }) as Promise<T>
}
const asHost = (r: Room, secret: string) => { if (r.secret !== secret) throw new Error('BAD_HOST') }
const asPlayer = (r: Room, id: string, token: string) => {
  const p = r.players.find((x) => x.id === id && x.token === token)
  if (!p) throw new Error('BAD_PLAYER')
  return p
}

function connect(code: string, me: string, handlers: Handlers): Connection {
  const bus = new BroadcastChannel(`cap26:${code}`)
  const seen = new Map<string, number>()
  let last = ''
  const beat = () => {
    seen.set(me, Date.now())
    bus.postMessage({ presence: me })
    for (const [k, t] of seen) if (Date.now() - t > 3500) seen.delete(k)
    const keys = [...seen.keys()].sort().join()
    if (keys !== last) { last = keys; handlers.onPresence(new Set(seen.keys())) }
  }
  bus.onmessage = ({ data }) => {
    if (data.presence) seen.set(data.presence, Date.now())
    else if (data.bye) seen.delete(data.bye)
    else handlers.onEvent(data.name, data.payload)
  }
  const bye = () => bus.postMessage({ bye: me })
  window.addEventListener('pagehide', bye)
  const timer = setInterval(beat, 500)
  queueMicrotask(() => { handlers.onStatus(true); beat() })
  return {
    send: (name, payload = {}) => bus.postMessage({ name, payload }),
    close() { clearInterval(timer); bye(); window.removeEventListener('pagehide', bye); bus.close() },
  }
}

export const localBackend: Backend = {
  async createRoom(state) {
    const code = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('')
    const secret = crypto.randomUUID()
    const room: Room = { secret, state, priv: {}, players: [], submissions: [] }
    localStorage.setItem(slot(code), JSON.stringify(room))
    return { code, secret }
  },
  getRoom: async (code) => read(code).state,
  joinRoom: async (code, rawName) => change(code, (r) => {
    const name = rawName.trim().slice(0, 16)
    if (!name) throw new Error('BAD_NAME')
    const token = crypto.randomUUID()
    const same = r.players.find((p) => p.name.toLowerCase() === name.toLowerCase())
    if (same) {
      if (same.token) throw new Error('NAME_TAKEN')
      same.token = token
      return { code, id: same.id, token, name: same.name }
    }
    const seat = [0, 1, 2, 3].find((s) => !r.players.some((p) => p.seat === s))
    if (seat === undefined) throw new Error('ROOM_FULL')
    const id = crypto.randomUUID()
    r.players.push({ id, name, seat, token, anecdote: null })
    return { code, id, token, name }
  }),
  saveAnecdote: async (me, a) => change(me.code, (r) => { asPlayer(r, me.id, me.token).anecdote = a }),
  submit: async (me, key, kind, payload) => change(me.code, (r) => {
    asPlayer(r, me.id, me.token)
    r.submissions = r.submissions.filter((s) => !(s.playerId === me.id && s.key === key && s.kind === kind))
    r.submissions.push({ playerId: me.id, key, kind, payload })
  }),
  async hostLoad(h) {
    const r = read(h.code)
    asHost(r, h.secret)
    const players = r.players
      .map(({ id, name, seat, anecdote }) => ({ id, name, seat, anecdote }))
      .sort((a, b) => a.seat - b.seat)
    return { state: r.state, private: r.priv, players }
  },
  async hostSubmissions(h, key) {
    const r = read(h.code)
    asHost(r, h.secret)
    return r.submissions.filter((s) => s.key === key).map(({ playerId, kind, payload }) => ({ playerId, kind, payload }))
  },
  hostSave: async (h, state, priv) => change(h.code, (r) => {
    asHost(r, h.secret)
    if (r.state.version > state.version) return false
    r.state = state
    r.priv = priv
    return true
  }),
  hostRelease: async (h, id, remove) => change(h.code, (r) => {
    asHost(r, h.secret)
    if (remove) r.players = r.players.filter((p) => p.id !== id)
    else r.players.forEach((p) => { if (p.id === id) p.token = null })
  }),
  connect,
}

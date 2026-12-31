import { createClient, type RealtimeChannel } from '@supabase/supabase-js'
import { SUPABASE_KEY, SUPABASE_URL } from '../config'
import type { Backend, Connection, EventName, Handlers } from './backend'

const db = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})

async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  // Niente AbortSignal.timeout: manca nei browser delle TV meno recenti.
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), 8000)
  try {
    const { data, error } = await db.rpc(fn, args).abortSignal(abort.signal)
    if (error) throw new Error(error.message)
    return data as T
  } finally {
    clearTimeout(timer)
  }
}

/**
 * La libreria riusa il canale con lo stesso nome finche' non e' chiuso del tutto, e iscriversi due volte
 * allo stesso canale e' un errore: prima di aprirne uno nuovo si aspetta la chiusura del vecchio.
 */
async function freeTopic(topic: string) {
  const old = db.getChannels().find((c) => c.topic === `realtime:${topic}`)
  if (!old) return
  await old.unsubscribe(1500)
  old.teardown()
}

function connect(code: string, presenceKey: string, handlers: Handlers): Connection {
  let channel: RealtimeChannel | null = null
  let closed = false
  let joined = false
  let opening = false
  let retry: ReturnType<typeof setTimeout> | undefined

  async function open() {
    clearTimeout(retry)
    if (closed || opening) return
    opening = true
    channel = null
    joined = false
    const topic = `capodanno:${code}`
    try { await freeTopic(topic) } finally { opening = false }
    if (closed) return
    const ch = db.channel(topic, {
      config: { broadcast: { self: false }, presence: { key: presenceKey } },
    })
    channel = ch

    const relay = (name: EventName) =>
      ch.on('broadcast', { event: name }, (msg) => ch === channel && handlers.onEvent(name, msg.payload))
    relay('state'); relay('players'); relay('submission'); relay('tv'); relay('draw')
    ch.on('presence', { event: 'sync' }, () => {
      if (ch === channel) handlers.onPresence(new Set(Object.keys(ch.presenceState())))
    })
    ch.subscribe((status) => {
      if (ch !== channel || closed) return
      joined = status === 'SUBSCRIBED'
      handlers.onStatus(joined)
      if (joined) void ch.track({ at: Date.now() })
      else {
        clearTimeout(retry)
        retry = setTimeout(() => void open(), 2000)
      }
    })
  }

  // Un telefono che si sblocca o ritrova la rete non deve aspettare i tentativi automatici.
  const wake = () => {
    if (document.visibilityState !== 'visible') return
    if (joined && db.realtime.isConnected()) handlers.onStatus(true)
    else void open()
  }
  document.addEventListener('visibilitychange', wake)
  window.addEventListener('online', wake)
  void open()

  return {
    send(name, payload = {}) {
      if (joined) void channel?.send({ type: 'broadcast', event: name, payload })
    },
    close() {
      closed = true
      clearTimeout(retry)
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('online', wake)
      if (channel) void db.removeChannel(channel)
    },
  }
}

export const supabaseBackend: Backend = {
  createRoom: (state) => call('cap_create_room', { p_state: state }),
  getRoom: (code) => call('cap_get_room', { p_code: code }),
  joinRoom: (code, name) => call('cap_join_room', { p_code: code, p_name: name }),
  saveAnecdote: (me, a) => call('cap_save_anecdote', { p_id: me.id, p_token: me.token, p_anecdote: a }),
  submit: (me, key, kind, payload) =>
    call('cap_submit', { p_id: me.id, p_token: me.token, p_round_key: key, p_kind: kind, p_payload: payload }),
  hostLoad: (h) => call('cap_host_load', { p_code: h.code, p_secret: h.secret }),
  hostSubmissions: (h, key) => call('cap_host_submissions', { p_code: h.code, p_secret: h.secret, p_round_key: key }),
  hostSave: (h, state, priv) =>
    call('cap_host_save', { p_code: h.code, p_secret: h.secret, p_version: state.version, p_state: state, p_private: priv }),
  hostRelease: (h, id, remove) =>
    call('cap_host_release', { p_code: h.code, p_secret: h.secret, p_player: id, p_remove: remove }),
  connect,
}

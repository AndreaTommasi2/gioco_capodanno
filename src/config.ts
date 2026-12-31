export const GAME_NAME = "Il Processo dell'Anno"

// Dati pubblici: finiscono comunque nel sito. L'accesso ai dati e' protetto
// dalle funzioni in supabase/schema.sql, non da questa chiave.
export const SUPABASE_URL = 'https://znypoficscsbdutkkyoi.supabase.co'
export const SUPABASE_KEY = 'sb_publishable_JfTBa41leQbuw4ox4vCVZg_7wkNDQkr'

const params = new URLSearchParams(location.search)

/** ?local=1: nessun server, le schede dello stesso browser si parlano tra loro. */
export const LOCAL_MODE = params.get('local') === '1'
/** ?slot=2: piu' giocatori nello stesso browser, per le prove. */
export const SLOT = params.get('slot') ?? ''
export const ROLE = params.get('role') === 'host' ? 'host' : params.get('role') === 'board' ? 'board' : 'player'
export const ROOM_PARAM = (params.get('room') ?? '').toUpperCase()

export function linkFor(role: 'board' | 'player', code: string): string {
  const q = new URLSearchParams()
  if (role === 'board') q.set('role', 'board')
  q.set('room', code)
  if (LOCAL_MODE) q.set('local', '1')
  return `${location.origin}${location.pathname}?${q}`
}

/** Indirizzo corto da scrivere con il telecomando (public/tv/index.html). */
export const tvLink = () => `${location.host}${location.pathname}tv`

import { LOCAL_MODE } from '../config'
import type { Anecdote, GameState, Secret, Submission } from '../game/types'
import { localBackend } from './local'
import { supabaseBackend } from './supabase'

export interface HostCreds { code: string; secret: string }
export interface PlayerCreds { code: string; id: string; token: string; name: string }

export interface PlayerRow { id: string; name: string; seat: number; anecdote: Anecdote | null }
export interface HostSnapshot { state: GameState; private: Partial<Secret>; players: PlayerRow[] }

/**
 * state: nuovo stato dalla Regia. players: e' cambiato un giocatore.
 * submission: un giocatore ha risposto (la Regia rilegge dal DB).
 * draw: un pezzo di disegno, dal telefono di chi disegna alla TV (drawing.ts).
 * tv: la Regia manda il PIN ai tabelloni in attesa sul canale TV_CHANNEL.
 */
export type EventName = 'state' | 'players' | 'submission' | 'tv' | 'draw'
export const TV_CHANNEL = 'TV'

export interface Handlers {
  onEvent(name: EventName, payload: unknown): void
  onPresence(keys: Set<string>): void
  /** true a ogni (ri)connessione: e' il momento di rileggere lo stato dal DB. */
  onStatus(online: boolean): void
}
export interface Connection {
  send(name: EventName, payload?: unknown): void
  close(): void
}

export interface Backend {
  createRoom(state: GameState): Promise<HostCreds>
  getRoom(code: string): Promise<GameState>
  joinRoom(code: string, name: string): Promise<PlayerCreds>
  saveAnecdote(me: PlayerCreds, anecdote: Anecdote): Promise<void>
  submit(me: PlayerCreds, roundKey: string, kind: string, payload: unknown): Promise<void>
  hostLoad(host: HostCreds): Promise<HostSnapshot>
  hostSubmissions(host: HostCreds, roundKey: string): Promise<Submission[]>
  /** false se sul DB c'e' gia' uno stato piu' recente. */
  hostSave(host: HostCreds, state: GameState, priv: Secret): Promise<boolean>
  hostRelease(host: HostCreds, playerId: string, remove: boolean): Promise<void>
  connect(code: string, presenceKey: string, handlers: Handlers): Connection
}

export const backend: Backend = LOCAL_MODE ? localBackend : supabaseBackend

const MESSAGES: Record<string, string> = {
  ROOM_NOT_FOUND: 'Nessuna stanza con questo PIN.',
  ROOM_FULL: 'La stanza ha già 4 giocatori.',
  NAME_TAKEN: 'Nome già preso. Se sei tu, chiedi alla Regia di liberare il tuo posto.',
  BAD_NAME: 'Scrivi il tuo nome.',
  BAD_PLAYER: 'La Regia ha liberato il tuo posto: rientra con il tuo nome.',
  BAD_HOST: 'Questo telefono non è più la Regia di questa stanza.',
  TOO_LONG: 'Testo troppo lungo.',
}
export const errorCode = (e: unknown) =>
  Object.keys(MESSAGES).find((k) => String((e as Error)?.message ?? e).includes(k))
export const errorText = (e: unknown) => {
  const code = errorCode(e)
  return code ? MESSAGES[code] : 'Connessione non riuscita. Riprova.'
}

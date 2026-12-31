import { describe, expect, it } from 'vitest'
import { buildRounds, initialState, reduce, roundKey, scoreOf, stepKey, type Action } from './machine'
import type { GameState, Player } from './types'

const players: Player[] = ['Ada', 'Bea', 'Ciro', 'Dino'].map((name, seat) => ({ id: name, name, seat, ready: true }))
const lobby = (): GameState => ({ ...initialState(), players })
const run = (s: GameState, ...actions: Action[]) => actions.reduce((acc, a) => reduce(acc, a, 1000, () => 0.5), s)
const next: Action = { type: 'NEXT' }
const until = (s: GameState, phase: string) => {
  for (let i = 0; i < 100 && s.phase !== phase; i++) s = run(s, next)
  return s
}

describe('buildRounds', () => {
  it('4 bluff, 4 minigiochi diversi, un aneddoto a testa, Dicembre bluff', () => {
    const r = buildRounds(players)
    expect(r).toHaveLength(12)
    expect(r.filter((x) => x.type === 'bluff')).toHaveLength(4)
    expect(new Set(r.map((x) => x.minigame).filter(Boolean)).size).toBe(4)
    expect(new Set(r.map((x) => x.playerId).filter(Boolean)).size).toBe(4)
    expect(r[11].type).toBe('bluff')
  })
  it('sostituisce gli aneddoti mancanti', () => {
    const r = buildRounds(players.map((p, i) => ({ ...p, ready: i < 2 })))
    expect(r.filter((x) => x.type === 'anecdote')).toHaveLength(2)
    expect(r.filter((x) => x.type === 'bluff')).toHaveLength(6)
  })
})

describe('reduce', () => {
  it('segue i due percorsi previsti', () => {
    const seen: string[] = []
    let s = lobby()
    for (let i = 0; i < 9; i++) { s = run(s, next); seen.push(`${s.month}:${s.phase}`) }
    expect(seen).toEqual([
      '0:ROUND_INTRO', '0:BLUFF_INPUT', '0:VOTING', '0:REVEAL', '0:SCOREBOARD',
      '1:ROUND_INTRO', '1:MINIGAME_PLAY', '1:REVEAL', '1:SCOREBOARD',
    ])
  })
  it('arriva a FINISHED passando da tutti i 12 mesi e poi si ferma', () => {
    const months = new Set<number>()
    let s = run(lobby(), next)
    while (s.phase !== 'FINISHED') { months.add(s.month); s = run(s, next) }
    expect(months.size).toBe(12)
    expect(run(s, next)).toBe(s)
  })
  it('non parte con meno di 2 giocatori', () => {
    const s = { ...initialState(), players: players.slice(0, 1) }
    expect(run(s, next)).toBe(s)
  })
  it('timer e pulsante insieme avanzano una volta sola', () => {
    const s = until(lobby(), 'BLUFF_INPUT')
    const a: Action = { type: 'NEXT', expect: stepKey(s) }
    expect(run(s, a, a).phase).toBe('VOTING')
  })
  it('imposta la scadenza solo nelle fasi a tempo', () => {
    const s = until(lobby(), 'BLUFF_INPUT')
    expect(s.deadline).toBe(46_000)
    expect(run(s, { type: 'REVEAL_NOW' })).toMatchObject({ phase: 'REVEAL', deadline: null })
  })
  it('ripeti round toglie i punti del round ma non i bonus manuali', () => {
    let s = until(lobby(), 'REVEAL')
    s = { ...s, ledger: [{ playerId: 'Ada', points: 20, kind: 'round', month: 0, reason: '' }] }
    s = run(s, { type: 'BONUS', playerId: 'Ada', points: 5 })
    expect(scoreOf(s, 'Ada')).toBe(25)
    const r = run(s, { type: 'REPEAT_ROUND' })
    expect(r.phase).toBe('ROUND_INTRO')
    expect(scoreOf(r, 'Ada')).toBe(5)
    expect(roundKey(r)).not.toBe(roundKey(s))
  })
  it('tornare a un mese ne conserva i punti finche non lo si rigioca', () => {
    let s = until(lobby(), 'SCOREBOARD')
    s = { ...s, ledger: [{ playerId: 'Ada', points: 20, kind: 'round', month: 0, reason: '' }] }
    s = run(s, next, { type: 'MOVE_MONTH', delta: -1 })
    expect([s.month, scoreOf(s, 'Ada')]).toEqual([0, 20])
    expect(scoreOf(run(s, next), 'Ada')).toBe(0)
  })
  it('il mese resta tra Gennaio e Dicembre', () => {
    const s = run(lobby(), next)
    expect(run(s, { type: 'MOVE_MONTH', delta: -1 })).toBe(s)
  })
  it('SYNC_PLAYERS senza novita non cambia versione', () => {
    const s = lobby()
    expect(run(s, { type: 'SYNC_PLAYERS', players: [...players] })).toBe(s)
  })
})

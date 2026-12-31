import { describe, expect, it } from 'vitest'
import estimates from '../content/estimates.json'
import films from '../content/films.json'
import jokes from '../content/jokes.json'
import mimes from '../content/mimes.json'
import questions from '../content/questions.json'
import quiz from '../content/quiz.json'
import who from '../content/who.json'
import { expectedPlayers, initialSecret, initialState, reduce, roundKey, scoreOf, stepKey, submissionKind } from './machine'
import type { Anecdote, Game, Player } from './types'

const NAMES = ['Ada', 'Bea', 'Ciro', 'Dino']
/** Generatore ripetibile: se una partita fallisce si puo' rigiocare identica. */
const random = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296
  return seed / 4294967296
}

/** Partita intera con risposte a caso, qualcuno che non risponde e qualche seconda prova saltata. */
function play(count: number, ready: number, seed: number) {
  const rng = random(seed)
  const pick = <T,>(xs: T[]) => xs[Math.floor(rng() * xs.length)]
  const players: Player[] = NAMES.slice(0, count).map((name, seat) => ({ id: name, name, seat, ready: seat < ready }))
  const anecdotes: Record<string, Anecdote> = Object.fromEntries(
    players.slice(0, ready).map((p) => [p.id, { question: `${p.name} ____`, truth: `segreto ${p.name}`, decoy: `storia ${p.name}` }]))
  let g: Game = { pub: { ...initialState(), players }, secret: initialSecret() }
  let now = 0
  const go = (a: Parameters<typeof reduce>[1]) => { g = reduce(g, a, (now += 100), rng) }
  go({ type: 'START', questions, estimates, decks: { who, quiz, films, jokes, mimes }, anecdotes })
  const played = new Set<string>()
  let steps = 0
  while (g.pub.phase !== 'FINISHED' && steps++ < 2000) {
    const s = g.pub
    if (s.mini) played.add(s.mini.kind)
    const kind = submissionKind(s)
    // Prima dell'esito niente soluzioni ne' autori sugli schermi.
    if (kind) expect(JSON.stringify(s)).not.toMatch(/authorId|solution|"accept"|"gifts":\[/)
    if (kind && rng() < 0.9) {
      const value = () => {
        if (s.mini?.kind === 'emoji') return pick(films.map((f) => f.titles[0]))
        if (s.options.length && s.mini?.stage !== 'steal') return pick(s.options).id
        if (kind.startsWith('who') || s.mini?.stage === 'steal') return pick(players).id
        return s.mini && s.mini.kind !== 'joke' ? String(Math.floor(rng() * 9000)) : `testo ${Math.floor(rng() * 1e6)}`
      }
      go({
        type: 'SUBMISSIONS', key: roundKey(s),
        items: expectedPlayers(s).filter(() => rng() < 0.85).map((playerId) => ({ playerId, kind, payload: { value: value(), n: ++now } })),
      })
    }
    if (rng() < 0.03) go({ type: 'SKIP_SECOND' })
    go({ type: 'NEXT', expect: stepKey(g.pub) })
  }
  return { g, played, players }
}

describe('partite intere', () => {
  it.each([[2, 2], [2, 0], [3, 2], [4, 4], [4, 1]])('%i giocatori, %i aneddoti: si arriva sempre al vincitore', (count, ready) => {
    for (let seed = 1; seed <= 30; seed++) {
      const { g, players } = play(count, ready, seed)
      expect(g.pub.phase, `seme ${seed}`).toBe('FINISHED')
      for (const p of players) expect(Number.isFinite(scoreOf(g.pub, p.id)), `seme ${seed}`).toBe(true)
      for (const e of g.pub.ledger) expect(NAMES.slice(0, count)).toContain(e.playerId)
    }
  })
  it('in 4 escono tutti e dieci i minigiochi', () => {
    const all = new Set<string>()
    for (let seed = 1; seed <= 5; seed++) play(4, 4, seed).played.forEach((k) => all.add(k))
    expect(all.size).toBe(10)
  })
})

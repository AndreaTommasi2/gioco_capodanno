import { describe, expect, it } from 'vitest'
import { decks, questions } from '../content'
import { buildRounds, initialSecret, initialState, reduce, roundKey, roundScoreOf, scoreOf, stepKey, type Action } from './machine'
import { similar } from './text'
import type { Anecdote, Game, Player, Question } from './types'

const names = ['Ada', 'Bea', 'Ciro', 'Dino']
const players: Player[] = names.map((name, seat) => ({ id: name, name, seat, ready: true }))
const MAIN = [1, 6, 8, 11]
const bank: Question[] = Array.from({ length: 12 }, (_, i) => ({
  month: i + 1, main: MAIN.includes(i), question: `Q${i} ____`, truth: `vero numero ${i}`, decoys: ['riserva alfa', 'scorta beta', 'panchina gamma'],
}))
const anecdotes: Record<string, Anecdote> = Object.fromEntries(
  names.map((n) => [n, { question: `${n} ____`, truth: `segreto di ${n}`, decoy: `finta storia ${n}` }]))
const start: Action = { type: 'START', questions: bank, estimates: [], decks, anecdotes }
const next: Action = { type: 'NEXT' }
const lobby = (): Game => ({ pub: { ...initialState(), players }, secret: initialSecret() })
const run = (g: Game, ...actions: Action[]) => actions.reduce((acc, a) => reduce(acc, a, 1000, () => 0.5), g)
/** Febbraio e' la prima domanda assurda, Marzo il primo aneddoto. */
const until = (g: Game, phase: string, month = 1) => {
  if (g.pub.phase === 'LOBBY') g = run(g, start)
  for (let i = 0; i < 400 && !(g.pub.phase === phase && g.pub.month === month); i++) g = run(g, next)
  expect(g.pub.phase).toBe(phase)
  return g
}
let n = 0
const send = (g: Game, kind: string, answers: Record<string, string>) => run(g, {
  type: 'SUBMISSIONS', key: roundKey(g.pub),
  items: Object.entries(answers).map(([playerId, value]) => ({ playerId, kind, payload: { value, n: ++n } })),
})
const optionOf = (g: Game, who: string | 'truth') =>
  Object.keys(g.secret.authors).find((id) => (who === 'truth' ? g.secret.authors[id].kind === 'truth' : g.secret.authors[id].authorId === who))!
const lies = { Ada: 'una mucca', Bea: 'un trattore', Ciro: 'tre pinguini', Dino: 'la zia' }
const drain = (g: Game) => { while (g.pub.revealLeft) g = run(g, next); return g }

describe('buildRounds', () => {
  it('4 bluff, 4 minigiochi diversi piu la Mezzanotte, un aneddoto a testa', () => {
    const r = buildRounds(players, MAIN)
    expect(r).toHaveLength(13)
    expect(r[12].minigame).toBe('midnight')
    expect(r.filter((x) => x.type === 'bluff')).toHaveLength(4)
    expect(new Set(r.map((x) => x.minigame).filter(Boolean)).size).toBe(5)
    expect(new Set(r.map((x) => x.playerId).filter(Boolean)).size).toBe(4)
    for (const m of MAIN) expect(r[m].type).toBe('bluff')
  })
  it.each([[[0, 1, 2, 3]], [[1, 4, 6, 7]], [[8, 9, 10, 11]]])('mesi scelti %j: 4+4+4 e Dicembre mai aneddoto', (months) => {
    const r = buildRounds(players, months)
    expect(['bluff', 'minigame', 'anecdote'].map((t) => r.filter((x) => x.type === t).length)).toEqual([4, 5, 4])
    expect(r[11].type).not.toBe('anecdote')
  })
  it('sostituisce gli aneddoti mancanti', () => {
    const r = buildRounds(players.map((p, i) => ({ ...p, ready: i < 2 })), MAIN)
    expect(r.filter((x) => x.type === 'bluff')).toHaveLength(6)
    // Tutti protagonisti di "Quanto mi conosci?", anche chi non ha l'aneddoto.
    expect(r.map((x) => x.second?.playerId).filter(Boolean).sort()).toEqual(names)
  })
  it('calendario concordato: seconde prove', () => {
    const r = buildRounds(players, [0, 2, 7, 11])
    expect(r.map((x) => x.second?.minigame)).toEqual(
      ['emoji', 'joke', 'mime', 'quiz', 'taboo', 'quiz', 'draw', 'gifts', 'quiz', 'impostor', 'quiz', 'emoji', undefined])
    for (const x of r) if (x.type === 'anecdote') expect(x.second!.playerId).toBe(x.playerId)
  })
})

describe('avanzamento', () => {
  it('passa dai 12 mesi e dalla Mezzanotte, poi si ferma', () => {
    const months = new Set<number>()
    let g = run(lobby(), start)
    for (let i = 0; i < 600 && g.pub.phase !== 'FINISHED'; i++) { months.add(g.pub.month); g = run(g, next) }
    expect([months.size, g.pub.phase]).toEqual([13, 'FINISHED'])
    expect(run(g, next)).toBe(g)
  })
  it('non parte con meno di 2 giocatori', () => {
    const g: Game = { pub: { ...initialState(), players: players.slice(0, 1) }, secret: initialSecret() }
    expect(run(g, start)).toBe(g)
  })
  it('timer e pulsante insieme avanzano una volta sola', () => {
    const g = until(lobby(), 'BLUFF_INPUT')
    const a: Action = { type: 'NEXT', expect: stepKey(g.pub) }
    expect(run(g, a, a).pub.phase).toBe('VOTING')
  })
  it('doppio tocco in rivelazione svela un solo gruppo', () => {
    const g = until(lobby(), 'REVEAL')
    const a: Action = { type: 'NEXT', expect: stepKey(g.pub) }
    expect(run(g, a, a).pub.revealLeft).toBe(g.pub.revealLeft - 1)
  })
  it('imposta la scadenza solo nelle fasi a tempo', () => {
    const g = until(lobby(), 'BLUFF_INPUT')
    expect(g.pub.deadline).toBe(46_000)
    expect(run(g, { type: 'REVEAL_NOW' }).pub).toMatchObject({ phase: 'REVEAL', deadline: null })
  })
  it('pausa e +15 secondi: il tempo rimasto non si perde', () => {
    const g = until(lobby(), 'BLUFF_INPUT')
    const at = (g: Game, a: Action, now: number) => reduce(g, a, now, () => 0.5)
    const paused = at(g, { type: 'PAUSE' }, 21_000)
    expect(paused.pub).toMatchObject({ deadline: null, pausedLeft: 25_000 })
    const more = at(paused, { type: 'EXTEND', ms: 15_000 }, 60_000)
    expect(at(more, { type: 'PAUSE' }, 100_000).pub).toMatchObject({ deadline: 140_000, pausedLeft: null })
    expect(at(g, { type: 'EXTEND', ms: 15_000 }, 2000).pub.deadline).toBe(61_000)
    // In pausa si puo' ancora rispondere, e la fase dopo riparte con il suo timer.
    expect(send(paused, 'bluff', lies).pub).toMatchObject({ phase: 'VOTING', pausedLeft: null, deadline: 31_000 })
    const intro = run(lobby(), start)
    expect(run(intro, { type: 'PAUSE' })).toBe(intro)
  })
  it('il mese resta tra Gennaio e Dicembre', () => {
    const g = run(lobby(), start)
    expect(run(g, { type: 'MOVE', delta: -1 })).toBe(g)
  })
  it('SYNC_PLAYERS senza novita non cambia versione', () => {
    const g = lobby()
    expect(run(g, { type: 'SYNC_PLAYERS', players: [...players] })).toBe(g)
  })
})

describe('bluff', () => {
  it('rifiuta la verita e i doppioni, poi accetta la correzione', () => {
    let g = until(lobby(), 'BLUFF_INPUT')
    const truth = g.secret.prompts[1]!.truth
    g = send(g, 'bluff', { Ada: 'una mucca', Bea: ' UNA  mucca! ', Ciro: truth.toUpperCase() })
    expect(g.pub.done).toEqual(['Ada'])
    expect(g.pub.rejected).toMatchObject({ Bea: { reason: 'duplicate' }, Ciro: { reason: 'truth' } })
    expect(JSON.stringify(g.pub)).not.toContain(truth)
    g = send(g, 'bluff', { Bea: 'un trattore' })
    expect(g.pub.done).toEqual(['Ada', 'Bea'])
    expect(g.pub.rejected.Bea).toBeUndefined()
  })
  it('rileggere le stesse risposte non cambia nulla', () => {
    const g = until(lobby(), 'BLUFF_INPUT')
    const a: Action = { type: 'SUBMISSIONS', key: roundKey(g.pub), items: [
      { playerId: 'Ada', kind: 'bluff', payload: { value: 'una mucca', n: 1 } },
      { playerId: 'Bea', kind: 'bluff', payload: { value: 'una mucca', n: 2 } }] }
    const once = run(g, a)
    expect(run(once, a)).toBe(once)
  })
  it('ignora risposte di un altro round o malformate', () => {
    const g = until(lobby(), 'BLUFF_INPUT')
    expect(run(g, { type: 'SUBMISSIONS', key: '0-99', items: [{ playerId: 'Ada', kind: 'bluff', payload: { value: 'x', n: 1 } }] })).toBe(g)
    expect(run(g, { type: 'SUBMISSIONS', key: roundKey(g.pub), items: [{ playerId: 'Ada', kind: 'bluff', payload: null }] })).toBe(g)
  })
  it('tutti hanno scritto: 5 opzioni anonime e nessuno spoiler nello stato pubblico', () => {
    const g = send(until(lobby(), 'BLUFF_INPUT'), 'bluff', lies)
    expect(g.pub.phase).toBe('VOTING')
    expect(g.pub.options).toHaveLength(5)
    expect(g.pub.revealed).toEqual([])
    expect(JSON.stringify(g.pub)).not.toMatch(/authorId|"truth"|"lie"/)
  })
  it('chi non risponde e coperto dalle riserve', () => {
    const g = run(send(until(lobby(), 'BLUFF_INPUT'), 'bluff', { Ada: 'una mucca' }), next)
    expect(g.pub.options).toHaveLength(5)
    expect(Object.values(g.secret.authors).filter((a) => a.kind === 'decoy')).toHaveLength(3)
  })
  it('non si vota la propria bugia', () => {
    let g = send(until(lobby(), 'BLUFF_INPUT'), 'bluff', lies)
    g = send(g, 'vote', { Ada: optionOf(g, 'Ada') })
    expect(g.pub.rejected.Ada.reason).toBe('own')
  })
  it('punti: verita 20, 10 per ingannato, verita svelata per ultima', () => {
    let g = send(until(lobby(), 'BLUFF_INPUT'), 'bluff', lies)
    g = send(g, 'vote', { Ada: optionOf(g, 'truth'), Bea: optionOf(g, 'Ada'), Ciro: optionOf(g, 'Ada'), Dino: optionOf(g, 'Bea') })
    expect(g.pub.phase).toBe('REVEAL')
    g = run(g, next)
    expect(g.pub.ledger).toEqual([])
    g = drain(g)
    expect(g.pub.revealed[g.pub.revealed.length - 1]).toMatchObject({ kind: 'truth', voters: ['Ada'] })
    expect(names.map((x) => scoreOf(g.pub, x))).toEqual([40, 10, 0, 0])
  })
  it('cappotto: 3 voti + 10', () => {
    let g = send(until(lobby(), 'BLUFF_INPUT'), 'bluff', lies)
    const a = optionOf(g, 'Ada')
    g = send(g, 'vote', { Bea: a, Ciro: a, Dino: a })
    expect(scoreOf(run(g, { type: 'REVEAL_NOW' }, { type: 'REVEAL_NOW' }).pub, 'Ada')).toBe(40)
  })
  it('Dicembre vale doppio', () => {
    let g = send(until(lobby(), 'BLUFF_INPUT', 11), 'bluff', lies)
    const t = optionOf(g, 'truth')
    g = drain(send(g, 'vote', { Ada: t, Bea: t, Ciro: t, Dino: t }))
    expect(roundScoreOf(g.pub, 'Ada')).toBe(40)
  })
  it('aneddoto: il protagonista non vota e il cappotto altrui richiede 2 voti', () => {
    let g = until(lobby(), 'BLUFF_INPUT', 2)
    const star = g.pub.rounds[2].playerId!
    g = send(g, 'bluff', lies)
    const [x, y, z] = names.filter((p) => p !== star)
    g = send(g, 'vote', { [star]: optionOf(g, 'truth') })
    expect(g.pub.done).toEqual([])
    g = drain(send(g, 'vote', { [x]: optionOf(g, 'truth'), [y]: optionOf(g, x), [z]: optionOf(g, x) }))
    expect(roundScoreOf(g.pub, x)).toBe(50)
    expect(roundScoreOf(g.pub, star)).toBe(0)
  })
})

describe('emergenze', () => {
  const played = () => {
    let g = send(until(lobby(), 'BLUFF_INPUT'), 'bluff', lies)
    const t = optionOf(g, 'truth')
    return drain(send(g, 'vote', { Ada: t, Bea: t, Ciro: t, Dino: t }))
  }
  it('ripeti round toglie i punti del round, non i bonus, e cambia domanda se era svelata', () => {
    let g = run(played(), { type: 'BONUS', playerId: 'Ada', points: 5 })
    expect(scoreOf(g.pub, 'Ada')).toBe(25)
    const before = g.pub
    g = run(g, { type: 'REPEAT_ROUND' })
    expect(scoreOf(g.pub, 'Ada')).toBe(5)
    expect(roundKey(g.pub)).not.toBe(roundKey(before))
    expect(run(g, next).pub.prompt).not.toBe(before.prompt)
  })
  it('ripeti round prima della rivelazione tiene la stessa domanda', () => {
    const g = until(lobby(), 'BLUFF_INPUT')
    expect(run(g, { type: 'REPEAT_ROUND' }, next).pub.prompt).toBe(g.pub.prompt)
  })
  it('tornare a un mese ne conserva i punti finche non lo si rigioca', () => {
    const g = run(played(), next, { type: 'SKIP_SECOND' }, next, { type: 'MOVE', delta: -1 }, { type: 'MOVE', delta: -1 })
    expect([g.pub.month, g.pub.part, scoreOf(g.pub, 'Ada')]).toEqual([1, 0, 20])
    expect(scoreOf(run(g, next).pub, 'Ada')).toBe(0)
  })
})

describe('domande nel mese del fatto', () => {
  it('ogni domanda assurda esce nel suo mese', () => {
    const g = run(lobby(), start)
    g.pub.rounds.forEach((r, i) => { if (r.type === 'bluff') expect(g.secret.prompts[i]!.month).toBe(i + 1) })
  })
  it('se manca quella del mese ne usa una che non serve altrove', () => {
    const g = run(lobby(), { ...start, questions: bank.filter((q) => q.month !== 2) } as Action)
    expect([2, 7, 9, 12]).not.toContain(g.secret.prompts[1]!.month)
    expect(g.secret.prompts[6]!.month).toBe(7)
  })
})

describe('questions.json', () => {
  it('4 domande in gioco, in 4 mesi diversi', () => {
    const main = questions.filter((q) => q.main).map((q) => q.month)
    expect([main.length, new Set(main).size]).toEqual([4, 4])
  })
  it('basta anche senza aneddoti, con spazi vuoti e riserve valide', () => {
    expect(questions.length).toBeGreaterThanOrEqual(8)
    for (const q of questions) {
      expect(q.question).toContain('____')
      expect(q.decoys.length).toBeGreaterThanOrEqual(4)
      expect(q.truth.length).toBeLessThanOrEqual(70)
      for (const d of q.decoys) expect(similar(d, q.truth), d).toBe(false)
    }
  })
})

import { describe, expect, it } from 'vitest'
import { decks, questions } from '../content'
import { buildRounds, initialSecret, initialState, reduce, roundKey, roundScoreOf, scoreOf, stepKey, type Action } from './machine'
import { similar } from './text'
import type { Anecdote, Game, Player, Question } from './types'

const names = ['Ada', 'Bea', 'Ciro', 'Dino']
const players: Player[] = names.map((name, seat) => ({ id: name, name, seat, ready: true }))
const MAIN = [1, 6, 8, 11]
const bank: Question[] = Array.from({ length: 12 }, (_, i) => ({
  month: i + 1, main: MAIN.includes(i), question: `Q${i} ____`, truth: `vero numero ${i}`, decoys: ['riserva alfa', 'scorta beta', 'panchina gamma', 'balla delta'],
}))
const anecdotes: Record<string, Anecdote> = Object.fromEntries(
  names.map((n) => [n, { question: `${n} ____`, truth: `segreto di ${n}`, decoy: `finta storia ${n}` }]))
const start: Action = { type: 'START', questions: bank, decks, anecdotes }
const next: Action = { type: 'NEXT' }
const lobby = (): Game => ({ pub: { ...initialState(), players }, secret: initialSecret() })
const run = (g: Game, ...actions: Action[]) => actions.reduce((acc, a) => reduce(acc, a, 1000, () => 0.5), g)
/** Febbraio (1) e' la prima domanda assurda, Marzo (2) il primo aneddoto. */
const until = (g: Game, phase: string, month = 2) => {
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
  it('i premi si svelano uno a tocco, e un doppio tocco ne svela uno solo', () => {
    let g = until(lobby(), 'AWARDS', 12)
    expect(g.pub.awardsLeft).toBe(4)
    for (let left = 3; left >= 0; left--) {
      const a: Action = { type: 'NEXT', expect: stepKey(g.pub) }
      g = run(g, a, a)
      expect(g.pub).toMatchObject({ phase: 'AWARDS', awardsLeft: left })
    }
    expect(run(g, next).pub.phase).toBe('FINISHED')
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

describe('domande assurde', () => {
  it('si vota subito tra la verita e quattro balle, senza spoiler nello stato pubblico', () => {
    const g = until(lobby(), 'VOTING', 1)
    expect(g.pub.prompt).toBe('Q1 ____')
    expect(g.pub.options.map((o) => o.text).sort()).toEqual(['Balla delta', 'Panchina gamma', 'Riserva alfa', 'Scorta beta', 'Vero numero 1'])
    expect(g.pub.revealed).toEqual([])
    expect(JSON.stringify(g.pub)).not.toMatch(/authorId|"truth"|"decoy"/)
    expect(run(send(g, 'bluff', lies), next).pub.phase).toBe('REVEAL')
  })
  it('in due giocatori le risposte sono sempre cinque', () => {
    const two: Game = { pub: { ...initialState(), players: players.slice(0, 2) }, secret: initialSecret() }
    expect(until(two, 'VOTING', 1).pub.options).toHaveLength(5)
  })
  it('votano tutti: si svela tutto insieme e si aspetta la Regia', () => {
    let g = until(lobby(), 'VOTING', 1)
    const t = optionOf(g, 'truth')
    const wrong = g.pub.options.find((o) => o.id !== t)!.id
    g = send(g, 'vote', { Ada: t, Bea: wrong, Ciro: t, Dino: wrong })
    expect(g.pub).toMatchObject({ phase: 'REVEAL', deadline: null })
    expect(g.pub.revealed).toHaveLength(5)
    expect(g.pub.revealed.find((r) => r.id === t)).toMatchObject({ kind: 'truth', voters: ['Ada', 'Ciro'] })
    expect(names.map((x) => scoreOf(g.pub, x))).toEqual([20, 0, 20, 0])
    expect(run(g, next).pub).toMatchObject({ phase: 'ROUND_INTRO', part: 1 })
  })
  it('Dicembre vale doppio', () => {
    let g = until(lobby(), 'VOTING', 11)
    const t = optionOf(g, 'truth')
    g = send(g, 'vote', { Ada: t, Bea: t, Ciro: t, Dino: t })
    expect(roundScoreOf(g.pub, 'Ada')).toBe(40)
  })
})

/** Marzo e' il primo aneddoto. */
describe('aneddoti', () => {
  const writing = () => until(lobby(), 'BLUFF_INPUT', 2)
  const written = () => send(writing(), 'bluff', lies)
  const starOf = (g: Game) => g.pub.rounds[2].playerId!
  it('rifiuta la verita e i doppioni, poi accetta la correzione', () => {
    let g = writing()
    const truth = g.secret.prompts[2]!.truth
    g = send(g, 'bluff', { Ada: 'una mucca', Bea: ' UNA  mucca! ', Ciro: truth.toUpperCase() })
    expect(g.pub.done).toEqual(['Ada'])
    expect(g.pub.rejected).toMatchObject({ Bea: { reason: 'duplicate' }, Ciro: { reason: 'truth' } })
    expect(JSON.stringify(g.pub)).not.toContain(truth)
    g = send(g, 'bluff', { Bea: 'un trattore' })
    expect(g.pub.done).toEqual(['Ada', 'Bea'])
    expect(g.pub.rejected.Bea).toBeUndefined()
  })
  it('rileggere le stesse risposte non cambia nulla', () => {
    const g = writing()
    const a: Action = { type: 'SUBMISSIONS', key: roundKey(g.pub), items: [
      { playerId: 'Ada', kind: 'bluff', payload: { value: 'una mucca', n: 1 } },
      { playerId: 'Bea', kind: 'bluff', payload: { value: 'una mucca', n: 2 } }] }
    const once = run(g, a)
    expect(run(once, a)).toBe(once)
  })
  it('ignora risposte di un altro round o malformate', () => {
    const g = writing()
    expect(run(g, { type: 'SUBMISSIONS', key: '0-99', items: [{ playerId: 'Ada', kind: 'bluff', payload: { value: 'x', n: 1 } }] })).toBe(g)
    expect(run(g, { type: 'SUBMISSIONS', key: roundKey(g.pub), items: [{ playerId: 'Ada', kind: 'bluff', payload: null }] })).toBe(g)
  })
  it('tutti hanno scritto: 5 opzioni anonime e nessuno spoiler nello stato pubblico', () => {
    const g = written()
    expect(g.pub.phase).toBe('VOTING')
    expect(g.pub.options).toHaveLength(5)
    expect(g.pub.revealed).toEqual([])
    expect(JSON.stringify(g.pub)).not.toMatch(/authorId|"truth"|"lie"/)
  })
  it('se scrive uno solo entra la bugia di riserva', () => {
    const g = run(send(writing(), 'bluff', { Ada: 'una mucca' }), next)
    expect(Object.values(g.secret.authors).map((a) => a.kind).sort()).toEqual(['decoy', 'lie', 'truth'])
  })
  it('non si vota la propria bugia, e il protagonista non vota', () => {
    let g = written()
    const star = starOf(g)
    const [x] = names.filter((p) => p !== star)
    g = send(g, 'vote', { [x]: optionOf(g, x), [star]: optionOf(g, 'truth') })
    expect(g.pub.rejected[x].reason).toBe('own')
    expect(g.pub.done).toEqual([])
  })
  it('punti: verita 20, 10 per ingannato, 10 in piu se ci cascano tutti', () => {
    const star = starOf(written())
    const [x, y, z] = names.filter((p) => p !== star)
    let g = written()
    g = send(g, 'vote', { [x]: optionOf(g, 'truth'), [y]: optionOf(g, x), [z]: optionOf(g, star) })
    expect(g.pub.phase).toBe('REVEAL')
    expect([x, y, z, star].map((p) => roundScoreOf(g.pub, p))).toEqual([30, 0, 0, 10])
    // Cappotto: per chi vota bastano gli altri due, per il protagonista servono tutti e tre.
    g = written()
    g = send(g, 'vote', { [x]: optionOf(g, 'truth'), [y]: optionOf(g, x), [z]: optionOf(g, x) })
    expect(roundScoreOf(g.pub, x)).toBe(50)
    g = written()
    g = send(g, 'vote', { [x]: optionOf(g, star), [y]: optionOf(g, star), [z]: optionOf(g, star) })
    expect(roundScoreOf(g.pub, star)).toBe(40)
  })
  it('"Rivela subito" mentre si scrive mostra comunque la verita', () => {
    const g = run(send(writing(), 'bluff', { Ada: 'una mucca' }), { type: 'REVEAL_NOW' })
    expect(g.pub.revealed.map((r) => r.kind).sort()).toEqual(['decoy', 'lie', 'truth'])
  })
})

describe('emergenze', () => {
  const played = () => {
    const g = until(lobby(), 'VOTING', 1)
    const t = optionOf(g, 'truth')
    return send(g, 'vote', { Ada: t, Bea: t, Ciro: t, Dino: t })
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
    const g = until(lobby(), 'VOTING', 1)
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
      expect(q.decoys).toHaveLength(4)
      for (const d of q.decoys) for (const e of q.decoys) expect(similar(d, e), `${d} / ${e}`).toBe(d === e)
      expect(q.truth.length).toBeLessThanOrEqual(70)
      for (const d of q.decoys) expect(similar(d, q.truth), d).toBe(false)
    }
  })
})

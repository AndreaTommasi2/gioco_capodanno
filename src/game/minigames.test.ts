import { describe, expect, it } from 'vitest'
import estimates from '../content/estimates.json'
import who from '../content/who.json'
import { initialSecret, initialState, reduce, roundKey, roundScoreOf, stepKey, type Action } from './machine'
import { buildBets, formatNumber, parseAnswer, setupMini } from './minigames'
import type { Game, MinigameKind, Player } from './types'

const names = ['Ada', 'Bea', 'Ciro', 'Dino']
const players: Player[] = names.map((name, seat) => ({ id: name, name, seat, ready: false }))
const run = (g: Game, ...a: Action[]) => a.reduce((acc, x) => reduce(acc, x, 1000, () => 0.5), g)
function game(kind: MinigameKind, month = 6): Game {
  const pub = { ...initialState(), players, phase: 'ROUND_INTRO' as const, month }
  pub.rounds = Array.from({ length: 13 }, () => ({ type: 'minigame' as const, minigame: kind }))
  return run({ pub, secret: { ...initialSecret(), estimates, who } }, { type: 'NEXT' })
}
let n = 0
const send = (g: Game, kind: string, answers: Record<string, string>) => run(g, {
  type: 'SUBMISSIONS', key: roundKey(g.pub),
  items: Object.entries(answers).map(([playerId, value]) => ({ playerId, kind, payload: { value, n: ++n } })),
})
const points = (g: Game) => names.map((x) => roundScoreOf(g.pub, x))

describe('minigiochi', () => {
  it('orologio: conta lo scarto assoluto, pari merito pari punti', () => {
    const g = game('clock')
    const t = g.pub.mini!.target!
    const r = send(g, 'mini', { Ada: String(t + 300), Bea: String(t - 100), Ciro: String(t + 100), Dino: String(t + 2000) })
    expect(r.pub.phase).toBe('REVEAL')
    expect(points(r)).toEqual([10, 30, 30, 0])
  })
  it('riflessi: falsa partenza e tocchi impossibili non prendono punti', () => {
    const g = send(game('reflex'), 'mini', { Ada: 'false', Bea: '40', Ciro: '310', Dino: '250' })
    expect(points(g)).toEqual([0, 0, 20, 30])
    expect(g.pub.mini!.results.filter((r) => r.text.includes('Falsa partenza'))).toHaveLength(2)
  })
  it('mezzanotte: bottino, premio all ultimo brindisi, chi aspetta troppo perde tutto', () => {
    const g = game('midnight', 12)
    const pop = g.pub.mini!.popMs!
    const r = send(g, 'mini', { Ada: '2000', Bea: '4100', Ciro: String(pop), Dino: String(pop + 500) })
    expect(points(r)).toEqual([10, 40, 0, 0])
    expect(run(r, { type: 'NEXT' }).pub.phase).toBe('FINISHED')
  })
  it('mezzanotte: se nessuno brinda, niente punti', () => {
    expect(points(run(game('midnight', 12), { type: 'NEXT' }))).toEqual([0, 0, 0, 0])
  })
  it('chi di noi: 7 domande, punti alla maggioranza, doppi se unanimi', () => {
    let g = game('who')
    const first = g.pub.mini!.question
    const round = (answers: Record<string, string>) => { g = send(g, `who${g.pub.mini!.index}`, answers); return g.pub.mini! }
    expect(round({ Ada: 'Bea', Bea: 'Bea', Ciro: 'Bea', Dino: 'Ada' })).toMatchObject({ stage: 'show', counts: [{ playerId: 'Bea', votes: 3 }, { playerId: 'Ada', votes: 1 }, {}, {}] })
    expect(g.pub.deadline).toBeNull()
    g = run(g, { type: 'NEXT' })
    expect(g.pub.mini).toMatchObject({ stage: 'play', index: 1 })
    expect(g.pub.mini!.question).not.toBe(first)
    round({ Ada: 'Ciro', Bea: 'Ciro', Ciro: 'Ciro', Dino: 'Ciro' }); g = run(g, { type: 'NEXT' })
    round({ Ada: 'Ada', Bea: 'Bea', Ciro: 'Ciro', Dino: 'Dino' }); g = run(g, { type: 'NEXT' })
    round({ Ada: 'Ada', Bea: 'Ada', Ciro: 'Dino', Dino: 'Dino' }); g = run(g, { type: 'NEXT' })
    for (let i = 4; i < 7; i++) {
      expect(g.pub.mini!.index).toBe(i)
      g = run(g, { type: 'NEXT' }, { type: 'NEXT' })
    }
    expect(g.pub.phase).toBe('REVEAL')
    expect(points(g)).toEqual([20, 20, 20, 15])
    expect(g.pub.mini!.results[0].text).toBe('in sintonia 3 su 7')
  })
  it('chi di noi: i voti singoli non finiscono nello stato pubblico, ripetendo cambiano le domande', () => {
    const g = game('who')
    const voted = send(g, 'who0', { Ada: 'Dino' })
    expect(voted.pub.done).toEqual(['Ada'])
    expect(voted.pub.mini).toEqual(g.pub.mini)
    expect(send(g, 'who0', { Ada: 'Zorro' })).toBe(g)
    const again = run(g, { type: 'REPEAT_ROUND' }, { type: 'NEXT' })
    expect(g.secret.mini.questions).not.toContain(again.pub.mini!.question)
  })
  it('asta: stime anonime e raggruppate, scommessa, numero esatto solo alla fine', () => {
    let g = send(game('estimate'), 'mini', { Ada: '20000', Bea: '500', Ciro: '500', Dino: '90000' })
    expect(g.pub.mini).toMatchObject({ stage: 'bet' })
    expect(g.pub.options.map((o) => o.text)).toEqual(['500', '20.000', '90.000'])
    expect(JSON.stringify(g.pub)).not.toContain('22141')
    g = send(g, 'bet', { Ada: 'B', Bea: 'B', Ciro: 'C', Dino: 'B' })
    expect(g.pub.rejected.Ada.reason).toBe('own')
    g = send(g, 'bet', { Ada: 'A' })
    expect(g.pub).toMatchObject({ phase: 'REVEAL', mini: { answer: 22141 } })
    expect(points(g)).toEqual([20, 10, 0, 10])
  })
  it('asta: con una sola stima non si scommette', () => {
    const g = run(send(game('estimate'), 'mini', { Ada: '7' }), { type: 'NEXT' })
    expect(g.pub.phase).toBe('REVEAL')
    expect(points(g)).toEqual([20, 0, 0, 0])
  })
  it('asta: ripetendo cambia domanda', () => {
    const g = game('estimate')
    expect(run(g, { type: 'REPEAT_ROUND' }, { type: 'NEXT' }).pub.mini!.question).not.toBe(g.pub.mini!.question)
  })
  it('doppio NEXT con lo stesso expect non salta le scommesse', () => {
    const g = send(game('estimate'), 'mini', { Ada: '1', Bea: '2' })
    const a: Action = { type: 'NEXT', expect: stepKey(g.pub) }
    expect(run(g, a, a).pub.mini!.stage).toBe('bet')
  })
  it.each(['clock', 'reflex', 'who', 'estimate'] as const)('%s: nessuna risposta, Rivela subito, Dicembre doppio', (kind) => {
    expect(points(run(game(kind), { type: 'REVEAL_NOW' }))).toEqual([0, 0, 0, 0])
    if (kind === 'clock') {
      const g = game(kind, 11)
      expect(points(run(send(g, 'mini', { Ada: '6000' }), { type: 'REVEAL_NOW' }))[0]).toBe(60)
    }
  })
  it('scarta risposte malformate', () => {
    expect(parseAnswer(setupMini('estimate', 0, Math.random).mini, '12a', players)).toBeNull()
    expect(parseAnswer(setupMini('clock', 0, Math.random).mini, '-5', players)).toBeNull()
  })
  it('formati', () => {
    expect([formatNumber(500), formatNumber(5956), formatNumber(1234567)]).toEqual(['500', '5.956', '1.234.567'])
    expect(buildBets({ a: '3', b: '1' }).options.map((o) => o.text)).toEqual(['1', '3'])
  })
})

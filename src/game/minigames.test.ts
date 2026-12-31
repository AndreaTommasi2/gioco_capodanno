import { describe, expect, it } from 'vitest'
import { decks, estimates } from '../content'
import { expectedPlayers, initialSecret, initialState, scoreOf, submissionKind, reduce, roundKey, roundScoreOf, stepKey, type Action } from './machine'
import { honours } from './honours'
import { buildBets, formatNumber, parseAnswer, setupMini } from './minigames'
import { similar } from './text'
import { isTurnKind } from './turns'
import type { Game, MinigameKind, Player } from './types'

const names = ['Ada', 'Bea', 'Ciro', 'Dino']
const players: Player[] = names.map((name, seat) => ({ id: name, name, seat, ready: false }))
const run = (g: Game, ...a: Action[]) => a.reduce((acc, x) => reduce(acc, x, 1000, () => 0.5), g)
function game(kind: MinigameKind, month = 6): Game {
  const pub = { ...initialState(), players, phase: 'ROUND_INTRO' as const, month }
  pub.rounds = Array.from({ length: 13 }, () => ({ type: 'minigame' as const, minigame: kind, playerId: kind === 'quiz' ? 'Ada' : undefined }))
  return run({ pub, secret: { ...initialSecret(), estimates, decks } }, { type: 'NEXT' })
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
    const awards = run(r, { type: 'NEXT' })
    expect(awards.pub.phase).toBe('AWARDS')
    const end = run(awards, { type: 'NEXT' }).pub
    expect([end.phase, end.newYearAt]).toEqual(['FINISHED', new Date(1971, 0, 1).getTime()])
  })
  it('mezzanotte: se nessuno brinda, niente punti', () => {
    expect(points(run(game('midnight', 12), { type: 'NEXT' }))).toEqual([0, 0, 0, 0])
  })
  it('chi di noi: 7 domande, punti alla maggioranza, doppi se unanimi', () => {
    let g = game('who')
    const first = g.pub.mini!.question
    const round = (answers: Record<string, string>) => { g = send(g, `who-play${g.pub.mini!.index}`, answers); return g.pub.mini! }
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
    const voted = send(g, 'who-play0', { Ada: 'Dino' })
    expect(voted.pub.done).toEqual(['Ada'])
    expect(voted.pub.mini).toEqual(g.pub.mini)
    expect(send(g, 'who-play0', { Ada: 'Zorro' })).toBe(g)
    const again = run(g, { type: 'REPEAT_ROUND' }, { type: 'NEXT' })
    expect(g.secret.mini.turns!.map((t) => t.question)).not.toContain(again.pub.mini!.question)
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
    expect(parseAnswer(setupMini('estimate', 0, Math.random).mini, '12a')).toBeNull()
    expect(parseAnswer(setupMini('clock', 0, Math.random).mini, '-5')).toBeNull()
  })
  it('formati', () => {
    expect([formatNumber(500), formatNumber(5956), formatNumber(1234567)]).toEqual(['500', '5.956', '1.234.567'])
    expect(buildBets({ a: '3', b: '1' }).options.map((o) => o.text)).toEqual(['1', '3'])
  })
})

describe('giochi a giri', () => {
  const next: Action = { type: 'NEXT' }
  /** Risponde al passo corrente, qualunque sia il suo tipo. */
  const reply = (g: Game, answers: Record<string, string>) => send(g, submissionKind(g.pub)!, answers)

  it('quanto mi conosci: chi indovina e il protagonista se la maggioranza lo conosce', () => {
    let g = game('quiz')
    expect(g.pub.mini).toMatchObject({ playerId: 'Ada', index: 0, total: 3 })
    g = reply(g, { Ada: 'A' })
    expect(JSON.stringify(g.pub.mini)).not.toContain('solution')
    g = reply(g, { Bea: 'A', Ciro: 'A', Dino: 'B' })
    expect(g.pub.mini).toMatchObject({ stage: 'show', solution: g.pub.options[0].text })
    g = run(g, next)
    g = reply(g, { Ada: 'B', Bea: 'B', Ciro: 'A', Dino: 'A' })
    // Terza domanda: il protagonista non risponde.
    g = reply(run(g, next), { Bea: 'A', Ciro: 'A', Dino: 'A' })
    g = run(g, next, next)
    expect(g.pub.phase).toBe('REVEAL')
    expect(points(g)).toEqual([10, 20, 10, 0])
  })

  it('film in emoji: si riprova dopo un errore, refusi accettati, conta l ordine di arrivo', () => {
    let g = game('emoji', 0)
    expect(g.pub.mini).toMatchObject({ question: '🦁👑', total: 6 })
    expect(JSON.stringify(g.pub)).not.toMatch(/leone/i)
    g = reply(g, { Ada: 'Madagascar', Bea: 'il re leonne' })
    expect(g.pub.done).toEqual(['Bea'])
    expect(g.pub.rejected.Ada.reason).toBe('wrong')
    g = reply(g, { Ada: 'RE LEONE' })
    g = run(g, next)
    expect(g.pub.mini).toMatchObject({ stage: 'show', solution: 'Il Re Leone' })
    expect(points(run(g, { type: 'REVEAL_NOW' }))).toEqual([6, 8, 0, 0])
  })
  it('film: a Dicembre escono quelli di Natale e valgono doppio', () => {
    let g = game('emoji', 11)
    expect(g.pub.mini!.total).toBe(6)
    g = run(reply(g, { Ada: 'et' }), next, { type: 'REVEAL_NOW' })
    expect(points(g)).toEqual([16, 0, 0, 0])
  })
  const films = decks.films
  it('film: ogni titolo si riconosce, anche senza articoli o maiuscole', () => {
    expect(films.map((f) => f.pack).filter((p) => p === 'natale')).toHaveLength(6)
    for (const f of films) for (const other of films) {
      expect(other.titles.some((t) => similar(t, f.titles[0].toLowerCase())), `${f.titles[0]} / ${other.titles[0]}`).toBe(f === other)
    }
    const ok = (i: number, text: string) => films[i].titles.some((t) => similar(t, text))
    expect([ok(1, 'titanik'), ok(4, 'ratatuille'), ok(5, 'alla ricerca di nemo'), ok(7, 'mamma ho perso laereo'), ok(9, 'poltrona per due'), ok(8, 'grinch')])
      .toEqual([true, true, true, true, true, true])
    expect([ok(0, 'leone'), ok(3, 'us'), ok(11, 'natale'), ok(11, 'natale a new york')]).toEqual([false, false, false, false])
  })

  it('mimo: ognuno mima una volta, la frase resta segreta e non si ripete', () => {
    let g = game('mime')
    expect(g.pub.options).toHaveLength(8)
    const actors: string[] = []
    for (let i = 0; i < 4; i++) {
      const actor = g.pub.mini!.playerId!
      actors.push(actor)
      const truth = 'ABCD'[i]
      expect(g.pub.deadline! - g.pub.mini!.startAt).toBe(45_000)
      g = reply(g, { [actor]: truth })
      expect(JSON.stringify(g.pub)).not.toContain('solution')
      const others = names.filter((x) => x !== actor)
      // Una frase gia' uscita non si puo' scegliere.
      if (i) expect(reply(g, { [others[0]]: 'A' })).toBe(g)
      g = reply(g, { [others[0]]: truth, [others[1]]: truth, [others[2]]: 'H' })
      expect(g.pub.mini!.solution).toBe(g.pub.options[i].text)
      expect(g.pub.mini!.turn!.find((r) => r.playerId === actor)!.points).toBe(10)
      g = run(g, next)
    }
    expect([...actors].sort()).toEqual(names)
    expect(g.pub.phase).toBe('REVEAL')
    expect(points(g).reduce((a, b) => a + b)).toBe(4 * 30)
  })

  it('regalo o carbone: contenuto segreto, divisione, furto e punti negativi', () => {
    let g = game('gifts')
    expect(JSON.stringify(g.pub)).not.toMatch(/coal|steal/)
    const at = (gift: string) => 'ABCD'[g.secret.mini.turns![g.pub.mini!.index!].gifts!.indexOf(gift as 'big')]
    g = reply(g, { Ada: at('big'), Bea: at('big'), Ciro: at('coal'), Dino: at('steal') })
    expect(g.pub.mini!.stage).toBe('steal')
    expect(reply(g, { Dino: 'Dino' })).toBe(g)
    expect(reply(g, { Ada: 'Bea' })).toBe(g)
    g = reply(g, { Dino: 'Ada' })
    expect(g.pub.mini!.turn!.map((r) => r.points)).toEqual([10, 10, 0, -10])
    g = run(g, next)
    // Nessuno pesca il furto: si va dritti all'esito.
    g = reply(g, { Ada: at('small'), Bea: at('small'), Ciro: at('small'), Dino: at('coal') })
    expect(g.pub.mini!.turn!.map((r) => r.points)).toEqual([3, 3, 3, -10])
    g = run(g, next)
    // Due ladri, uno distratto.
    g = run(reply(g, { Ada: at('steal'), Bea: at('steal') }), next)
    expect(g.pub.mini!.stage).toBe('steal')
    g = run(reply(g, { Ada: 'Ciro' }), next)
    expect(g.pub.mini!.turn!.map((r) => r.points)).toEqual([5, 0, 0, -5])
    g = run(g, next)
    expect(points(g)).toEqual([8, 13, -12, 0])
  })

  it('battuta migliore: anonima, non si vota la propria, 10 punti a voto', () => {
    let g = game('joke')
    g = reply(g, { Ada: 'un calzino', Bea: 'Un calzino!', Ciro: 'la suocera', Dino: 'le tasse' })
    expect(g.pub.rejected.Bea.reason).toBe('duplicate')
    g = reply(g, { Bea: 'niente' })
    expect(g.pub.mini!.stage).toBe('vote')
    expect(JSON.stringify(g.pub)).not.toMatch(/authorId/)
    const by = (who: string) => Object.keys(g.secret.authors).find((id) => g.secret.authors[id].authorId === who)!
    g = reply(g, { Ada: by('Ada') })
    expect(g.pub.rejected.Ada.reason).toBe('own')
    g = reply(g, { Ada: by('Ciro'), Bea: by('Ciro'), Ciro: by('Dino'), Dino: by('Ciro') })
    expect(g.pub.mini).toMatchObject({ stage: 'show', turn: [{ playerId: 'Ciro', text: 'La suocera', points: 30 }, { playerId: 'Dino', points: 10 }, {}, {}] })
    g = run(g, next)
    g = run(g, next, next)
    // Una sola battuta: non c'e' niente da votare.
    g = run(reply(g, { Ada: 'solo io' }), next)
    expect(g.pub.mini).toMatchObject({ stage: 'show', turn: [{ playerId: 'Ada', points: 0 }] })
    g = run(g, next)
    expect(points(g)).toEqual([0, 0, 30, 10])
    // Ripetendo la prova escono frasi nuove.
    expect(g.secret.mini.turns!.map((t) => t.question)).not.toContain(run(g, { type: 'REPEAT_ROUND' }, next).pub.mini!.question)
  })

  it.each(['quiz', 'emoji', 'mime', 'gifts', 'joke', 'taboo', 'draw', 'impostor'] as const)('%s: nessuno risponde, si arriva in fondo senza punti', (kind) => {
    let g = game(kind)
    expect(isTurnKind(kind)).toBe(true)
    for (let i = 0; i < 40 && g.pub.phase === 'MINIGAME_PLAY'; i++) g = run(g, next)
    expect(g.pub.phase).toBe('REVEAL')
    expect(points(g)).toEqual([0, 0, 0, 0])
    expect(points(run(game(kind), { type: 'REVEAL_NOW' }))).toEqual([0, 0, 0, 0])
  })
  it.each(['taboo', 'draw'] as const)('%s: uno conduce, gli altri scrivono, punti in ordine di arrivo', (kind) => {
    let g = game(kind)
    const leads: string[] = []
    expect(g.pub.mini!.total).toBe(4)
    for (let i = 0; i < 4; i++) {
      const lead = g.pub.mini!.playerId!
      leads.push(lead)
      expect(Object.keys(g.pub.mini!.hands!)).toEqual([lead])
      const { word } = g.pub.mini!.hands![lead]
      expect(expectedPlayers(g.pub)).not.toContain(lead)
      // Chi conduce non puo' rispondersi da solo.
      expect(reply(g, { [lead]: word })).toBe(g)
      const [a, b, c] = names.filter((x) => x !== lead)
      g = reply(g, { [b]: word.toUpperCase(), [a]: 'boh' })
      expect(g.pub.rejected[a].reason).toBe('wrong')
      g = run(reply(g, { [a]: `  ${word} ` }), next)
      expect(g.pub.mini).toMatchObject({ stage: 'show', solution: word })
      expect(g.pub.mini!.turn!.map((r) => [r.playerId, r.points])).toEqual([[lead, 10], [b, 8], [a, 6], [c, 0]])
      g = run(g, next)
    }
    expect([...leads].sort()).toEqual(names)
    expect(points(g).reduce((x, y) => x + y)).toBe(4 * 24)
  })
  it('parole scelte: prima quelle della Regia, tutte riconoscibili e mai confuse tra loro', () => {
    expect(decks.taboo.slice(0, 4).map((t) => t.accept[0])).toEqual(['Panettone', 'Tombola', 'Karaoke', 'Spumante'])
    expect(decks.drawings.slice(0, 4).map((t) => t[0])).toEqual(["Fuochi d'artificio", 'Pupazzo di neve', 'Unicorno', 'Renna'])
    expect(decks.pairs.slice(0, 2)).toEqual([['Pandoro', 'Panettone'], ['Spumante', 'Birra']])
    for (const pack of [decks.drawings, decks.taboo.map((t) => t.accept)]) {
      for (const x of pack) for (const y of pack) expect(y.some((t) => similar(t, x[0])), `${x[0]} / ${y[0]}`).toBe(x === y)
    }
    for (const t of decks.taboo) for (const w of t.banned) expect(t.accept.some((a) => similar(a, w)), w).toBe(false)
  })
  it('infiltrato: una parola diversa, indizi a voce, voto', () => {
    let g = game('impostor')
    const roles = () => {
      const words = names.map((x) => g.pub.mini!.hands![x].word)
      const spy = names.find((_, i) => words.filter((w) => w === words[i]).length === 1)!
      return { spy, others: names.filter((x) => x !== spy) }
    }
    expect([g.pub.deadline, submissionKind(g.pub), [...g.pub.mini!.order!].sort()]).toEqual([null, null, names])
    const first = roles()
    g = run(g, next)
    expect(g.pub.mini!.stage).toBe('vote')
    expect(reply(g, { Ada: 'Ada' })).toBe(g)
    expect(JSON.stringify(g.pub)).not.toMatch(/"impostor":"/)
    // Due su tre lo scoprono.
    g = reply(g, { [first.spy]: first.others[0], [first.others[0]]: first.spy, [first.others[1]]: first.spy, [first.others[2]]: first.others[0] })
    expect(g.pub.mini!.impostor).toBe(first.spy)
    expect(g.pub.mini!.turn!.map((r) => r.points)).toEqual([0, 10, 10, 0])
    g = run(g, next)
    const second = roles()
    expect(second.spy).not.toBe(first.spy)
    g = reply(run(g, next), { [second.spy]: second.others[0], [second.others[0]]: second.spy, [second.others[1]]: second.others[0], [second.others[2]]: second.others[0] })
    expect(g.pub.mini!.turn!.map((r) => r.points)).toEqual([20, 10, 0, 0])
    expect(run(g, next).pub.phase).toBe('REVEAL')
  })
  it('premi: uno a testa, al migliore di ogni specialita, anche a chi e rimasto a zero', () => {
    const g = game('mime')
    const entry = (playerId: string, points: number, month: number, reason = 'Minigioco') => ({ playerId, points, kind: 'round' as const, month, part: 0 as const, reason })
    g.pub.rounds[0] = { type: 'bluff' }
    g.pub.rounds[1] = { type: 'minigame', minigame: 'emoji' }
    const ledger = [entry('Ada', 40, 0, 'Bluff'), entry('Bea', 30, 0, 'Bluff'), entry('Ada', 10, 1), entry('Bea', 8, 1), entry('Ciro', 20, 2)]
    expect(honours({ ...g.pub, ledger }).map((h) => h.title)).toEqual(['Re delle Balle', 'Cinefilo', 'Mimo da Oscar', 'Spirito del Natale'])
  })
  it('senza contenuti la prova si chiude da sola', () => {
    const g = game('who')
    const empty: Game = { pub: { ...g.pub, phase: 'ROUND_INTRO', mini: null }, secret: { ...g.secret, decks: initialSecret().decks } }
    expect(run(empty, next).pub.phase).toBe('REVEAL')
  })
})

describe('due prove al mese', () => {
  const next: Action = { type: 'NEXT' }
  function double(): Game {
    const g = game('clock', 1)
    g.pub.rounds[1] = { type: 'minigame', minigame: 'clock', second: { type: 'minigame', minigame: 'joke' } }
    return run(send(g, 'mini', { Ada: '6000', Bea: '1' }), next)
  }
  const jokes2 = (g: Game) => {
    g = send(run(g, next), 'joke-play0', { Ada: 'uno', Bea: 'due' })
    g = run(g, next)
    const mine = Object.keys(g.secret.authors).find((id) => g.secret.authors[id].authorId === 'Bea')!
    return run(send(g, 'joke-vote0', { Ada: mine, Ciro: mine }), next, { type: 'REVEAL_NOW' })
  }
  it('dopo la prima si va alla seconda, poi classifica con la somma', () => {
    let g = run(double(), next)
    expect(g.pub).toMatchObject({ phase: 'ROUND_INTRO', month: 1, part: 1 })
    g = jokes2(g)
    expect([roundScoreOf(g.pub, 'Ada', 0), roundScoreOf(g.pub, 'Bea', 0), roundScoreOf(g.pub, 'Bea', 1), roundScoreOf(g.pub, 'Bea')]).toEqual([30, 20, 20, 40])
    g = run(g, next)
    expect(g.pub.phase).toBe('SCOREBOARD')
    expect(run(g, next).pub).toMatchObject({ month: 2, part: 0 })
  })
  it('ripetere la seconda non tocca i punti della prima, e le chiavi delle risposte sono diverse', () => {
    const first = double()
    const second = run(first, next)
    expect(roundKey(first.pub)).not.toBe(roundKey(second.pub))
    const again = run(jokes2(second), { type: 'REPEAT_ROUND' })
    expect(points(again)).toEqual([30, 20, 0, 0])
    expect(again.pub.part).toBe(1)
  })
  it('salta la seconda: dal riepilogo della prima o mentre e in corso, mai durante la prima', () => {
    const skip: Action = { type: 'SKIP_SECOND' }
    const g = double()
    for (const x of [g, run(g, next), run(g, next, next)]) {
      const s = run(x, skip)
      expect(s.pub).toMatchObject({ phase: 'SCOREBOARD', month: 1, mini: null })
      expect(scoreOf(s.pub, 'Ada')).toBe(30)
      expect(run(s, skip)).toBe(s)
      expect(run(s, next).pub).toMatchObject({ month: 2, part: 0 })
    }
    const playing = game('clock', 1)
    playing.pub.rounds[1].second = { type: 'minigame', minigame: 'joke' }
    expect(run(playing, skip)).toBe(playing)
  })
  it('avanti e indietro passano da ogni prova', () => {
    const g = double()
    const seen = (delta: 1 | -1, from: Game) => { const x = run(from, { type: 'MOVE', delta }); return [x.pub.month, x.pub.part] }
    expect([seen(1, g), seen(-1, g), seen(1, run(g, next)), seen(-1, run(g, next))]).toEqual([[1, 1], [0, 0], [2, 0], [1, 0]])
  })
})

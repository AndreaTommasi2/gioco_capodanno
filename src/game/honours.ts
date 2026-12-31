import type { GameState, LedgerEntry, MinigameKind } from './types'

export interface Honour { playerId: string; icon: string; title: string; detail: string }

interface Title { icon: string; title: string; area: string; earned: (e: LedgerEntry, kind?: MinigameKind) => boolean }
const by = (...kinds: MinigameKind[]) => (_: LedgerEntry, kind?: MinigameKind) => !!kind && kinds.includes(kind)

const TITLES: Title[] = [
  { icon: '👑', title: 'Re delle Balle', area: 'ingannando gli altri', earned: (e) => e.reason === 'Bluff' || e.reason === 'Cappotto' },
  { icon: '🔍', title: 'Fiuto da Detective', area: 'scoprendo la verità', earned: (e) => e.reason === 'Verità' },
  { icon: '🎬', title: 'Cinefilo', area: 'con i film', earned: by('emoji') },
  { icon: '🎭', title: 'Mimo da Oscar', area: 'con il mimo', earned: by('mime') },
  { icon: '😂', title: 'Battuta Pronta', area: 'facendo ridere', earned: by('joke') },
  { icon: '🎨', title: 'Picasso del Divano', area: 'tra i disegni', earned: by('draw') },
  { icon: '🗣️', title: 'Lingua Sciolta', area: 'con le parole proibite', earned: by('taboo') },
  { icon: '🕵️', title: 'Faccia da Poker', area: 'tra gli infiltrati', earned: by('impostor') },
  { icon: '💞', title: 'Legge nel Pensiero', area: 'conoscendo gli altri', earned: by('quiz', 'who') },
  { icon: '⚡', title: 'Mano Fulminea', area: 'di riflessi', earned: by('clock', 'reflex') },
  { icon: '⚖️', title: 'Macchina della Verità', area: 'tra vero e balla', earned: by('facts') },
  { icon: '🍀', title: 'Fortuna Sfacciata', area: 'sfidando la sorte', earned: by('gifts', 'midnight') },
]

/** Un premio a testa, tutti diversi: a ciascuno quello in cui si e' avvicinato di piu' al migliore. */
export function honours(s: GameState): Honour[] {
  const claims = TITLES.flatMap((t) => {
    const totals = s.players.map((p) => ({
      playerId: p.id,
      points: s.ledger.filter((e) => {
        const plan = e.part ? s.rounds[e.month]?.second : s.rounds[e.month]
        return e.playerId === p.id && e.kind === 'round' && t.earned(e, plan?.minigame)
      }).reduce((n, e) => n + e.points, 0),
    }))
    const best = Math.max(...totals.map((x) => x.points))
    return totals.filter((x) => x.points > 0).map((x) => ({ ...x, t, share: x.points / best }))
  }).sort((a, b) => b.share - a.share)

  const given = new Map<string, Honour>()
  const taken = new Set<Title>()
  for (const { playerId, t, points } of claims) {
    if (given.has(playerId) || taken.has(t)) continue
    taken.add(t)
    given.set(playerId, { playerId, icon: t.icon, title: t.title, detail: `${points} punti ${t.area}` })
  }
  return s.players.map((p) => given.get(p.id)
    ?? { playerId: p.id, icon: '🎄', title: 'Spirito del Natale', detail: 'l\'importante è partecipare' })
}

import type { Author } from './types'

export const POINTS = { truth: 20, fooled: 10, sweep: 10 }

export interface Award { playerId: string; points: number; reason: string }

/**
 * voters: chi aveva diritto di voto. Il cappotto richiede il voto di tutti gli altri
 * aventi diritto (e almeno 2, altrimenti basterebbe convincere una persona).
 */
export function scoreBluff(
  voters: string[], votes: Record<string, string>, authors: Record<string, Author>, multiplier: number,
): Award[] {
  const awards: Award[] = []
  const add = (playerId: string, points: number, reason: string) =>
    awards.push({ playerId, points: points * multiplier, reason })
  for (const [playerId, option] of Object.entries(votes)) {
    if (authors[option]?.kind === 'truth') add(playerId, POINTS.truth, 'Verità')
  }
  for (const [option, { kind, authorId }] of Object.entries(authors)) {
    if (kind !== 'lie' || !authorId) continue
    const fooled = Object.values(votes).filter((v) => v === option).length
    if (fooled) add(authorId, POINTS.fooled * fooled, 'Bluff')
    if (fooled >= 2 && fooled === voters.filter((v) => v !== authorId).length) add(authorId, POINTS.sweep, 'Cappotto')
  }
  return awards
}

export const MAX_ANSWER = 70

/** 12345 -> "12,35" */
export const inSeconds = (ms: number, digits = 2) => (ms / 1000).toFixed(digits).replace('.', ',')

const FILLER = new Set(['il', 'lo', 'la', 'i', 'gli', 'le', 'l', 'un', 'uno', 'una', 'di', 'del', 'dello', 'della', 'dei', 'degli', 'delle', 'd', 'a', 'al', 'alla', 'con', 'e', 'che'])

/** Testo mostrato a tutti: stessa forma per verita' e bugie, cosi' maiuscole e punti non fanno la spia. */
export function clean(text: string): string {
  const t = text.trim().replace(/\s+/g, ' ').replace(/[.\s]+$/, '')
  return t.charAt(0).toUpperCase() + t.slice(1)
}

/** Minuscole, senza accenti ne' punteggiatura. */
export function normalize(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
}
const words = (text: string) => normalize(text).split(' ').filter((w) => w && !FILLER.has(w))

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    row = next
  }
  return row[b.length]
}

export const same = (a: string, b: string) => normalize(a) === normalize(b)

/** Stessa risposta a meno di articoli, ordine delle parole o qualche refuso. */
export function similar(a: string, b: string): boolean {
  if (same(a, b)) return true
  const wa = words(a)
  const wb = words(b)
  if (!wa.length || !wb.length) return false
  // "37 anni" e "38 anni" si somigliano ma sono risposte diverse.
  const digits = (w: string[]) => w.filter((x) => /\d/.test(x)).sort().join()
  if (digits(wa) !== digits(wb)) return false
  const close = (x: string, y: string) => {
    const size = Math.max(x.length, y.length)
    return size >= 5 && 1 - distance(x, y) / size >= 0.82
  }
  if (close([...wa].sort().join(' '), [...wb].sort().join(' '))) return true
  // Spazi o apostrofi dimenticati: "laereo", "releone".
  if (close(normalize(a).replace(/ /g, ''), normalize(b).replace(/ /g, ''))) return true
  // Tutte le parole importanti della verita' dentro una frase piu' lunga (o viceversa, se quasi completa).
  const [short, long] = wa.length <= wb.length ? [wa, wb] : [wb, wa]
  const shared = short.filter((w) => long.includes(w)).length
  return shared === short.length && short.join('').length >= 5 && short.length / long.length >= 0.6
}

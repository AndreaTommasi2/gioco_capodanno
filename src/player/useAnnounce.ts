import { useEffect, useState } from 'react'
import type { EventName } from '../net/backend'

/** Finche' active, avvisa la Regia ogni 1,5 s. Restituisce quanti avvisi ha mandato. */
export function useAnnounce(active: boolean, send: (name: EventName) => void): number {
  const [count, setCount] = useState(0)
  useEffect(() => {
    if (!active) { setCount(0); return }
    send('players')
    const t = setInterval(() => { send('players'); setCount((c) => c + 1) }, 1500)
    return () => clearInterval(t)
  }, [active, send])
  return count
}

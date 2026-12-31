import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

/** Rimpicciolisce il contenuto quel tanto che basta per stare nel contenitore, su qualunque TV. */
export function Fit({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  useLayoutEffect(() => {
    const el = ref.current!
    const box = el.parentElement!
    // offsetHeight non risente di transform: la misura resta stabile.
    const measure = () => setScale(Math.min(1, box.clientHeight / Math.max(1, el.offsetHeight)))
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    watch.observe(box)
    return () => watch.disconnect()
  }, [])
  return <div className="fit" ref={ref} style={scale < 1 ? { transform: `scale(${scale})` } : undefined}>{children}</div>
}

import { LOCAL_MODE, SLOT } from '../config'

const key = (name: string) => `cap26:${LOCAL_MODE ? 'local-' : ''}${name}${SLOT}`

export function load<T>(name: string): T | null {
  try {
    const raw = localStorage.getItem(key(name))
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}
export function save(name: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key(name))
    else localStorage.setItem(key(name), JSON.stringify(value))
  } catch {
    // Navigazione privata: si gioca lo stesso, ma senza rientro automatico.
  }
}

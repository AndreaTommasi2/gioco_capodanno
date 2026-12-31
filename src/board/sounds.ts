import { useEffect, useRef } from 'react'
import { showsTimer } from '../game/machine'
import type { GameState } from '../game/types'

let ctx: AudioContext | null = null

/** I browser possono tenere muto l'audio finche' non si tocca lo schermo: in quel caso resta il silenzio. */
export function unlockAudio(): void {
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
  } catch { /* niente audio su questo browser */ }
}

function tone(freq: number, at = 0, length = 0.18, type: OscillatorType = 'triangle', volume = 0.16, slideTo?: number) {
  if (ctx?.state !== 'running') return
  const t = ctx.currentTime + at
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t)
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + length)
  gain.gain.setValueAtTime(volume, t)
  gain.gain.exponentialRampToValueAtTime(0.001, t + length)
  osc.connect(gain).connect(ctx.destination)
  osc.start(t)
  osc.stop(t + length)
}
function pop() {
  if (ctx?.state !== 'running') return
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 4)
  const src = ctx.createBufferSource()
  const gain = ctx.createGain()
  gain.gain.value = 0.7
  src.buffer = buffer
  src.connect(gain).connect(ctx.destination)
  src.start()
  tone(180, 0, 0.4, 'sine', 0.5, 50)
}
const jingle = (notes: number[], gap = 0.13, length = 0.3) => notes.forEach((n, i) => tone(n, i * gap, length))
const SOUND = {
  start: () => jingle([523, 659, 784]),
  lie: () => tone(330, 0, 0.5, 'sawtooth', 0.09, 150),
  truth: () => jingle([523, 659, 784, 1047], 0.11, 0.45),
  results: () => jingle([392, 523, 659], 0.12),
  tick: () => tone(880, 0, 0.07, 'square', 0.06),
  win: () => jingle([523, 523, 523, 698, 880, 784, 698, 880, 1047], 0.17, 0.5),
}

/** Suona ai cambi di stato, mai al primo caricamento della pagina. */
export function useSounds(state: GameState | null, clockOffset: number, on: boolean): void {
  const offset = useRef(clockOffset)
  offset.current = clockOffset
  const previous = useRef<GameState | null>(null)
  useEffect(() => { if (on) unlockAudio() }, [on])

  useEffect(() => {
    const before = previous.current
    previous.current = state
    if (!on || !before || !state) return
    if (state.revealed.length > before.revealed.length) {
      if (state.revealLeft === 0) SOUND.truth()
      else SOUND.lie()
    } else if (state.phase !== before.phase) {
      if (state.phase === 'FINISHED') SOUND.win()
      else if (state.phase === 'REVEAL' || state.phase === 'SCOREBOARD') SOUND.results()
      else SOUND.start()
    } else if (state.mini?.stage !== before.mini?.stage) SOUND[state.mini?.stage === 'play' ? 'start' : 'results']()
    // Film in Emoji: qualcuno ha indovinato.
    else if (state.mini?.kind === 'emoji' && state.done.length > before.done.length) SOUND.truth()
  }, [state, on])

  // Ultimi 5 secondi.
  const deadline = state && showsTimer(state) ? state.deadline : null
  useEffect(() => {
    if (!on || !deadline) return
    const left = deadline - (Date.now() + offset.current)
    const timers = [5, 4, 3, 2, 1].filter((s) => left > s * 1000).map((s) => setTimeout(SOUND.tick, left - s * 1000))
    return () => timers.forEach(clearTimeout)
  }, [deadline, on])

  // La vera mezzanotte, se la TV e' ancora accesa sul vincitore.
  const newYearAt = state?.newYearAt ?? null
  useEffect(() => {
    if (!on || !newYearAt) return
    const left = newYearAt - (Date.now() + offset.current)
    if (left <= 0 || left > 86_400_000) return
    const timers = Array.from({ length: 10 }, (_, i) => setTimeout(SOUND.tick, left - (i + 1) * 1000))
    timers.push(setTimeout(() => { pop(); SOUND.win() }, left))
    return () => timers.forEach(clearTimeout)
  }, [newYearAt, on])

  // Mezzanotte: battito sempre piu' acuto, poi il botto.
  const popAt = state?.phase === 'MINIGAME_PLAY' && state.mini?.kind === 'midnight' ? state.mini.startAt + state.mini.popMs! : null
  const startAt = state?.mini?.startAt ?? 0
  useEffect(() => {
    if (!on || !popAt) return
    const now = () => Date.now() + offset.current
    const beat = setInterval(() => {
      const t = now() - startAt
      if (t > 0 && now() < popAt) tone(220 + t / 25, 0, 0.12, 'triangle', 0.12)
    }, 400)
    const boom = setTimeout(pop, Math.max(0, popAt - now()))
    return () => { clearInterval(beat); clearTimeout(boom) }
  }, [popAt, startAt, on])
}

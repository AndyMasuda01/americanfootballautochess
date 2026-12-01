import { useSyncExternalStore } from 'react'

export type QualityLevel = 'low' | 'medium' | 'high'
export type PlaybackSpeed = 1 | 2 | 4

export type Settings = {
  volume: number
  muted: boolean
  speed: PlaybackSpeed
  reducedMotion: boolean
  quality: QualityLevel | 'auto'
  showTips: boolean
  replays: boolean
}

export type QualityPreset = {
  dpr: [number, number]
  postprocessing: boolean
  bloom: boolean
  outlines: boolean
  crowdDensity: number
  particles: number
  antialias: boolean
}

export const QUALITY_PRESETS: Record<QualityLevel, QualityPreset> = {
  low: { dpr: [1, 1], postprocessing: false, bloom: false, outlines: false, crowdDensity: 0.35, particles: 120, antialias: false },
  medium: { dpr: [1, 1.5], postprocessing: true, bloom: true, outlines: true, crowdDensity: 0.7, particles: 320, antialias: true },
  high: { dpr: [1, 2], postprocessing: true, bloom: true, outlines: true, crowdDensity: 1, particles: 700, antialias: true },
}

const KEY = 'gridiron.settings.v1'

export const DEFAULT_SETTINGS: Settings = {
  volume: 0.7,
  muted: false,
  speed: 1,
  reducedMotion: false,
  quality: 'auto',
  showTips: true,
  replays: true,
}

function read(): Settings {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null
    const prefersReduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
    const base = { ...DEFAULT_SETTINGS, reducedMotion: prefersReduced }
    return raw ? { ...base, ...(JSON.parse(raw) as Partial<Settings>) } : base
  } catch {
    return DEFAULT_SETTINGS
  }
}

let current: Settings = read()
const listeners = new Set<() => void>()

export function getSettings(): Settings {
  return current
}

export function updateSettings(patch: Partial<Settings>): void {
  current = { ...current, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    // Storage unavailable (private mode): keep settings in memory only.
  }
  for (const l of listeners) l()
}

export function useSettings(): Settings {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => current,
    () => current,
  )
}

/** Auto quality picks a starting tier from the device; the PerformanceMonitor can step it down at runtime. */
export function initialQuality(s: Settings): QualityLevel {
  if (s.quality !== 'auto') return s.quality
  if (typeof navigator === 'undefined') return 'medium'
  const cores = navigator.hardwareConcurrency ?? 4
  const mobile = /Mobi|Android/i.test(navigator.userAgent)
  if (mobile || cores <= 4) return 'medium'
  return 'high'
}

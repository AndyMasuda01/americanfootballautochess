import { expect, type Page } from '@playwright/test'
import type { MatchControllerState } from '../../src/app/matchController.ts'
import type { Hex } from '../../src/sim/types.ts'

type Human = MatchControllerState['match']['coaches'][number]

declare global {
  interface Window {
    __gridiron?: { getState: () => MatchControllerState; dispatch: (a: unknown) => void }
    __gridironScene?: { hexToScreen: (h: Hex) => { x: number; y: number }; benchToScreen: (slot: number) => { x: number; y: number } }
    __gridironFps?: number[]
    __renderInfo?: () => { geometries: number; textures: number; calls: number; objects: number }
  }
}

export type Collected = { errors: string[] }

/**
 * Answers the kickoff offering through the popup, preferring a passive that leaves gold, XP, HP and roster untouched
 * so the rest of a test sees the same economy as before passives existed.
 */
export async function pickNeutralPassive(page: Page): Promise<string> {
  const offer = page.getByTestId('passive-offer')
  await expect(offer).toBeVisible()
  const options = offer.locator('[data-testid^="passive-option-"]')
  await expect(options).toHaveCount(3)
  const meta = await options.evaluateAll((els) => els.map((e) => ({ category: e.getAttribute('data-category'), id: e.getAttribute('data-passive') })))
  const neutral = ['offense', 'defense', 'team']
  let i = meta.findIndex((m) => neutral.includes(m.category ?? '') && m.id !== 'two_way_stars')
  if (i < 0) i = meta.findIndex((m) => m.id === 'run_it_up' || m.id === 'bend_dont_break')
  if (i < 0) i = 0
  // The cards flip in; wait for the animation so the click lands on a settled card.
  await page.waitForTimeout(900)
  await options.nth(i).click()
  await expect(offer).toBeHidden()
  return meta[i]!.id!
}

/** Fast playback, low quality, no tips, so headless runs stay quick and deterministic. */
export async function openMatch(page: Page, query = 'seed=7&startGold=60', settings: Record<string, unknown> = {}, pickPassive = true): Promise<Collected> {
  const out: Collected = { errors: [] }
  page.on('pageerror', (e) => out.errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') out.errors.push(m.text())
  })
  await page.addInitScript((s) => {
    if (!localStorage.getItem('gridiron.settings.v1')) localStorage.setItem('gridiron.settings.v1', JSON.stringify(s))
  }, { speed: 4, quality: 'low', showTips: false, muted: true, ...settings })
  await page.goto(`/match?${query}`)
  await expect(page.getByTestId('shop-bar')).toBeVisible({ timeout: 60_000 })
  await page.waitForFunction(() => !!window.__gridironScene && (window.__gridironFps?.length ?? 0) > 3)
  if (pickPassive && (await page.getByTestId('passive-offer').count())) await pickNeutralPassive(page)
  return out
}

export function human(page: Page): Promise<Human> {
  return page.evaluate(() => {
    const s = window.__gridiron!.getState()
    return s.match.coaches.find((c) => c.id === s.humanId)!
  })
}

export function phase(page: Page): Promise<string | null> {
  return page.getByTestId('match').getAttribute('data-phase')
}

/** Waits for the prep camera to settle so projected hex positions are stable. */
export async function settledPoint(page: Page, fn: () => Promise<{ x: number; y: number }>): Promise<{ x: number; y: number }> {
  let last = await fn()
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(250)
    const next = await fn()
    if (Math.hypot(next.x - last.x, next.y - last.y) < 0.5) return next
    last = next
  }
  return last
}

export function benchPoint(page: Page, slot: number) {
  return settledPoint(page, () => page.evaluate((s) => window.__gridironScene!.benchToScreen(s), slot))
}

export function hexPoint(page: Page, hex: Hex) {
  return settledPoint(page, () => page.evaluate((h) => window.__gridironScene!.hexToScreen(h), hex))
}

export async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y)
  await page.waitForTimeout(150)
  await page.mouse.down()
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(from.x + ((to.x - from.x) * i) / 8, from.y + ((to.y - from.y) * i) / 8)
    await page.waitForTimeout(60)
  }
  await page.waitForTimeout(150)
  await page.mouse.up()
}

/** Errors that are environmental (no audio device / WebGL perf hints in SwiftShader), not app bugs. */
export function realErrors(c: Collected): string[] {
  return c.errors.filter((e) => !/AudioContext|GPU stall|WebGL: too many|GL Driver Message/i.test(e))
}

import { mkdirSync, writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { PNG } from 'pngjs'
import { RULES } from '../../src/data/rules.fixture.ts'
import { human, openMatch, phase, realErrors } from './helpers.ts'

/** Std-dev of luminance: a blank or single-color canvas scores near zero. */
function variance(buf: Buffer): number {
  const png = PNG.sync.read(buf)
  let sum = 0
  let sq = 0
  let n = 0
  for (let i = 0; i < png.data.length; i += 16) {
    const l = 0.2126 * png.data[i]! + 0.7152 * png.data[i + 1]! + 0.0722 * png.data[i + 2]!
    sum += l
    sq += l * l
    n++
  }
  const mean = sum / n
  return Math.sqrt(sq / n - mean * mean)
}

test('combat renders the series and skip lands on the round summary, then round 2', async ({ page }) => {
  const c = await openMatch(page)
  await page.getByTestId('shop-offer-0').click()
  await page.getByTestId('ready').click()
  await expect(page.getByTestId('match')).toHaveAttribute('data-phase', 'combat')
  await expect(page.getByTestId('scorebug')).toBeVisible()
  await expect(page.getByTestId('play-caption')).toBeVisible({ timeout: 90_000 })
  // Once the opponent has the ball, the human's points from their own series stay on the score bug.
  await expect.poll(() => page.evaluate(() => window.__gridiron!.getState().combat?.step), { timeout: 150_000 }).toBe('opponent-offense')
  await expect(page.locator('.series-banner')).toContainText("YOU'RE ON DEFENSE")
  const humanSeriesPoints = await page.evaluate(() => window.__gridiron!.getState().combat!.humanSeries.offensePoints)
  await expect.poll(async () => Number(await page.getByTestId('score-defense').textContent())).toBeGreaterThanOrEqual(humanSeriesPoints)
  await page.getByTestId('skip-combat').click()
  await expect(page.getByTestId('round-summary')).toBeVisible()
  await expect(page.getByTestId('summary-outcome')).toHaveText(/VICTORY|DEFEAT|TIE|BYE/)
  await page.getByTestId('summary-continue').click()
  await expect.poll(() => phase(page)).toBe('prep')
  await expect(page.getByTestId('round')).toContainText('Round 2')
  const h = await human(page)
  expect(h.hp).toBeLessThanOrEqual(RULES.hpStarting)
  expect(realErrors(c)).toEqual([])
})

test('visual: prep and combat frames are non-blank', async ({ page }) => {
  mkdirSync('tests/output', { recursive: true })
  await openMatch(page, 'seed=21&startGold=60')
  for (let i = 0; i < 3; i++) await page.getByTestId(`shop-offer-${i}`).click()
  await page.waitForTimeout(1200)
  const prep = await page.screenshot({ path: 'tests/output/visual_prep.png', timeout: 60_000 })
  expect(variance(prep)).toBeGreaterThan(12)

  await page.getByTestId('ready').click()
  await expect(page.getByTestId('play-caption')).toBeVisible({ timeout: 90_000 })
  const combat = await page.screenshot({ path: 'tests/output/visual_combat.png', timeout: 60_000 })
  expect(variance(combat)).toBeGreaterThan(12)
})

test('perf smoke: combat stays within draw-call and memory budgets', async ({ page }) => {
  mkdirSync('tests/output', { recursive: true })
  const c = await openMatch(page, 'seed=33&startGold=60', { speed: 1 })
  for (let i = 0; i < 3; i++) await page.getByTestId(`shop-offer-${i}`).click()
  const prepInfo = await page.evaluate(() => window.__renderInfo!())
  await page.getByTestId('ready').click()
  await expect(page.getByTestId('scorebug')).toBeVisible()
  await page.waitForTimeout(6000)
  const sample = await page.evaluate(() => {
    const s = window.__gridironFps ?? []
    const avg = s.reduce((a, b) => a + b, 0) / Math.max(1, s.length)
    const sorted = [...s].sort((a, b) => b - a)
    return { fps: 1 / avg, worstFrameMs: (sorted[0] ?? 0) * 1000, p95FrameMs: (sorted[Math.floor(s.length * 0.05)] ?? 0) * 1000, info: window.__renderInfo!() }
  })
  await page.getByTestId('skip-combat').click()
  await expect(page.getByTestId('round-summary')).toBeVisible()
  const after = await page.evaluate(() => window.__renderInfo!())
  const report = { renderer: 'swiftshader (headless)', prep: prepInfo, combat: sample, afterCombat: after, at: new Date().toISOString() }
  writeFileSync('tests/output/perf.json', JSON.stringify(report, null, 2))

  expect(sample.info.calls).toBeLessThan(1200)
  expect(sample.info.geometries).toBeLessThan(800)
  // Actors and VFX are released after the series; only shared caches stay.
  expect(after.geometries).toBeLessThanOrEqual(sample.info.geometries + 50)
  expect(realErrors(c)).toEqual([])
})

import { expect, test } from '@playwright/test'
import { human, openMatch, realErrors } from './helpers.ts'

test('kickoff passive popup: 3 cards, hide/show, Ready waits, pick lands in the tray', async ({ page }) => {
  const c = await openMatch(page, 'seed=7&startGold=60', {}, false)
  const offer = page.getByTestId('passive-offer')
  await expect(offer).toBeVisible()
  await expect(page.getByTestId('passive-offer-title')).toHaveText('Kickoff')
  await expect(offer.locator('[data-testid^="passive-option-"]')).toHaveCount(3)
  const categories = await offer.locator('[data-testid^="passive-option-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-category')))
  expect(new Set(categories).size).toBe(3)
  await page.waitForTimeout(1000)
  await page.screenshot({ path: 'tests/output/passive_kickoff.png' })

  await page.getByTestId('passive-hide').click()
  await expect(offer).toBeHidden()
  await page.keyboard.press('Space')
  await expect(page.getByTestId('message')).toContainText('passive first')
  expect(await page.getByTestId('match').getAttribute('data-phase')).toBe('prep')
  await page.getByTestId('passive-show').click()
  await expect(offer).toBeVisible()

  const id = await offer.getByTestId('passive-option-2').getAttribute('data-passive')
  await page.waitForTimeout(700)
  await page.keyboard.press('3')
  await expect(offer).toBeHidden()
  await expect.poll(async () => (await human(page)).passives.map((p) => p.id)).toEqual([id])
  await expect(page.getByTestId('passive-tray').locator(`[data-passive="${id}"]`)).toBeVisible()
  await expect(page.getByTestId('quarter')).toHaveText('Q1')
  await page.getByTestId('passive-tray').locator(`[data-passive="${id}"]`).hover()
  await expect(page.getByTestId('passive-tip')).toBeVisible()
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'tests/output/passive_tray.png' })
  // The lobby list shows every coach's passives, with the same description on hover.
  await page.getByTestId('player-human').locator(`[data-passive="${id}"]`).hover()
  await expect(page.getByTestId('passive-tip')).toBeVisible()
  await expect(page.getByTestId('passive-tip')).not.toBeEmpty()
  await page.screenshot({ path: 'tests/output/passive_lobby_tip.png' })
  expect(realErrors(c)).toEqual([])
})

test('offerings return each quarter and round 9 is labeled Halftime', async ({ page }) => {
  const c = await openMatch(page, 'seed=11&startGold=10&startHp=999', {}, false)
  const labels: string[] = []
  // getState() reflects the last render, so each step waits for React before reading it again.
  const step = async () => {
    const s = await page.evaluate(() => {
      const st = window.__gridiron!.getState()
      return { round: st.match.round, phase: st.phase, offer: st.passiveOffer }
    })
    if (s.phase === 'prep' && s.offer) {
      if (s.round >= 9) return false
      labels.push(s.offer.label)
      await page.evaluate((id) => window.__gridiron!.dispatch({ type: 'pickPassive', id }), s.offer.options[0]!)
    } else if (s.phase === 'prep') await page.evaluate(() => window.__gridiron!.dispatch({ type: 'ready' }))
    else if (s.phase === 'combat') await page.evaluate(() => window.__gridiron!.dispatch({ type: 'skipCombat' }))
    else if (s.phase === 'roundSummary') await page.evaluate(() => window.__gridiron!.dispatch({ type: 'continue', now: Date.now() }))
    await page.waitForTimeout(60)
    return true
  }
  for (let guard = 0; guard < 80 && (await step()); guard++);
  labels.push((await page.getByTestId('passive-offer-title').textContent()) ?? '')
  expect(labels).toEqual(['Kickoff', '2nd Quarter', 'Halftime'])
  expect(await page.evaluate(() => window.__gridiron!.getState().match.round)).toBe(9)
  const offer = page.getByTestId('passive-offer')
  await expect(offer).toBeVisible()
  await expect(offer).toHaveClass(/is-halftime/)
  await expect(page.getByTestId('passive-offer-title')).toHaveText('Halftime')
  await expect(offer.locator('.pcard__name')).toHaveCount(3)
  await page.waitForTimeout(1200)
  await page.screenshot({ path: 'tests/output/passive_halftime.png' })
  await page.getByTestId('passive-option-0').click()
  await expect(offer).toBeHidden()
  await expect(page.getByTestId('quarter')).toHaveText('Q3')
  expect((await human(page)).passives.map((p) => p.quarter)).toEqual([1, 2, 3])
  await expect(page.getByTestId('passive-tray').locator('.ptray__badge')).toHaveCount(3)
  expect(realErrors(c)).toEqual([])
})

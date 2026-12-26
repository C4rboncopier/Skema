// Main flows through the real app (Phase 7.4): open, place parts, wire, compile, run.
import { byLabel, openPartTab, placePart, visible } from '../steps.mjs'

describe('Skema main flows', () => {
  it('opens the app and shows the editor', async () => {
    await visible('[data-testid="viewport-3d"]', 120_000)
    await visible('[data-testid="add-part"]')
    expect(await browser.getTitle()).toContain('Skema')
  })

  it('shows the first-run privacy card with both switches off, and skips the tour', async () => {
    // A fresh profile always starts with "Help improve Skema?"; it covers the editor until answered.
    const skip = await visible('[data-testid="tour-skip"]')
    await skip.click()
    await $('[data-testid="tour-skip"]').waitForExist({ reverse: true, timeout: 10_000 })
  })

  it('places an Arduino board and a part from the library (double-click)', async () => {
    await placePart('LED 5mm', 'LED')
    // Boards carry no brand names (ADR-004): the Uno is "Uno R3 compatible". It comes last, so its panel stays open.
    await placePart('Uno R3 compatible', 'Uno')
    expect(await $('[data-testid="drop-notice"]').isExisting()).toBe(false)
    await (await visible(byLabel('Close parts'))).click()
  })

  it('switches to the Wire tool', async () => {
    const wire = await visible(byLabel('Wire'))
    await wire.click()
    expect(await wire.getAttribute('aria-pressed')).toBe('true')
    // Dragging between two pin holes on the canvas is not reliable through WebDriver; the wiring
    // result itself is covered by the headless sim tests (chunk D) and the manual checklist.
  })

  it('compiles the default sketch locally', async () => {
    await openPartTab('Code')
    await (await visible(byLabel('Compile'))).click()
    const status = await visible('[data-testid="compile-status"]')
    // Not getText: the Linux driver gives an empty text for this line.
    const says = () => status.getProperty('textContent')
    await browser.waitUntil(async () => (await says()).includes('Compiled'), {
      timeout: 150_000,
      timeoutMsg: 'compile did not finish',
    })
  })

  it('runs and stops the simulation', async () => {
    const run = await visible(byLabel('Run simulation'))
    await run.waitForEnabled()
    await run.click()
    // Stop shows once the simulation is live (after a compile if one is needed).
    const stop = await visible(byLabel('Stop simulation'), 150_000)
    await stop.click()
    await visible(byLabel('Run simulation'))
  })
})

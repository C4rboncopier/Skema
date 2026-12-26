// What more than one spec needs. Selectors come from the app source (aria-labels and data-testid). If a flow breaks
// after a UI change, fix the selector here or in the spec rather than loosening the assertion.
export const byLabel = (label) => `[aria-label="${label}"]`

/** The first match that shows. */
export async function visible(selector, timeout = 60_000) {
  let found
  await browser.waitUntil(
    async () => {
      for (const el of await $$(selector)) {
        if (await el.isDisplayed()) {
          found = el
          return true
        }
      }
      return false
    },
    { timeout, timeoutMsg: `${selector} not shown` },
  )
  return found
}

/** Opens "Add a part", finds a part and places it with a double-click. `name` is how the app calls the placed part. */
export async function placePart(part, name) {
  if (!(await $(byLabel('Parts library')).isExisting())) {
    await (await visible('[data-testid="add-part"]')).click()
  }
  await (await visible(byLabel('Search parts'))).setValue(part)
  await (await visible(byLabel(`Place ${part}`))).doubleClick()
  // The panel on the right shows the part that was placed last.
  await browser.waitUntil(
    async () => {
      const field = await $(byLabel('Part name'))
      return (await field.isExisting()) && (await field.getValue()).startsWith(name)
    },
    { timeout: 15_000, timeoutMsg: `${part} was not placed` },
  )
}

/** Opens a tab of that panel: Code, Serial or Settings. */
export async function openPartTab(name) {
  await (await visible(`button[role="tab"]*=${name}`)).click()
}

/** Restoring unsaved work and the first-run card: each may be missing, and one can follow the other. */
export async function answerStartup() {
  for (let quiet = 0; quiet < 20; quiet++) {
    for (const selector of ['button=Discard', '[data-testid="tour-skip"]']) {
      const button = await $(selector)
      if (await button.isExisting()) {
        await button.click()
        quiet = -1
      }
    }
    await browser.pause(250)
  }
}

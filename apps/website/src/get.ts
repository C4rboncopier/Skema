/** The Download button's next steps, and the link to take to a computer. */
export function startDownload() {
  const steps = document.querySelector<HTMLElement>('.after')
  for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-download]')) {
    link.addEventListener('click', () => {
      if (!steps) return
      steps.hidden = false
      steps.querySelector<HTMLElement>('h3')!.focus({ preventScroll: true })
      steps.scrollIntoView({ block: 'nearest' })
    })
  }

  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-send]')) {
    button.addEventListener('click', async () => {
      const { href } = new URL('/', location.href)
      if (navigator.share) {
        // Closing the share sheet is no error.
        await navigator.share({ title: 'Skema', url: href }).catch(() => undefined)
        return
      }
      try {
        await navigator.clipboard.writeText(href)
        button.textContent = 'Link copied'
      } catch {
        button.textContent = location.host
      }
    })
  }
}

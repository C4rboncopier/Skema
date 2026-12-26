import { startGround } from './ground'
import { startTheme } from './theme'

const calm = matchMedia('(prefers-reduced-motion: reduce)')
const isCalm = () => calm.matches
const ground = startGround(isCalm, 0.5)
startTheme(isCalm, () => ground?.colours())

const chapters = [...document.querySelectorAll<HTMLElement>('[data-chapter]')]
const nav = document.querySelector<HTMLElement>('.manual-nav')!
const links = new Map(
  [...nav.querySelectorAll<HTMLAnchorElement>('a')].map((a) => [a.hash.slice(1), a]),
)
const fill = nav.querySelector<HTMLElement>('.nav-fill')!
const list = nav.querySelector<HTMLElement>('.nav-list')!

/** The line in the list grows down to the chapter that is being read. */
let due = 0
let last: HTMLAnchorElement | null = null
const follow = () => {
  due = 0
  const shown = chapters.filter((c) => !c.hidden)
  const end = scrollY + innerHeight >= document.documentElement.scrollHeight - 4
  const here = end
    ? shown.at(-1)
    : (shown.findLast((c) => c.getBoundingClientRect().top < innerHeight * 0.32) ?? shown[0])
  chapters.forEach((c) =>
    c.classList.toggle('reached', c.getBoundingClientRect().top < innerHeight * 0.7),
  )
  const link = here && links.get(here.id)
  if (!link || link === last) return
  last?.removeAttribute('aria-current')
  link.setAttribute('aria-current', 'true')
  last = link
  const at =
    link.getBoundingClientRect().top - list.getBoundingClientRect().top + link.offsetHeight / 2
  fill.style.transform = `scaleY(${at / list.offsetHeight})`
  let passed = true
  for (const a of links.values()) {
    a.classList.toggle('passed', passed)
    if (a === link) passed = false
  }
  // Only the list moves, never the page.
  const box = nav.getBoundingClientRect()
  const own = link.getBoundingClientRect()
  if (own.top < box.top + 120 || own.bottom > box.bottom - 40)
    nav.scrollTo({
      top: nav.scrollTop + own.top - box.top - box.height / 2,
      behavior: isCalm() ? 'auto' : 'smooth',
    })
}
const update = () => (due ||= requestAnimationFrame(follow))
addEventListener('scroll', update, { passive: true })
addEventListener('resize', update)

/* Searching keeps the chapters that have every word. */
const search = document.querySelector<HTMLInputElement>('.search input')!
const nothing = document.querySelector<HTMLElement>('.nothing')!
const words = new Map(chapters.map((c) => [c, c.textContent!.toLowerCase()]))
search.addEventListener('input', () => {
  const wanted = search.value.toLowerCase().split(/\s+/).filter(Boolean)
  for (const chapter of chapters) {
    const fits = wanted.every((w) => words.get(chapter)!.includes(w))
    chapter.hidden = !fits
    links.get(chapter.id)!.parentElement!.hidden = !fits
  }
  for (const group of document.querySelectorAll<HTMLElement>('.group, .nav-list > li'))
    group.hidden = !group.querySelector('[data-chapter]:not([hidden]), li:not([hidden])')
  nothing.hidden = chapters.some((c) => !c.hidden)
  last?.removeAttribute('aria-current')
  last = null
  if (wanted.length) scrollTo({ top: 0, behavior: 'instant' })
  update()
})
addEventListener('keydown', (event) => {
  if (event.key !== '/' || event.target === search || event.ctrlKey || event.metaKey) return
  event.preventDefault()
  search.focus()
})
search.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return
  search.value = ''
  search.dispatchEvent(new Event('input'))
  search.blur()
})
// On a phone the list closes when a chapter was chosen.
const more = document.querySelector<HTMLDetailsElement>('.nav-box')!
const small = matchMedia('(max-width: 900px)')
const open = () => (more.open = !small.matches)
open()
small.addEventListener('change', open)
nav.addEventListener('click', (event) => {
  if (small.matches && (event.target as Element).closest('a')) more.open = false
})
update()

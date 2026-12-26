// Runs in the page (`website.mjs`): text under 4.5:1 or 12 px, and controls that are hard to hit.
(() => {
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  c.canvas.width = c.canvas.height = 1
  const rgb = (v) => { c.clearRect(0,0,1,1); c.fillStyle = v; c.fillRect(0,0,1,1); return [...c.getImageData(0,0,1,1).data] }
  const lum = (p) => { const f = p.slice(0,3).map((v) => (v/=255) <= 0.03928 ? v/12.92 : ((v+0.055)/1.055)**2.4); return 0.2126*f[0]+0.7152*f[1]+0.0722*f[2] }
  const back = (e) => { for (; e; e = e.parentElement) { const b = rgb(getComputedStyle(e).backgroundColor); if (b[3] > 250) return b } return rgb('#fff') }
  const out = { low: [], small: [], targets: [] }
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const done = new Set()
  while (walk.nextNode()) {
    const e = walk.currentNode.parentElement
    if (!walk.currentNode.data.trim() || done.has(e) || !e.checkVisibility() || !e.getBoundingClientRect().width) continue
    done.add(e)
    const s = getComputedStyle(e)
    const svg = e.closest('svg')
    const scale = svg ? svg.getBoundingClientRect().width / svg.viewBox.baseVal.width : 1
    const size = parseFloat(s.fontSize) * scale
    const [a, b] = [lum(rgb(svg ? s.fill : s.color)), lum(back(e))].sort((x, y) => y - x)
    const ratio = (a + 0.05) / (b + 0.05)
    const name = e.textContent.trim().slice(0, 28)
    if (ratio < 4.5 && !e.closest(':disabled')) out.low.push(name + ' ' + ratio.toFixed(2))
    if (size < 12) out.small.push(name + ' ' + size.toFixed(1))
  }
  for (const e of document.querySelectorAll('a,button,input,summary,[role=button]')) {
    if (!e.checkVisibility()) continue
    const b = e.getBoundingClientRect()
    // The manual's list of chapters may stand closer where there is a mouse.
    const least = innerWidth > 900 && e.closest('.nav-list') ? 36 : 44
    if (b.width < 24 || (b.height < least && !e.closest('svg'))) out.targets.push((e.getAttribute('aria-label') ?? e.textContent.trim() ?? e.className).slice(0, 30) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height))
  }
  return [...out.low.map((t) => 'contrast: ' + t), ...out.small.map((t) => 'small text: ' + t), ...out.targets.map((t) => 'small target: ' + t)]
})()

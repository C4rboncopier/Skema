// Page snippet: visible text with less than 4.5:1 contrast against the solid colours behind it.
// Text over the 3D view, pictures and disabled controls is left out.
export const LOW_CONTRAST = `
  const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
  const rgba = (c) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255] }
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1)
  const lum = (c) => { const v = c.slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2] }
  const found = new Map()
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n; (n = walker.nextNode()); ) {
    const text = n.textContent.trim()
    const el = n.parentElement
    if (!text || !el || el.closest('svg, script, style, [disabled], [aria-disabled="true"], [data-disabled], .sr-only, [aria-hidden="true"], .monaco-editor')) continue
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
    const x = Math.min(Math.max(r.x + r.width / 2, 0), innerWidth - 1), y = Math.min(Math.max(r.y + r.height / 2, 0), innerHeight - 1)
    const top = document.elementFromPoint(x, y)
    if (!top || !(el.contains(top) || top.contains(el))) continue
    const layers = []
    let opacity = 1, solid = false
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e)
      opacity *= Number(s.opacity)
      if (solid) continue
      const c = rgba(s.backgroundColor)
      if (c[3] > 0) layers.push(c)
      solid = c[3] >= 0.99
    }
    if (!solid || opacity < 0.99) continue
    let bg = layers.pop()
    while (layers.length) bg = over(layers.pop(), bg)
    const fg = over(rgba(getComputedStyle(el).color), bg)
    const [a, b] = [lum(fg), lum(bg)].sort((p, q) => q - p)
    const ratio = (a + 0.05) / (b + 0.05)
    if (ratio < 4.5) found.set(text.slice(0, 40) + '|' + el.className.toString().slice(0, 80), ratio.toFixed(2))
  }
  return [...found].map(([k, v]) => v + ' ' + k)`

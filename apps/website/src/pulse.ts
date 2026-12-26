/** Sends a dot along a line: a message that really goes there (DESIGN.md, "Motion"). */
export function pulse(
  line: SVGPathElement,
  options: { back?: boolean; delay?: number; ms?: number } = {},
) {
  const { back = false, delay = 0, ms = 650 } = options
  const length = line.getTotalLength()
  const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
  dot.setAttribute('class', 'pulse')
  dot.setAttribute('r', line.dataset.dot ?? '6')
  const start = performance.now() + delay
  const step = (time: number) => {
    const t = (time - start) / ms
    // Nothing arrives over a line that was cut meanwhile.
    if (t >= 1 || line.closest('.cut, .dead')) return dot.remove()
    if (t >= 0) {
      const eased = t * t * (3 - 2 * t)
      const at = line.getPointAtLength((back ? 1 - eased : eased) * length)
      dot.setAttribute('cx', String(at.x))
      dot.setAttribute('cy', String(at.y))
      if (!dot.isConnected) line.parentNode!.append(dot)
    }
    requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

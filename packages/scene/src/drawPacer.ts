/** How long the view keeps drawing every frame after something changed. */
export const WAKE_MS = 400
/** A still view is drawn again this often, so a change nobody announced cannot stay hidden. */
export const IDLE_DRAW_MS = 250

/**
 * Decides which frames the 3D view draws: all of them while something moves or was just changed,
 * a few per second otherwise. A scene that nobody touches then costs almost nothing.
 */
export class DrawPacer {
  #awakeUntil = 0
  #lastDrawMs = Number.NEGATIVE_INFINITY

  wake(nowMs: number, forMs = WAKE_MS): void {
    this.#awakeUntil = Math.max(this.#awakeUntil, nowMs + forMs)
  }

  shouldDraw(nowMs: number): boolean {
    if (nowMs > this.#awakeUntil && nowMs - this.#lastDrawMs < IDLE_DRAW_MS) return false
    this.#lastDrawMs = nowMs
    return true
  }
}

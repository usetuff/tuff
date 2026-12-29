/**
 * When something carried to an edge starts it scrolling: once the hand has
 * been still there for a moment, not as it arrives.
 *
 * The last forty-eight pixels of a view are also days, and the scroll began
 * the frame a card came over them: 700 pixels a second is a week in two
 * tenths, so a task let go of on the foot of the last week landed on the one
 * after. A hand on its way to a day passes or lets go; a hand that
 * wants the next week waits. Once it runs, it runs until the hand leaves the
 * edge, moving or not.
 */
export const EDGE_HOLD = 300
/** How far a hand held still may wander, in pixels. */
const STILL = 8

export type EdgeHold = {
  /** The step to scroll by now: `step` once held, 0 until then. */
  (step: number, at: number, now?: number): number
}

/** One carry's edge. `step` is 0 away from an edge, `at` where the hand is along it. */
export function edgeHold(): EdgeHold {
  let side = 0
  let since = 0
  let from = 0
  let running = false
  return (step, at, now = performance.now()) => {
    const on = Math.sign(step)
    if (on !== side) {
      side = on
      since = now
      from = at
      running = false
    }
    if (!on) return 0
    if (!running && Math.abs(at - from) > STILL) {
      since = now
      from = at
    }
    running ||= now - since >= EDGE_HOLD
    return running ? step : 0
  }
}

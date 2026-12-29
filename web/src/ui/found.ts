/*
 * What a link or a search opened at, lit for a moment so the eye lands on
 * it among its neighbours: a message in its room (`docs/specs/find.md`), a
 * comment under its task. Drawn by
 * `[data-found-at]` in `theme.css`, and taken off when its two seconds are
 * up.
 */
const FOUND_MS = 2000

/* Arrived at again while it is still lit: lit from the start, for as long. */
const lit = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>()

export function markFound(row: HTMLElement): void {
  /* In a tab nobody is looking at yet — a link opened behind the page it
     was on: lit when they come to it. */
  if (document.hidden) {
    document.addEventListener('visibilitychange', () => markFound(row), { once: true })
    return
  }
  const had = lit.get(row)
  if (had) {
    clearTimeout(had)
    row.removeAttribute('data-found-at')
    void row.offsetWidth
  }
  row.setAttribute('data-found-at', '')
  lit.set(
    row,
    setTimeout(() => {
      lit.delete(row)
      row.removeAttribute('data-found-at')
    }, FOUND_MS),
  )
}

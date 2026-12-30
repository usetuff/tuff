/**
 * A task made elsewhere appears rather than being there all at once.
 * An agent, a teammate or another window
 * makes one while the list is open, and the row used to stand among the rest
 * in one frame with nothing to say it was new.
 */
type Row = { id: string; created_at?: string; author_id?: string }
export type Seen = { of: string; ids: Set<string>; newest: string }

/** More than this at once is a read of something else — an import, a page
    of older work — and a screen of rows fading together is a flicker. */
const AT_ONCE = 12

/**
 * Which of these arrived since `seen`: not here before, and made after
 * everything that was. Another page of the same list is older, a filter
 * taken off shows what was already held, and a first read has nothing to
 * be compared with.
 */
export function arrivedSince(seen: Seen | null, of: string, tasks: Row[]): string[] {
  if (seen?.of !== of || seen.ids.size === 0) return []
  const fresh = tasks.filter((t) => !seen.ids.has(t.id) && (t.created_at ?? '') > seen.newest).map((t) => t.id)
  return fresh.length > AT_ONCE ? [] : fresh
}

export function seenNow(seen: Seen | null, of: string, tasks: Row[]): Seen {
  const was = seen?.of === of ? seen : { of, ids: new Set<string>(), newest: '' }
  for (const t of tasks) {
    was.ids.add(t.id)
    if (t.created_at && t.created_at > was.newest) was.newest = t.created_at
  }
  return was
}

export const drawnAt = (id: string) => document.querySelectorAll<HTMLElement>(`[data-task-row="${id}"], [data-card="${id}"]`)

/** The row or the card, wherever the open view draws it. Before the paint,
    so it is never seen whole first; its place is its own from the start. */
export function comeIn(ids: string[]) {
  if (!ids.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  for (const id of ids) {
    for (const el of drawnAt(id)) {
      el.dataset.arrived = ''
      el.animate(
        [
          { opacity: 0, transform: 'translateY(-8px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 240, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
      )
    }
  }
}

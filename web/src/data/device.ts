/**
 * What this browser keeps in `localStorage`, and what of it goes with the
 * person — `docs/specs/offline.md`, "What goes when somebody leaves".
 *
 * Two kinds of thing are kept. How the window is set up — its theme, its
 * widths, which columns a list draws — says nothing about anybody and stays.
 * Everything else names a person, a project or something in one, and goes
 * when they do: the list below is of what stays, so a key nobody thought
 * about goes too.
 */
const STAYS = new Set([
  /* Taken off by `setSession(null)`, and here already when it is the next
     workspace's: leaving one writes it before the clear-out. */
  'session',
  /* The browser's own, not the person's. */
  'device',
  'device-key',
  'gif-customer',
  'theme',
  'tongue',
  'chime',
  'mac-glass',
  'emoji-tone',
  'push-offered',
  'star-seen',
  'star-asked',
  'sidebar-width',
  'sidebar-width-shut',
  'tools-width',
  'tools-width-shut',
  'beside-width',
  'thread-width',
  'task-aside',
  'tasks-view-open',
  'tasks-shows',
  'tuff:open-in-mac',
  'tuff:stats-shut',
])
/* The same for each view, and for each part of Reports. */
const STAYS_UNDER = ['tasks-shows:', 'tuff:reports-shut-']

export const stays = (key: string): boolean => STAYS.has(key) || STAYS_UNDER.some((p) => key.startsWith(p))

/*
 * Whether whoever was signed in has left this page.
 *
 * The page lives on for a moment after the clear-out: an answer on its way
 * arrives, a write waiting its half second comes due, a screen draws once
 * more — and each put back a little of what had just been removed. From here
 * until the page is loaded again, or somebody signs in on it, nothing about a
 * person is written.
 */
let left = false
export const hasLeft = (): boolean => left
/* What a file keeps in memory and writes out whole would be written out
   again for the next person: each lets go of its own. */
const letGo = new Set<() => void>()
export function onLeaving(fn: () => void): void {
  letGo.add(fn)
}
export function leaving(): void {
  left = true
  for (const fn of letGo) fn()
}
export function arrived(): void {
  left = false
}

/** Keep something of this person's here. Throws where storage does, as `setItem`. */
export function keepHere(key: string, value: string): void {
  if (!left) localStorage.setItem(key, value)
}

/**
 * Everything of theirs in `localStorage`, gone. Somebody leaving one
 * workspace and staying signed in (`same`) keeps how they look at the
 * others: only what stands under `tracker:` goes, drafts and rooms.
 */
export function clearHere(same = false): void {
  try {
    for (const k of Object.keys(localStorage)) if (same ? k.startsWith('tracker:') : !stays(k)) localStorage.removeItem(k)
  } catch {
    // Storage refused: nothing was kept there either.
  }
}

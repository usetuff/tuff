import { useEffect, useSyncExternalStore } from 'react'
import type { ThreadInList, ThreadPage } from '@tracker/shared-schema'
import { api, stored } from './api.js'
import { onHeard } from './live.js'
import { recall, remember } from './memory.js'
import { offerUndo } from './undo.js'

/**
 * The reader's threads.
 *
 * One list for the workspace, kept: the page opens on what it showed last,
 * and the column's badge and the page's own count are one number. Read
 * again when their socket says `thread` — an answer landed in one of
 * theirs, or they read or unfollowed one in another window.
 */
export type Thread = ThreadInList

type Held = {
  /** Null until the list has been read once. */
  threads: readonly Thread[] | null
  next: string | null
  unread: number
  /** The newest page as the server has it, waiting for the hand to leave the list. */
  waiting: ThreadPage | null
  /** Whether what waits is news, and not only the open thread's place. */
  news: boolean
}

const KEY = () => `threads:${stored()?.workspace_id ?? ''}`
const EMPTY: Held = { threads: null, next: null, unread: 0, waiting: null, news: false }
let held: Held = EMPTY
/* What this machine kept is read from its disk after this file is loaded, so it is asked for until there is something. */
const now = (): Held => {
  if (held === EMPTY) held = recall<Held>(KEY()) ?? EMPTY
  return held
}
const told = new Set<() => void>()

function put(next: Partial<Held>): void {
  held = { ...now(), ...next }
  remember(KEY(), { ...held, waiting: null, news: false })
  for (const f of told) f()
}

const listen = (f: () => void) => {
  told.add(f)
  return () => {
    told.delete(f)
  }
}

/* One question for every place that shows the count. */
let counting = false
let again = false
function count(): void {
  if (counting) {
    again = true
    return
  }
  counting = true
  void api<{ unread: number }>('/threads/unread')
    .then((r) => put({ unread: r.unread }))
    .catch(() => {})
    .finally(() => {
      counting = false
      if (again) {
        again = false
        count()
      }
    })
}

/** How many threads have something new, for the column and the head of Chat. */
export function useThreadsUnread(): number {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    count()
    /* A thread answered ten times in a second is one question. */
    const soon = () => {
      timer ??= setTimeout(() => {
        timer = null
        count()
      }, 400)
    }
    const stop = onHeard((kind) => {
      if (kind === 'thread') soon()
    })
    /* And when the window is come back to: a word can be missed. */
    const back = () => {
      if (document.visibilityState === 'visible') soon()
    }
    document.addEventListener('visibilitychange', back)
    return () => {
      stop()
      if (timer) clearTimeout(timer)
      document.removeEventListener('visibilitychange', back)
    }
  }, [])
  return useSyncExternalStore(listen, () => now().unread)
}

export const useThreads = (): Held => useSyncExternalStore(listen, now)

/* The newest page over what is loaded: its threads first, and the ones
   loaded further back kept after them, whichever of them did not move. */
function laid(page: ThreadPage): Partial<Held> {
  const had = held.threads ?? []
  const fresh = new Set(page.threads.map((t) => t.id))
  const last = page.threads[page.threads.length - 1]
  const older = page.next_cursor && last ? had.filter((t) => !fresh.has(t.id) && t.last_reply_at < last.last_reply_at) : []
  return {
    threads: [...page.threads, ...older],
    next: older.length ? held.next : page.next_cursor,
    unread: page.unread,
    waiting: null,
    news: false,
  }
}

/** The newest page read ahead, as the pointer comes to the way in. */
export function threadsNear(): void {
  if (!held.threads) void readThreads().catch(() => {})
}

let asked = 0
/* Threads taken out here that the server has not let go of yet: a page read meanwhile still has them, and would put them back. */
const leaving = new Set<string>()
const without = (page: ThreadPage): ThreadPage =>
  leaving.size && page.threads.some((t) => leaving.has(t.id)) ? { ...page, threads: page.threads.filter((t) => !leaving.has(t.id)) } : page
/* Following and unfollowing, told to the server in the order they were pressed. */
let last: Promise<unknown> = Promise.resolve()
const inTurn = (ask: () => Promise<unknown>): Promise<unknown> => {
  const mine = last.then(ask)
  last = mine.catch(() => {})
  return mine
}
/**
 * The newest page, read. `hold` says whether the hand is on the list: then
 * a page that would move it waits, and the head says there is something new.
 * The thread open beside is brought up to date where it stands — what is
 * written there is not news to whoever wrote it, and only its place waits.
 */
export async function readThreads(hold: () => boolean = () => false, open: () => string | null = () => null): Promise<void> {
  const mine = ++asked
  const page = without(await api<ThreadPage>('/threads'))
  if (mine !== asked) return
  const had = held.threads
  const moved = (t: Thread, x: Thread | undefined) =>
    !x || x.last_reply_at !== t.last_reply_at || x.latest.length !== t.latest.length || x.latest[0]?.id !== t.latest[0]?.id
  if (had === null || !hold() || !page.threads.some((t, i) => had[i]?.id !== t.id || moved(t, had[i]))) {
    put(laid(page))
    return
  }
  const here = open()
  const its = page.threads.find((t) => t.id === here)
  put({
    threads: its ? had.map((t) => (t.id === here ? its : t)) : had,
    waiting: page,
    news: page.threads.some(
      (t) =>
        t.id !== here &&
        moved(
          t,
          had.find((x) => x.id === t.id),
        ),
    ),
    unread: page.unread,
  })
}

/** What waited, onto the list. */
export function takeWaiting(): void {
  if (held.waiting) put(laid(held.waiting))
}

let paging = false
export async function moreThreads(): Promise<void> {
  if (paging || !held.next) return
  paging = true
  try {
    const page = without(await api<ThreadPage>(`/threads?cursor=${encodeURIComponent(held.next)}`))
    const had = new Set((held.threads ?? []).map((t) => t.id))
    put({ threads: [...(held.threads ?? []), ...page.threads.filter((t) => !had.has(t.id))], next: page.next_cursor })
  } finally {
    paging = false
  }
}

/** One thread changed on the screen before the server has it. */
export function turnThread(id: string, how: (t: Thread) => Thread): void {
  if (held.threads) put({ threads: held.threads.map((t) => (t.id === id ? how(t) : t)) })
}

/** A thread, and the last answer of it that was on the screen. */
export type ReadTo = { id: string; last_reply_at: string }

/**
 * Read: off the count at once. All that is listed, or these, each up to the
 * answer that was shown: one that came since is still new, and the server is
 * told which was seen rather than asked for its last.
 */
export function markThreadsRead(seen: readonly ReadTo[] | 'all'): void {
  /* The list says a moment to the microsecond and a room to the millisecond. */
  const reaches = (t: Thread, s: ReadTo) => t.id === s.id && t.last_reply_at.slice(0, 23) <= s.last_reply_at.slice(0, 23)
  const read = (t: Thread) => t.unread > 0 && (seen === 'all' || seen.some((s) => reaches(t, s)))
  const n = (held.threads ?? []).filter(read).length
  put({
    threads: held.threads?.map((t) => (read(t) ? { ...t, unread: 0 } : t)) ?? null,
    unread: seen === 'all' ? 0 : Math.max(0, held.unread - n),
  })
  const newest = held.threads?.[0]?.last_reply_at
  if (seen === 'all' && !newest) return
  const said = seen === 'all' ? { all: true, up_to: newest } : { threads: seen.slice(0, 100) }
  /* Counted again after: what came while this was on its way is not read. */
  void api('/threads/read', { method: 'POST', body: JSON.stringify(said) })
    .then(count)
    .catch(() => {})
}

/** Out of the list at once, with the way back on the toast. */
export function unfollowThread(t: Thread, said: string): void {
  const at = held.threads?.findIndex((x) => x.id === t.id) ?? -1
  put({ threads: held.threads?.filter((x) => x.id !== t.id) ?? null, unread: Math.max(0, held.unread - (t.unread > 0 ? 1 : 0)) })
  leaving.add(t.id)
  const going = inTurn(() => api(`/messages/${t.id}/subscription`, { method: 'DELETE' })).then(
    () => {
      /* A page asked for before this has the thread in it: not taken. */
      if (leaving.delete(t.id)) asked++
    },
    () => {
      leaving.delete(t.id)
      return readThreads().catch(() => {})
    },
  )
  offerUndo(said, going, async () => {
    leaving.delete(t.id)
    if (at !== -1 && held.threads && !held.threads.some((x) => x.id === t.id)) {
      put({ threads: [...held.threads.slice(0, at), t, ...held.threads.slice(at)] })
    }
    await inTurn(() => api(`/messages/${t.id}/subscription`, { method: 'POST' }))
    await readThreads()
  })
}

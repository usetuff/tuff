import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { EventInDetail, EventInList, EventOccurrence } from '@tracker/shared-schema'
import { api } from './api.js'
import { onCalendar } from './calendar.js'
import { recall, remember } from './memory.js'
import { numbered } from './route.js'
import { time } from './words.js'
import { isoOf } from '../ui/tasks/timeline/scale.js'

/**
 * Events on a calendar.
 *
 * Read by the weeks a calendar shows, as its tasks are (`calendar.md`): each
 * week its own read, kept on the device once read, so a month opens on what
 * it showed last and the server's answer replaces it in place. A project's,
 * or the reader's own across every project (`/my/events`) for My Tasks.
 *
 * An event answers with the times it happens in the days asked for; each of
 * them is drawn on the reader's own days, with its time on their clock.
 */

export type { EventInDetail, EventInList }

/** One time an event is drawn: its days on the reader's calendar, and its time. */
export type Drawn = {
  event: EventInList
  occ: EventOccurrence
  /** The days it is on here, `YYYY-MM-DD`, both included. */
  first: string
  last: string
  /** Its start on the reader's clock, `19:30`; null all day. */
  time: string | null
  /** Itself among the event's times. */
  key: string
}

const clock = (at: Date) => time(at, { hour: '2-digit', page: true })

export function drawnOf(e: EventInList, o: EventOccurrence): Drawn | null {
  const key = `ev:${e.id}:${o.starts_at ?? o.starts_on}`
  if (o.starts_on && o.ends_on) return { event: e, occ: o, first: o.starts_on, last: o.ends_on, time: null, key }
  if (!o.starts_at || !o.ends_at) return null
  const a = new Date(o.starts_at)
  const b = new Date(o.ends_at)
  /* One that ends at midnight ends on the day before it. */
  const end = b > a && b.getHours() === 0 && b.getMinutes() === 0 ? new Date(b.getTime() - 1) : b
  const first = onCalendar(a)
  const last = onCalendar(end) < first ? first : onCalendar(end)
  return { event: e, occ: o, first, last, time: clock(a), key }
}

/** The times on the reader's clock, `19:30 – 20:30`, or the days of an all-day one. */
export function timesSaid(e: Pick<EventInList, 'all_day' | 'starts_at' | 'ends_at'>): string | null {
  if (e.all_day || !e.starts_at || !e.ends_at) return null
  return `${clock(new Date(e.starts_at))} – ${clock(new Date(e.ends_at))}`
}

/** Moved by whole days, keeping its times: what a carry on the calendar sends. */
export function movedBy(
  e: Pick<EventInList, 'all_day' | 'starts_at' | 'ends_at' | 'starts_on' | 'ends_on'>,
  days: number,
): Partial<EventInList> {
  if (e.all_day && e.starts_on && e.ends_on) {
    const on = (d: string) => {
      const [y, m, dd] = d.split('-').map(Number)
      return onCalendar(new Date(y!, m! - 1, dd! + days))
    }
    return { starts_on: on(e.starts_on), ends_on: on(e.ends_on) }
  }
  if (!e.starts_at || !e.ends_at) return {}
  /* By the reader's calendar days, so a carry across a change of clock
     keeps the clock time. */
  const shift = (iso: string) => {
    const d = new Date(iso)
    d.setDate(d.getDate() + days)
    return d.toISOString()
  }
  return { starts_at: shift(e.starts_at), ends_at: shift(e.ends_at) }
}

type Source = { projectId: string } | { mine: true }
const pathOf = (s: Source) => ('projectId' in s ? `/projects/${s.projectId}/events` : '/my/events')
const keyOf = (s: Source) => ('projectId' in s ? s.projectId : 'mine')
const weekKeyOf = (where: string, w: number) => `events:${where}:${isoOf(w)}`

/* A week's read in the air, and when each last landed: a calendar opened
   just after its weeks were read ahead takes that answer rather than
   asking the same question again. */
const inAir = new Map<string, Promise<EventInList[]>>()
const landed = new Map<string, number>()
/** How long a week read ahead counts as just read. */
const FRESH_MS = 10_000

/** One week's events, every page, kept — or, `sharing`, the read of it
    already going: never after a change, which a read begun before it misses.
    `fresh` is a read the calendar about to open takes as its own. */
function readEventWeek(source: Source, w: number, sharing = false, fresh = false): Promise<EventInList[]> {
  const key = weekKeyOf(keyOf(source), w)
  const going = sharing ? inAir.get(key) : undefined
  if (going) return going
  const read = (async () => {
    let all: EventInList[] = []
    let cursor: string | null = null
    do {
      const page: { events: EventInList[]; next_cursor: string | null } = await api(
        `${pathOf(source)}?from=${isoOf(w)}&to=${isoOf(w + 6)}&limit=500${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
      )
      all = [...all, ...page.events]
      cursor = page.next_cursor
    } while (cursor)
    for (const e of all) numbered([{ id: e.id, number: e.number, project_id: e.project_id }], e.project_id, 'event')
    if (fresh) landed.set(key, Date.now())
    return remember(key, all)
  })()
  inAir.set(key, read)
  void read
    .finally(() => {
      if (inAir.get(key) === read) inAir.delete(key)
    })
    .catch(() => {})
  return read
}

/**
 * The events of these weeks read ahead into the memory, for a calendar
 * about to open on them — on its button's hover and press — so the month
 * is drawn whole on its first frame. With `again`, every week not read in
 * the last few seconds; without, only those the memory has never held.
 */
export function eventsAhead(source: Source, weeks: readonly number[], again = true): Promise<unknown> {
  const where = keyOf(source)
  return Promise.all(
    weeks
      .filter((w) => (again ? Date.now() - (landed.get(weekKeyOf(where, w)) ?? 0) >= FRESH_MS : !recall(weekKeyOf(where, w))))
      .map((w) => readEventWeek(source, w, true, again).catch(() => null)),
  )
}

/**
 * The events on the weeks shown, read a week at a time and kept; what was
 * changed here laid over them until the server says otherwise.
 */
export function useCalendarEvents(source: Source | null, weeks: readonly number[], revision = 0, first: readonly number[] | null = null) {
  const where = source ? keyOf(source) : ''
  const weekKey = useCallback((w: number) => weekKeyOf(where, w), [where])
  const [byWeek, setByWeek] = useState<Map<number, EventInList[]>>(() => new Map())
  const [ready, setReady] = useState(false)
  /* What the screen changed and the server has not answered yet, by id —
     laid over every week's copy. `null` is deleted. */
  const [over, setOver] = useState<Map<string, EventInList | null>>(() => new Map())
  const shown = weeks.join()

  // biome-ignore lint/correctness/useExhaustiveDependencies: the source is said by its key
  const readWeek = useCallback(
    async (w: number, sharing = false): Promise<EventInList[]> => (source ? readEventWeek(source, w, sharing) : []),
    [where],
  )

  /* What each week showed last, before the paint. */
  // biome-ignore lint/correctness/useExhaustiveDependencies: on a change of the weeks shown or of the source
  useLayoutEffect(() => {
    setByWeek((was) => {
      const next = new Map(was)
      for (const w of weeks) {
        const kept = recall<EventInList[]>(weekKey(w))
        if (kept && !next.has(w)) next.set(w, kept)
      }
      return next
    })
  }, [shown, weekKey])
  /* Then the server's, in place; again whenever the project says something changed. */
  const read = useRef(new Set<string>())
  const firstRevision = useRef(revision)
  // biome-ignore lint/correctness/useExhaustiveDependencies: on a change of the weeks shown, of the source, or of what the project heard
  useEffect(() => {
    if (!source) return
    let live = true
    /* The weeks a month opens on, `first`, asked first and the rest once
       they are in: they are what its grid waits for. */
    const opening = new Set(first ?? [])
    const readIn = async (w: number) => {
      /* Read ahead a moment ago and laid in before the paint: not asked
         again on the visit's first look. A change heard asks again. */
      const just =
        revision === firstRevision.current && !read.current.has(weekKey(w)) && Date.now() - (landed.get(weekKey(w)) ?? 0) < FRESH_MS
      const got = just ? recall<EventInList[]>(weekKey(w)) : await readWeek(w, revision === firstRevision.current).catch(() => null)
      if (!got || !live) return
      read.current.add(weekKey(w))
      setByWeek((was) => new Map(was).set(w, got))
    }
    void Promise.all(weeks.filter((w) => opening.has(w)).map(readIn))
      .then(() => Promise.all(weeks.filter((w) => !opening.has(w)).map(readIn)))
      .then(() => {
        if (live) setReady(true)
      })
    return () => {
      live = false
    }
  }, [shown, weekKey, revision])

  /** Every event the weeks hold, by id, with what was changed here laid over it. */
  const events = useMemo(() => {
    const out = new Map<string, EventInList>()
    for (const w of weeks) {
      for (const e of byWeek.get(w) ?? []) {
        const had = out.get(e.id)
        /* The same event in two weeks' answers carries the times of each. */
        out.set(e.id, had ? { ...e, occurrences: [...had.occurrences, ...e.occurrences] } : e)
      }
    }
    for (const [id, e] of over) {
      if (e === null) out.delete(id)
      else if (out.has(id)) out.set(id, e)
    }
    return out
  }, [byWeek, over, weeks])

  /* The events as they are now, for a step taken back later: a closure
     from the render that moved one would carry it from where it was. */
  const now = useRef(events)
  now.current = events

  /** Each time each event is drawn, once. */
  const drawn = useMemo(() => {
    const seen = new Set<string>()
    const out: Drawn[] = []
    for (const e of events.values()) {
      for (const o of e.occurrences) {
        const d = drawnOf(e, o)
        if (!d || seen.has(d.key)) continue
        seen.add(d.key)
        out.push(d)
      }
    }
    return out.sort((a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : (a.time ?? '') < (b.time ?? '') ? -1 : 1))
  }, [events])

  /** The weeks read again, keeping what is shown until they land. */
  // biome-ignore lint/correctness/useExhaustiveDependencies: the weeks are said by their join
  const refresh = useCallback(async () => {
    const got = await Promise.all(weeks.map(async (w) => [w, await readWeek(w).catch(() => null)] as const))
    setByWeek((was) => {
      const next = new Map(was)
      for (const [w, list] of got) if (list) next.set(w, list)
      return next
    })
    setOver(new Map())
  }, [shown, readWeek])

  /** Laid over at once; `null` is gone. Read again from the server afterwards. */
  const lay = useCallback((id: string, e: EventInList | null) => setOver((was) => new Map(was).set(id, e)), [])

  /**
   * Moved by whole days, at once, keeping its times: one `PATCH`, and the
   * weeks read again once it lands. Answers whether it was written, so ⌘Z
   * is offered only for a move that happened.
   */
  const move = useCallback(
    async (id: string, days: number): Promise<boolean> => {
      const e = now.current.get(id)
      if (!e || days === 0) return false
      const sent = movedBy(e, days)
      const shift = (o: EventOccurrence): EventOccurrence => ({ ...o, ...(movedBy({ all_day: e.all_day, ...o }, days) as EventOccurrence) })
      lay(id, { ...e, ...sent, occurrences: e.occurrences.map(shift) })
      try {
        const { event } = await api<{ event: EventInDetail }>(`/events/${id}`, { method: 'PATCH', body: JSON.stringify(sent) })
        /* Kept as it is now: its window opened after the move reads this,
           and a copy from before it put the old days back on Save. */
        remember(`event:${id}`, event)
        await refresh()
        return true
      } catch {
        setOver((was) => {
          const next = new Map(was)
          next.delete(id)
          return next
        })
        return false
      }
    },
    [lay, refresh],
  )

  /** Gone at once; refused, it comes back. */
  const remove = useCallback(
    async (id: string): Promise<boolean> => {
      lay(id, null)
      try {
        await api(`/events/${id}`, { method: 'DELETE' })
        return true
      } catch {
        setOver((was) => {
          const next = new Map(was)
          next.delete(id)
          return next
        })
        return false
      }
    },
    [lay],
  )

  /** Put back — Undo — and read again. */
  const restore = useCallback(
    async (id: string) => {
      await api(`/events/${id}/restore`, { method: 'POST' }).catch(() => null)
      await refresh()
    },
    [refresh],
  )

  /** Whether a week's events are in — remembered or read. */
  const holds = useCallback((w: number) => byWeek.has(w), [byWeek])

  return { events, drawn, ready: ready || weeks.every((w) => byWeek.has(w)), holds, refresh, move, remove, restore, lay }
}
export type CalendarEvents = ReturnType<typeof useCalendarEvents>

/** One event whole, kept once read, for its window — `GET /api/events/:id`. */
export async function readEvent(id: string): Promise<EventInDetail> {
  const { event } = await api<{ event: EventInDetail }>(`/events/${id}`)
  numbered([{ id: event.id, number: event.number, project_id: event.project_id }], event.project_id, 'event')
  return remember(`event:${id}`, event)
}
export const keptEvent = (id: string) => recall<EventInDetail>(`event:${id}`)

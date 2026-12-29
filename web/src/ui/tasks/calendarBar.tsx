import { useCallback, useMemo, useRef, useState } from 'react'
import { monthStart, todayDay } from './timeline/scale.js'
import { WEEKS, gridOf, stepped, weekStartOf, type CalScale } from './calendar/month.js'
import { keepHere } from '../../data/device.js'

/** Where each calendar stood, per project or per My Tasks' tab, for
    coming back from a task: the month named in its head. For this visit
    only. */
const stood = new Map<string, number>()

/**
 * The weeks a month calendar shows the moment it opens: the six from the
 * week the month it stood on starts in — or this month's. What a screen
 * reads ahead of the press that opens it, so the month is drawn whole on
 * its first frame.
 */
export function firstWeeks(key: string, starts: number): number[] {
  const first = weekStartOf(monthStart(stood.get(key) ?? todayDay()), starts)
  return Array.from({ length: WEEKS }, (_, i) => first + 7 * i)
}

/** How far either way of today the month's run of weeks reaches, in days:
    about twelve months, the timeline's six doubled. Scrolling stops there. */
export const CAL_REACH = 371

/**
 * The calendar's scale and the days it is on.
 * Made once by the screen that draws it, read by the drawing and by the
 * read of its weeks, and set from the View panel and the month's head.
 * `key` is the project's id or My Tasks' own; `starts` the ISO day the
 * week starts on (`week.md`).
 *
 * The month is a run of weeks from `range.first` to `range.last` that is
 * scrolled, as Apple Calendar's: `grid` is the weeks drawn — those in view
 * and a screen either side, in steps of six — and `anchor` the month the
 * head names. The drawing scrolls; it tells this which six weeks are on
 * top (`setBlock`) and which month fills them (`setAnchor`, from the
 * scroll). ‹ › and Today ask the drawing to scroll, through `jump`, and
 * move the anchor themselves where nothing scrolls — a phone's list.
 */
/** How the calendar is drawn: a month's run of weeks, one week, or the
    days with something on them as a list. */
export type CalView = CalScale | 'agenda'

/** What the calendar shows: its tasks, its events, or both. */
export type CalShow = 'both' | 'tasks' | 'events'

/** How many weeks the agenda reads at first, before today and from it, and
    how many more each time a scroll nears an end. */
const AGENDA_BEFORE = 4
const AGENDA_AFTER = 8
const AGENDA_MORE = 6

export function useCalendar(key: string, starts: number, phone = false, firstShow: CalShow = 'both') {
  const kept = `calendar-scale:${key}`
  /* Kept on the device, per project: how somebody likes to read a plan is
     not a thing a link should change. */
  const [chosen, setChosen] = useState<CalView>(() => {
    try {
      const was = localStorage.getItem(kept)
      return was === 'week' || was === 'agenda' ? was : 'month'
    } catch {
      return 'month'
    }
  })
  const setScale = useCallback(
    (next: CalView) => {
      setChosen(next)
      try {
        keepHere(kept, next)
      } catch {
        /* Kept for this visit only. */
      }
    },
    [kept],
  )
  /* Tasks, events or both, kept on the device beside the scale — a way of
     looking, as the scale is. */
  const keptShow = `calendar-show:${key}`
  const [show, setShowState] = useState<CalShow>(() => {
    try {
      const was = localStorage.getItem(keptShow)
      /* What somebody chose stays chosen; nothing chosen is the calendar's
         own first answer — Events on a project's Calendar, both on My Tasks. */
      return was === 'tasks' || was === 'events' || was === 'both' ? was : firstShow
    } catch {
      return firstShow
    }
  })
  const setShow = useCallback(
    (next: CalShow) => {
      setShowState(next)
      try {
        keepHere(keptShow, next)
      } catch {
        /* Kept for this visit only. */
      }
    },
    [keptShow],
  )
  /* A phone reads the month as a list by day of its own: it has no week
     and no agenda. */
  const scale: CalView = phone ? 'month' : chosen
  const today = useMemo(() => todayDay(), [])
  /* The run of weeks: the first and the last a scroll reaches. */
  const range = useMemo(
    () => ({ first: weekStartOf(today - CAL_REACH, starts), last: weekStartOf(today + CAL_REACH, starts) }),
    [today, starts],
  )
  const count = (range.last - range.first) / 7 + 1
  /** A day's week, as its place in the run. */
  const indexOf = useCallback(
    (day: number) => Math.min(count - 1, Math.max(0, (weekStartOf(day, starts) - range.first) / 7)),
    [count, range.first, starts],
  )
  /** The place in the run a month starts on: its first day's week. */
  const monthIndex = useCallback((day: number) => indexOf(monthStart(day)), [indexOf])

  const [anchor, setAnchorState] = useState<number>(() => stood.get(key) ?? today)
  /* Which six weeks are on top of the view, in sixes: the window drawn is
     those and six either side, so it moves in whole steps of a screen. */
  const [block, setBlockState] = useState<number>(() => Math.floor(monthIndex(stood.get(key) ?? today) / WEEKS))
  const setBlock = useCallback((b: number) => setBlockState((was) => (was === b ? was : b)), [])
  /** The month named, from the scroll: nothing else moves. */
  const named = useCallback(
    (day: number) => {
      stood.set(key, day)
      setAnchorState((was) => (was === day ? was : day))
    },
    [key],
  )
  /** The month named and its weeks on top — where nothing scrolls to them. */
  const setAnchor = useCallback(
    (day: number) => {
      named(day)
      setBlock(Math.floor(monthIndex(day) / WEEKS))
    },
    [named, setBlock, monthIndex],
  )
  /** Set by the month's scroller while it is drawn: scroll to a day's month
      — or, by the agenda, to a day. */
  const jump = useRef<((day: number) => void) | null>(null)
  /** Set by the agenda: ‹ › there move a week from the first day in view. */
  const stepBy = useRef<((by: number) => void) | null>(null)
  /* The agenda's weeks, as places in the run: from a few before today, and
     more either way as its scroll nears an end. */
  const [agenda, setAgenda] = useState(() => ({ from: AGENDA_BEFORE, to: AGENDA_AFTER }))
  /** More of the agenda's weeks, past today's (`later`) or before it. */
  const more = useCallback(
    (later: boolean) =>
      setAgenda((was) => {
        const at = indexOf(today)
        const next = later
          ? { from: was.from, to: Math.min(count - 1 - at, was.to + AGENDA_MORE) }
          : { from: Math.min(at, was.from + AGENDA_MORE), to: was.to }
        return next.from === was.from && next.to === was.to ? was : next
      }),
    [indexOf, today, count],
  )
  /** The agenda's reach, to hold a day: grown until it does. */
  const reach = useCallback(
    (day: number) =>
      setAgenda((was) => {
        const at = indexOf(today)
        const want = indexOf(day) - at
        const next = { from: Math.max(was.from, -want), to: Math.max(was.to, want + 1) }
        return next.from === was.from && next.to === was.to ? was : next
      }),
    [indexOf, today],
  )

  /* The six weeks the month opens on, which a cold start waits for: the rest
     of the window is out of view and lands where nobody is looking. */
  const opening = useMemo(() => {
    if (scale !== 'month') return null
    const at = monthIndex(anchor)
    return Array.from({ length: Math.min(WEEKS, count - at) }, (_, i) => range.first + 7 * (at + i))
  }, [scale, anchor, monthIndex, count, range.first])
  const grid = useMemo(() => {
    if (scale === 'week') return gridOf(anchor, 'week', starts)
    if (scale === 'agenda') {
      const at = indexOf(today)
      const from = Math.max(0, at - agenda.from)
      const to = Math.min(count - 1, at + agenda.to)
      const weeks = Array.from({ length: to - from + 1 }, (_, i) => range.first + 7 * (from + i))
      return { from: weeks[0]!, to: weeks[weeks.length - 1]! + 6, weeks }
    }
    const from = Math.max(0, (block - 1) * WEEKS)
    const to = Math.min(count, (block + 2) * WEEKS)
    const weeks = Array.from({ length: to - from }, (_, i) => range.first + 7 * (from + i))
    return { from: weeks[0]!, to: weeks[weeks.length - 1]! + 6, weeks }
  }, [scale, anchor, starts, block, count, range.first, agenda, indexOf, today])
  /* The weeks either side of a week, read ahead so ‹ and › draw at once; a
     month's window already holds a screen either side. */
  const ahead = useMemo(() => {
    if (scale !== 'week') return []
    return [grid.from - 7, grid.from + 7]
  }, [scale, grid.from])
  const go = useCallback(
    (by: number) => {
      if (scale === 'agenda') {
        stepBy.current?.(by)
        return
      }
      const to = stepped(anchor, scale, by)
      if (scale === 'month' && jump.current) jump.current(to)
      else setAnchor(to)
    },
    [anchor, scale, setAnchor],
  )
  const toToday = useCallback(() => {
    if (scale !== 'week' && jump.current) jump.current(today)
    else setAnchor(today)
  }, [scale, setAnchor, today])
  return {
    scale,
    chosen,
    setScale,
    show,
    setShow,
    today,
    anchor,
    setAnchor,
    named,
    grid,
    opening,
    ahead,
    go,
    toToday,
    range,
    count,
    indexOf,
    monthIndex,
    setBlock,
    jump,
    stepBy,
    more,
    reach,
  }
}
export type Calendar = ReturnType<typeof useCalendar>

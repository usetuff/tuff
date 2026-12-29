import { peopleSent } from '../../data/sets.js'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { api, unlessOffline } from '../../data/api.js'
import { recall, remember } from '../../data/memory.js'
import { MAKE, monthName as nameOfMonth, weekday } from '../../data/words.js'
import { TIMELINE as W } from '../../words/timeline.js'
import { Resizer, WhoPick, useWidth, whoOf, writtenDay } from '../kit.jsx'
import { DatesMenu } from './datesMenu.jsx'
import { edgeHold } from './edgeHold.js'
import { underWay, workingAgent } from '../../data/agentWorking.js'
import { NewDialog } from '../New.jsx'
import { CreateButton } from '../Create.jsx'
import { Dot, markColor } from '../kit/marks.jsx'
import { Icon } from '../glyphs.jsx'
import { HOLD_MS, THRESHOLD, useCarrying } from '../useDrag.js'
import { datesInOrder } from '@tracker/shared-schema'
import { useWeek } from '../../data/week.js'
import { type List, type Task } from './model.jsx'
import { ViewPanel, type ViewProps } from './view.jsx'
import type { Timeline } from './timelineBar.jsx'
import type { TaskData } from './useTaskData.js'
import type { BoardMoves } from './useBoardMoves.js'
import {
  DAY_PX,
  REACH,
  arrowPath,
  clampMark,
  dateOf,
  datesFor,
  daysDrawn,
  endOf,
  isLate,
  isoOf,
  markOf,
  mondays,
  monthStarts,
  moved,
  nextMonth,
  startOf,
  todayDay,
  weekdayOf,
  type Grip,
  type Mark,
} from './timeline/scale.js'

/**
 * The tasks on a scale of days.
 *
 * Names in a column on the left, a band for each list in the board's order,
 * a bar for each task with a date, today in the middle. Bars and lines and
 * little else: the board's surfaces, no glass, every size a multiple of
 * four. Only the rows and the days that show are drawn, with a screen's
 * worth either side, and the arrows are one SVG over what is drawn.
 */

/** The heights and widths everything is laid out on. */
const HEADER = 48
/** A band's head: the List view's 44, under the block's four. */
const HEAD_H = 44
const BAND = 48
const ROW = 32
const BAR = 24
/** The names column, as it starts and as far as it goes either way. */
const NAMES = 360
const NAMES_LEAST = 200
const NAMES_MOST = 560
/** The timeline's ground: one block on the board column's ground, as one
    big column. */
const BODY = 'var(--lane)'
/** A band's block, a step darker on it, as the List view's band is on its
    page; and the panel its rows sit on, the list's own row ground, inset by
    four under the head — `listView.tsx`. */
/* Mixed in sRGB: in oklch two greys this close to neutral carry hues that
   are noise, and the mix took a pink one on the light theme. */
const HEAD = 'color-mix(in srgb, var(--ink) 4%, var(--lane))'
/** The block under the pointer on its head, a step darker, as the List's
    block darkens under its own (`[data-band-block]` in `theme.css`). */
/** Today: the line, its dot and its number in the ink — white on the dark
    theme, near-black on the light. It was the accent, and a blue line ran
    into the blue of every In Progress bar it crossed. */
const TODAY = 'var(--ink)'
const HEAD_LIT = 'color-mix(in srgb, var(--ink) 9%, var(--lane))'
const PANEL = 'var(--card)'
const INSET = 4
/** Between two bands, as between two of the List view's. */
const GAP = 12
/** The panel's corner, `--r-card` less the inset. */
const CORNER = 12
/** The bands inside the timeline's block, on every side. The block's
    corner is the bands' own sixteen, to sit with the sheet's twelve. */
const SIDE = 16
/** Saturday and Sunday: thin stripes at 45°, a pixel every eight, in the
    page's own hairline, so they read as quietly in the dark as the light. */
/* At half the day lines' strength: drawn as strong as them, the weekend
   read as a block of its own rather than days that are quieter. */
const HATCH = 'repeating-linear-gradient(135deg, color-mix(in srgb, var(--line) 50%, transparent) 0 1px, transparent 1px 8px)'
const DIAMOND = 12
/** How near an edge of the scale a carried bar starts it scrolling, and how fast. */
const EDGE = 48
const EDGE_SPEED = 12

type Row =
  | { kind: 'band'; list: List; count: number; top: number }
  /* Every task of the list, dated or not: one with no dates is an empty
     row on the scale, to draw its bar on. */
  | { kind: 'task'; task: Task; mark: Mark | null; list: List; top: number; first: boolean; last: boolean }

/** A band's block: where it starts and ends, and its panel of rows. */
type Block = { id: string; top: number; bottom: number; panel: { top: number; bottom: number } | null }

/** How a press on a row's empty days draws: a span (a row with no bar, or a
    start alone), a start up to the diamond, or nothing (a row with a bar). */
type Pen = 'span' | 'start'
function penOf(t: Task, day: number): Pen | null {
  const m = markOf(t)
  if (!m) return 'span'
  if (m.kind === 'diamond') return day < m.on ? 'start' : null
  if (t.starts_on && !t.due_on) return 'span'
  return null
}

/** Where the screen stood, per project, for coming back to it: the day in
    the middle and how far down. For this visit only. */
const stood = new Map<string, { day: number; top: number }>()

/** A strong ease-out, the house's own (`--ease-out`). */
const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)'
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/* How wide a title is, to say whether it fits inside its bar. One canvas,
   the page's own font. */
let pen: CanvasRenderingContext2D | null = null
function textWidth(text: string): number {
  if (!pen) {
    pen = document.createElement('canvas').getContext('2d')
    if (!pen) return text.length * 7
    const family = getComputedStyle(document.body).fontFamily || 'system-ui'
    pen.font = `500 13px ${family}`
  }
  return pen.measureText(text).width
}

/** A day with its weekday, as the label says it: *Mon 30 Nov*. */
function dayWithWeekday(on: string): string {
  return `${weekday(new Date(`${on}T12:00:00`))} ${writtenDay(on)}`
}

/** The words for a span of days while it is carried: *Mon 30 Nov → Wed 2 Dec*, the weekdays
    said too, since which days of the week a span covers is what a plan is checked against. */
function spanSaid(m: Mark): string {
  if (m.kind === 'diamond') return dayWithWeekday(isoOf(m.on))
  return m.from === m.to ? dayWithWeekday(isoOf(m.from)) : `${dayWithWeekday(isoOf(m.from))} → ${dayWithWeekday(isoOf(m.to))}`
}

export function TimelineView({
  projectId,
  projectKey,
  canWrite,
  tasks,
  lists,
  people,
  isShut,
  narrow,
  patch,
  undone,
  setOpen,
  revision,
  load,
  more,
  unread,
  taskWhat,
  canMake,
  timeline,
  byColumn,
  moveTo,
  answers,
}: {
  projectId: string
  projectKey: string
  canWrite: boolean
  canMake: boolean
  revision: number
  timeline: Timeline
  /** The View panel's answers, beside the scale — `ViewPanel`. */
  answers: ViewProps & { open: boolean }
} & Pick<
  TaskData,
  'tasks' | 'lists' | 'people' | 'isShut' | 'narrow' | 'patch' | 'setOpen' | 'load' | 'more' | 'unread' | 'taskWhat' | 'byColumn'
> &
  Pick<BoardMoves, 'undone' | 'moveTo'>) {
  const { scale, setScale, toToday } = timeline
  const px = DAY_PX[scale]
  /* How wide the names are, kept on the device per project and taken back
     to its first width by a double-click on its edge. */
  const { width: names, set: setNamesWidth } = useWidth(`timeline-names:${projectId}`, NAMES, NAMES_LEAST, NAMES_MOST)
  const setNames = (n: number) => setNamesWidth(Math.round(n / 4) * 4)
  const today = useMemo(() => todayDay(), [])
  /* The first day of the scale. Fixed for the life of the screen, so a day
     is always at the same place on it. */
  const origin = today - REACH
  const scaleWidth = (2 * REACH + 1) * px

  /* ----------------------------------------------------------- the rows */

  /* Which bands are folded, as one word: `isShut` is a new function on
     every render, and the rows are worked out again only when a fold, a
     list or a task changes — not on every frame of a scroll. */
  const folded = lists.map((l) => (isShut(l.id) ? '1' : '0')).join('')
  /* The handles' column, as wide as the longest one at three digits or
     more: TRA-99 under TRA-102 started its title four pixels further left,
     and the titles' edge was a broken line. Three digits at the least, so
     the width does not change as a project passes its hundredth task. */
  const handleWidth = useMemo(() => {
    let most = 0
    for (const list of byColumn.values()) for (const t of list) if (t.number > most) most = t.number
    const digits = Math.max(3, String(most).length)
    return Math.ceil(textWidth(`${projectKey}-${'8'.repeat(digits)}`) / 4) * 4
  }, [byColumn, projectKey])
  const rows = useMemo(() => {
    const out: Row[] = []
    let top = SIDE
    /* Every list a band, an empty one too, as the author's reference draws
       them; every task of it a row, dated or not — the board's own columns,
       so the View menu's whose, labels and order are the board's answers,
       and a task they leave out is not a row. */
    /* Each band the List view's block: its head on the block's ground, its
       rows on a lighter panel inset under it, a gap before the next. */
    const blocks: Block[] = []
    for (const l of lists) {
      const mine = byColumn.get(l.id) ?? []
      if (blocks.length) top += GAP
      const block: Block = { id: l.id, top, bottom: top + BAND, panel: null }
      out.push({ kind: 'band', list: l, count: mine.length, top })
      top += BAND
      if (folded[lists.indexOf(l)] !== '1') {
        const from = top
        mine.forEach((t, i) => {
          out.push({ kind: 'task', task: t, mark: markOf(t), list: l, top, first: i === 0, last: i === mine.length - 1 })
          top += ROW
        })
        /* Making a task is the + at the right of the band's head, as the
           List's; an empty band is its head alone. */
        if (mine.length) block.panel = { top: from, bottom: top }
      }
      top += INSET
      block.bottom = top
      blocks.push(block)
    }
    return { rows: out, height: top + SIDE, blocks }
  }, [byColumn, lists, folded])

  /* ------------------------------------------------- the window onto it */

  const scroller = useRef<HTMLDivElement | null>(null)
  const [view, setView] = useState({ left: 0, top: 0, width: 0, height: 0 })
  const frame = useRef(0)
  /* The day in the middle of the scale, kept as it is scrolled: what a
     change of scale and a return from a task come back to. Read from the
     scroll and not after a change of scale, when the browser has already
     cut the scroll short to the narrower scale. */
  const middleDay = useRef<number | null>(null)
  const scaleOf = useRef(px)
  /* Whether the rows are scrolled to their end: the block's foot is round
     only there. Above it the block goes on past the window's edge, and a
     round foot drawn at the edge said the work ended where it does not. */
  const [atFoot, setAtFoot] = useState(true)
  const read = useCallback(() => {
    const el = scroller.current
    if (!el) return
    setAtFoot(Math.ceil(el.scrollTop + el.clientHeight) >= el.scrollHeight - 2)
    if (el.clientWidth > names) middleDay.current = origin + (el.scrollLeft + (el.clientWidth - names) / 2) / scaleOf.current
    /* What is drawn moves in steps of a whole window, not a pixel: the
       scroll is the compositor's, and the screen is drawn again only when
       the drawn buffer — a window either side — would run out. */
    const stepX = Math.max(256, el.clientWidth - names)
    const stepY = Math.max(256, el.clientHeight)
    const left = Math.floor(el.scrollLeft / stepX) * stepX
    const top = Math.floor(el.scrollTop / stepY) * stepY
    setView((v) =>
      v.left === left && v.top === top && v.width === el.clientWidth && v.height === el.clientHeight
        ? v
        : { left, top, width: el.clientWidth, height: el.clientHeight },
    )
  }, [origin, names])
  /* The days the window shows whole, exactly — for the marks of bars off its
     edge. Read when a scroll comes to rest, not on every frame of it: the
     screen is not drawn again as it moves for a mark that is only wanted
     once it stops. */
  const [seen, setSeen] = useState<{ from: number; to: number } | null>(null)
  const rest = useRef(0)
  const settle = useCallback(() => {
    const el = scroller.current
    if (!el) return
    setAtFoot(Math.ceil(el.scrollTop + el.clientHeight) >= el.scrollHeight - 2)
    const from = origin + Math.ceil(el.scrollLeft / px)
    const to = origin + Math.floor((el.scrollLeft + el.clientWidth - names) / px) - 1
    setSeen((v) => (v && v.from === from && v.to === to ? v : { from, to }))
  }, [origin, px, names])
  useEffect(() => {
    settle()
  })
  const onScroll = useCallback(() => {
    window.clearTimeout(rest.current)
    rest.current = window.setTimeout(settle, 120)
    if (frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      read()
    })
  }, [read, settle])
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [read])

  /* Drawn whole: on a cold start nothing until the tasks and the lists are
     in, as the board waits; then the scale opens on what it showed last,
     or with today in the middle. */
  const ready = tasks !== null && (lists.length > 0 || tasks.length === 0)
  const placed = useRef(false)
  const centre = useCallback(
    (day: number, smooth = false) => {
      const el = scroller.current
      if (!el) return
      const left = (day - origin) * px + px / 2 - (el.clientWidth - names) / 2
      const far = Math.abs(left - el.scrollLeft) > 3 * el.clientWidth
      el.scrollTo({ left, behavior: smooth && !far && !reduced() ? 'smooth' : 'auto' })
    },
    [origin, px, names],
  )
  useLayoutEffect(() => {
    const el = scroller.current
    if (!ready || !el) return
    if (!placed.current) {
      placed.current = true
      scaleOf.current = px
      const was = stood.get(projectId)
      centre(was?.day ?? today)
      if (was) el.scrollTop = was.top
      read()
      return
    }
    /* Weeks to months and back: the day in the middle stays in the middle. */
    if (scaleOf.current !== px) {
      const middle = middleDay.current ?? today
      scaleOf.current = px
      centre(Math.floor(middle))
      read()
    }
  }, [ready, px, centre, today, projectId, read])
  toToday.current = () => centre(today, true)
  /* And where it stood is kept for coming back from a task. */
  useEffect(() => {
    const el = scroller.current
    return () => {
      if (!el || !placed.current || middleDay.current === null) return
      stood.set(projectId, { day: Math.floor(middleDay.current), top: el.scrollTop })
    }
  }, [projectId])

  /* The rows, and at least the window's height, so the weekends and
     today's line reach the foot of the screen under a short project. */
  const bodyHeight = Math.max(rows.height + 16, view.height - HEADER)
  const scaleView = Math.max(0, view.width - names)
  const days = daysDrawn(origin, view.left, scaleView, px)
  /* The days the window shows whole: a bar outside them has a mark at the edge. */
  const seenFrom = seen?.from ?? Number.NEGATIVE_INFINITY
  const seenTo = seen?.to ?? Number.POSITIVE_INFINITY
  const yFrom = view.top - view.height
  const yTo = view.top + 2 * view.height
  const drawn = rows.rows.filter((r) => r.top + (r.kind === 'band' ? BAND : ROW) >= yFrom && r.top <= yTo)

  /* ------------------------------------------------------ the arrows' data */

  const [pairs, setPairs] = useState<{ task_id: string; blocked_by: string }[]>(() => recall(`blocks:${projectId}`) ?? [])
  // biome-ignore lint/correctness/useExhaustiveDependencies: revision is the trigger: the pairs are read again when the project says something changed
  useEffect(() => {
    let live = true
    void (async () => {
      type Page = { pairs: { task_id: string; blocked_by: string }[]; next_cursor: string | null }
      let all: Page['pairs'] = []
      let cursor: string | null = null
      do {
        const page: Page = await api<Page>(`/projects/${projectId}/blocks${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`)
        if (!live) return
        all = [...all, ...page.pairs]
        cursor = page.next_cursor
      } while (cursor)
      setPairs(remember(`blocks:${projectId}`, all))
    })().catch(unlessOffline(() => {}))
    return () => {
      live = false
    }
  }, [projectId, revision])

  /* ------------------------------------------------------------ carrying */

  /** The bar being carried, where it would land now. */
  const [live, setLive] = useState<{ id: string; mark: Mark; grip: Grip } | null>(null)
  const [held, setHeld] = useState<string | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)
  /* The menu a right-click on a bar opens, where the hand is. */
  const [menu, setMenu] = useState<{ task: Task; x: number; y: number } | null>(null)
  /* Its one answer: the dates off, the task back to an empty row — the
     screen first, and ⌘Z puts them back as it does after a drag. */
  const clearDates = (t: Task) => {
    const before = { starts_on: t.starts_on ?? null, due_on: t.due_on ?? null }
    if (!before.starts_on && !before.due_on) return
    const none = { starts_on: null, due_on: null }
    undone.current.push({ kind: 'dates', id: t.id, ...before })
    void patch(t.id, none, none)
  }
  const closeMenu = useCallback(() => setMenu(null), [])
  /* The band whose head the pointer is on: its whole block answers. */
  const [litBand, setLitBand] = useState<string | null>(null)
  /** A band block's ground, lit under its head or not. */
  const ground = (id: string) => (litBand === id ? HEAD_LIT : HEAD)
  const carry = useRef<{
    task: Task
    mark: Mark
    grip: Grip
    x0: number
    y0: number
    left0: number
    pointer: number
    el: HTMLElement
    ready: boolean
    started: boolean
    lastX: number
    by: number
    timer: number | null
  } | null>(null)
  const edgeLoop = useRef(0)
  const atEdge = useRef(edgeHold())
  useCarrying(live !== null, live?.grip === 'start' || live?.grip === 'end' ? 'ew-resize' : 'grabbing')

  const markAt = (id: string, m: Mark) => (live?.id === id ? live.mark : m)

  const follow = useCallback(
    (clientX: number) => {
      const c = carry.current
      const el = scroller.current
      if (!c || !el) return
      c.lastX = clientX
      const travel = clientX - c.x0 + (el.scrollLeft - c.left0)
      const by = Math.round(travel / px)
      /* A body and a diamond follow the hand to the pixel, drawn at the day
         they would land on and carried the rest of the way; an end is
         pulled a day at a time. */
      const whole = c.grip === 'body' || c.grip === 'diamond'
      c.el.style.transform = whole ? `translateX(${travel - by * px}px)` : ''
      if (by !== c.by) {
        c.by = by
        /* Held inside the scale's reach. */
        setLive({ id: c.task.id, mark: clampMark(moved(c.mark, c.grip, by), c.grip, origin, origin + 2 * REACH), grip: c.grip })
      }
    },
    [px, origin],
  )

  /* The scale moves under a bar carried, or drawn, to its edge. */
  // biome-ignore lint/correctness/useExhaustiveDependencies: drawTo reads refs and px, which follow already names
  const edge = useCallback(() => {
    const c = carry.current?.started ? carry.current : null
    const d = pen.current?.started ? pen.current : null
    const el = scroller.current
    if ((!c && !d) || !el) {
      edgeLoop.current = 0
      return
    }
    const x = c ? c.lastX : d!.lastX
    const box = el.getBoundingClientRect()
    const left = box.left + names
    /* The scale's own edge, inside the scrollbar. */
    const right = box.left + el.clientWidth
    const near = x < left + EDGE ? -EDGE_SPEED : x > right - EDGE ? EDGE_SPEED : 0
    const step = atEdge.current(near, x)
    if (step) {
      el.scrollLeft += step
      if (c) follow(x)
      else drawTo(x)
    }
    edgeLoop.current = requestAnimationFrame(edge)
  }, [follow])

  const letGo = useCallback(
    (commit: boolean) => {
      const c = carry.current
      carry.current = null
      if (edgeLoop.current) cancelAnimationFrame(edgeLoop.current)
      edgeLoop.current = 0
      if (!c) return
      if (c.timer !== null) clearTimeout(c.timer)
      setHeld(null)
      if (!c.started) return
      const was = c.el.style.transform
      c.el.style.transform = ''
      const landed = clampMark(moved(c.mark, c.grip, c.by), c.grip, origin, origin + 2 * REACH)
      setLive(null)
      if (!commit) return
      /* What was left of the hand's travel, settled into the day in a
         short ease-out, not jumped. */
      const rest = Number(/translateX\((-?[\d.]+)px\)/.exec(was)?.[1] ?? 0)
      if (rest && !reduced())
        c.el.animate([{ transform: `translateX(${rest}px)` }, { transform: 'translateX(0)' }], { duration: 160, easing: EASE })
      const before = { starts_on: c.task.starts_on ?? null, due_on: c.task.due_on ?? null }
      const next = datesFor(c.task, landed)
      if (next.starts_on === before.starts_on && next.due_on === before.due_on) return
      /* One request with both dates, the screen first; ⌘Z puts both back
         with another — `docs/specs/many-at-once.md`. */
      undone.current.push({ kind: 'dates', id: c.task.id, ...before })
      void patch(c.task.id, next, next)
    },
    [patch, undone, origin],
  )

  const press = (e: React.PointerEvent<HTMLElement>, task: Task, mark: Mark) => {
    if (e.button !== 0 || carry.current) return
    const el = e.currentTarget
    const said = (e.target as HTMLElement).closest<HTMLElement>('[data-grip]')?.dataset.grip as Grip | undefined
    /* A diamond's own ends, the day's bar it shows under the pointer,
       stretch it; anywhere else on it moves its day. */
    const grip: Grip = said ?? (mark.kind === 'diamond' ? 'diamond' : 'body')
    const mouse = e.pointerType === 'mouse'
    /* Held from the press: an end is pressed four pixels from the bar's
       edge, and the first move past it would otherwise go to whatever is
       beside the bar. Nothing inside a bar is a button, so no click is
       lost — pressing one opens its task on the release, below. */
    el.setPointerCapture(e.pointerId)
    carry.current = {
      task,
      mark,
      grip,
      x0: e.clientX,
      y0: e.clientY,
      left0: scroller.current?.scrollLeft ?? 0,
      pointer: e.pointerId,
      el,
      ready: mouse && canWrite,
      started: false,
      lastX: e.clientX,
      by: 0,
      /* A finger holds before it carries, as on the board, and the bar
         shows its ends when the hold is answered. */
      timer:
        !mouse && canWrite
          ? window.setTimeout(() => {
              const c = carry.current
              if (!c) return
              c.ready = true
              c.timer = null
              setHeld(task.id)
              if (navigator.vibrate) navigator.vibrate(8)
            }, HOLD_MS)
          : null,
    }
  }
  const drag = (e: React.PointerEvent<HTMLElement>) => {
    const c = carry.current
    if (!c || e.pointerId !== c.pointer) return
    if (!c.started) {
      if (Math.hypot(e.clientX - c.x0, e.clientY - c.y0) < THRESHOLD) return
      /* Moved before the hold answered, or nothing to move with: not a carry. */
      if (!c.ready) {
        if (c.timer !== null) clearTimeout(c.timer)
        carry.current = null
        return
      }
      c.started = true
      setLive({ id: c.task.id, mark: c.mark, grip: c.grip })
      atEdge.current = edgeHold()
      edgeLoop.current = requestAnimationFrame(edge)
    }
    follow(e.clientX)
  }
  const release = (e: React.PointerEvent<HTMLElement>, task: Task) => {
    const c = carry.current
    if (!c || e.pointerId !== c.pointer) return
    /* A press that only brushed the bar opens the task, as a card's does;
       a hold that was answered and let go only showed the ends. */
    if (!c.started) {
      const answered = e.pointerType !== 'mouse' && c.ready && c.timer === null
      letGo(false)
      if (!answered) setOpen(task.id)
      return
    }
    letGo(true)
  }

  /* ------------------------------------------------------------ drawing */

  /** The band whose + Add task is open, by its list. */
  const [adding, setAdding] = useState<string | null>(null)

  /** The day under a point of the screen, or null over the names. */
  const dayAt = (x: number): number | null => {
    const el = scroller.current
    if (!el) return null
    const box = el.getBoundingClientRect()
    if (x < box.left + names) return null
    /* Held inside the scale's reach, as a carried bar is. */
    return Math.min(origin + 2 * REACH, Math.max(origin, origin + Math.floor((x - box.left - names + el.scrollLeft) / px)))
  }
  /** The empty day under the pointer, where a press would draw. */
  const [ghostAt, setGhostAt] = useState<{ id: string; day: number } | null>(null)
  /** The bar being drawn, as it would land now. */
  const [draft, setDraft] = useState<{ id: string; mark: Mark } | null>(null)
  const pen = useRef<{
    task: Task
    how: Pen
    from: number
    to: number
    x0: number
    y0: number
    lastX: number
    pointer: number
    el: HTMLElement
    touch: boolean
    ready: boolean
    started: boolean
    /* Pressed on the mark at the edge that says where the diamond is. */
    away: boolean
    timer: number | null
  } | null>(null)
  /** When the last drawing was let go: a browser may give that a click too. */
  const drewAt = useRef(Number.NEGATIVE_INFINITY)
  useCarrying(draft !== null, 'ew-resize')

  /* What a drawing would make: a span from the day pressed to the day
     under the hand, or a start up to the diamond — nothing while the hand
     is on the far side of where it began. */
  const drafted = (p: NonNullable<typeof pen.current>): Mark | null => {
    if (p.how === 'span') return { kind: 'bar', from: Math.min(p.from, p.to), to: Math.max(p.from, p.to) }
    const due = markOf(p.task)
    if (due?.kind !== 'diamond' || p.to < p.from) return null
    return { kind: 'bar', from: p.from, to: due.on }
  }
  function drawTo(x: number) {
    const p = pen.current
    if (!p) return
    p.lastX = x
    const day = dayAt(x)
    if (day === null || day === p.to) return
    p.to = day
    const m = drafted(p)
    setDraft(m ? { id: p.task.id, mark: m } : null)
  }
  /* A task's dates brought from off the window to its middle. */
  const toMark = (task: Task) => {
    const m = markOf(task)
    if (m && performance.now() - drewAt.current > 100) centre(Math.round((startOf(m) + endOf(m)) / 2), true)
  }
  const stopDrawing = () => {
    const p = pen.current
    pen.current = null
    if (p?.timer != null) clearTimeout(p.timer)
    if (edgeLoop.current && !carry.current) {
      cancelAnimationFrame(edgeLoop.current)
      edgeLoop.current = 0
    }
    setDraft(null)
    return p
  }
  /* What a row's empty days answer to: a press there draws, when the row
     has room for it — never on a row whose bar is already whole. */
  const onRow = (e: React.PointerEvent<HTMLElement>, task: Task): boolean =>
    canWrite && !(e.target as HTMLElement).closest('[data-bar], [data-timeline-name]')
  const rowHandlers = (task: Task) => ({
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || carry.current || pen.current || !onRow(e, task)) return
      const day = dayAt(e.clientX)
      if (day === null) return
      const how = penOf(task, day)
      if (!how) return
      const touch = e.pointerType !== 'mouse'
      e.currentTarget.setPointerCapture(e.pointerId)
      pen.current = {
        task,
        how,
        from: day,
        to: day,
        x0: e.clientX,
        y0: e.clientY,
        lastX: e.clientX,
        pointer: e.pointerId,
        el: e.currentTarget,
        touch,
        ready: !touch,
        started: false,
        away: Boolean((e.target as HTMLElement).closest('[data-away]')),
        /* A finger holds before it draws, as it does before it carries. */
        timer: touch
          ? window.setTimeout(() => {
              const p = pen.current
              if (!p) return
              p.ready = true
              p.timer = null
              setGhostAt({ id: task.id, day })
              if (navigator.vibrate) navigator.vibrate(8)
            }, HOLD_MS)
          : null,
      }
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const p = pen.current
      if (!p) {
        /* Under a mouse, the day a press would draw on, quietly. */
        if (e.pointerType !== 'mouse' || carry.current || !onRow(e, task) || (e.target as HTMLElement).closest('[data-away]')) {
          if (ghostAt) setGhostAt(null)
          return
        }
        const day = dayAt(e.clientX)
        const at = day !== null && penOf(task, day) ? { id: task.id, day } : null
        if (at?.id !== ghostAt?.id || at?.day !== ghostAt?.day) setGhostAt(at)
        return
      }
      if (e.pointerId !== p.pointer) return
      if (!p.started) {
        if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < THRESHOLD) return
        /* Moved before the hold answered: it was a scroll, not a drawing. */
        if (!p.ready) {
          stopDrawing()
          return
        }
        p.started = true
        setGhostAt(null)
        const m = drafted(p)
        setDraft(m ? { id: task.id, mark: m } : null)
        if (!edgeLoop.current) {
          atEdge.current = edgeHold()
          edgeLoop.current = requestAnimationFrame(edge)
        }
      }
      drawTo(e.clientX)
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      const p = pen.current
      if (!p || e.pointerId !== p.pointer) return
      const m = p.started ? drafted(p) : null
      stopDrawing()
      setGhostAt(null)
      const t = p.task
      const before = { starts_on: t.starts_on ?? null, due_on: t.due_on ?? null }
      let local: Partial<Task>
      let sent: Record<string, string | null>
      if (p.started) {
        drewAt.current = performance.now()
        if (!m || m.kind !== 'bar') return
        /* Drawn: both dates, one request. */
        sent = { starts_on: isoOf(m.from), due_on: isoOf(m.to) }
        local = sent
      } else {
        /* A press on the mark shows the dates and writes nothing, a start
           alone's too, whose empty days would take a due date. */
        if (p.away) {
          toMark(task)
          return
        }
        /* A press without a drag — a click, or a hold let go — is the day
           it is due, alone: a diamond. Not on a diamond's row, where only
           a drag toward it draws. A finger that never held drew nothing. */
        if (!p.ready || p.how !== 'span') return
        sent = { due_on: isoOf(p.from) }
        local = datesInOrder(before, { due_on: isoOf(p.from) })
      }
      undone.current.push({ kind: 'dates', id: t.id, ...before })
      void patch(t.id, local, sent)
    },
    onPointerCancel: () => {
      stopDrawing()
      setGhostAt(null)
    },
    onPointerLeave: (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType === 'mouse' && !pen.current && ghostAt?.id === task.id) setGhostAt(null)
    },
  })
  /* Escape lets go of a drawing, and nothing is written. */
  useEffect(() => {
    if (!draft) return
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      stopDrawing()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  /* A finger that held is drawing: its moves are not a scroll. */
  useEffect(() => {
    const touch = (e: TouchEvent) => {
      if (pen.current?.ready && pen.current.touch && e.cancelable) e.preventDefault()
    }
    window.addEventListener('touchmove', touch, { passive: false })
    return () => window.removeEventListener('touchmove', touch)
  }, [])

  /* A list's next page, as its band's end comes near — the board's own
     read by list. The rows arrive at the end of their band, under the
     pointer rather than above it. */
  useEffect(() => {
    for (const b of rows.blocks) if (b.bottom <= view.top + 2 * view.height && unread(b.id) > 0) void more(b.id)
  })

  /* ------------------------------------------------- moving a row, up or down */

  /*
   * A row carried by its name, up and down, as a card is carried on the
   * board: to another place in its band, or to another band — another list.
   * Let go, it is the board's own move (`moveTo`): the same splice, the same
   * `PATCH` with `list_id` and `after`, and ⌘Z the same way back. Only on the
   * names, and only up and down: the scale's drags are sideways, so the two
   * never meet. Where it would land is a line across the band.
   */
  const [lifted, setLifted] = useState<{ id: string; dy: number; spot: { column: string; index: number; y: number } | null } | null>(null)
  const lift = useRef<{
    task: Task
    x0: number
    y0: number
    top0: number
    pointer: number
    el: HTMLElement
    ready: boolean
    started: boolean
    timer: number | null
    lastY: number
  } | null>(null)
  /** A press that carried a row is not also a press that opens it. */
  const carried = useRef(false)
  const liftLoop = useRef(0)
  const atLiftEdge = useRef(edgeHold())
  useCarrying(lifted !== null)
  /** Where a row let go of at this height would land: which list, and how
      far down the rows that stay. */
  const spotAt = (clientY: number, id: string): { column: string; index: number; y: number } | null => {
    const el = scroller.current
    if (!el) return null
    const y = clientY - el.getBoundingClientRect().top + el.scrollTop - HEADER
    let band: Extract<Row, { kind: 'band' }> | null = null
    let index = 0
    for (const r of rows.rows) {
      if (r.kind === 'band') {
        if (r.top > y && band) break
        band = r
        index = 0
        continue
      }
      if (!band || r.top + ROW / 2 < y) {
        if (r.kind === 'task' && r.task.id !== id) index++
        continue
      }
      /* The first row of this band whose middle is under the pointer. */
      if (r.kind === 'task' && r.task.id === id) continue
      return { column: band.list.id, index, y: r.top }
    }
    if (!band) return null
    /* Past a band's last row, or on a folded band: its end, or its top. */
    if (isShut(band.list.id)) return { column: band.list.id, index: 0, y: band.top + BAND }
    return { column: band.list.id, index, y: band.top + BAND + index * ROW }
  }
  const liftTo = (clientY: number) => {
    const l = lift.current
    const el = scroller.current
    if (!l || !el) return
    l.lastY = clientY
    setLifted({ id: l.task.id, dy: clientY - l.y0 + (el.scrollTop - l.top0), spot: spotAt(clientY, l.task.id) })
  }
  const liftEdge = () => {
    const l = lift.current
    const el = scroller.current
    if (!l?.started || !el) {
      liftLoop.current = 0
      return
    }
    const box = el.getBoundingClientRect()
    const near = l.lastY < box.top + HEADER + EDGE ? -EDGE_SPEED : l.lastY > box.bottom - EDGE ? EDGE_SPEED : 0
    const step = atLiftEdge.current(near, l.lastY)
    if (step) {
      el.scrollTop += step
      liftTo(l.lastY)
    }
    liftLoop.current = requestAnimationFrame(liftEdge)
  }
  const putDown = (commit: boolean) => {
    const l = lift.current
    lift.current = null
    if (l?.timer != null) clearTimeout(l.timer)
    if (liftLoop.current) cancelAnimationFrame(liftLoop.current)
    liftLoop.current = 0
    const spot = lifted?.spot ?? null
    setLifted(null)
    if (!l?.started) return
    carried.current = true
    if (commit && spot) moveTo(l.task.id, { column: spot.column, index: spot.index })
  }
  const nameHandlers = (task: Task, _list: List) => ({
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      carried.current = false
      if (e.button !== 0 || !canWrite || lift.current) return
      const touch = e.pointerType !== 'mouse'
      lift.current = {
        task,
        x0: e.clientX,
        y0: e.clientY,
        top0: scroller.current?.scrollTop ?? 0,
        pointer: e.pointerId,
        el: e.currentTarget,
        ready: !touch,
        started: false,
        lastY: e.clientY,
        /* A finger holds first, as on the board. */
        timer: touch
          ? window.setTimeout(() => {
              const l = lift.current
              if (!l) return
              l.ready = true
              l.timer = null
              if (navigator.vibrate) navigator.vibrate(8)
            }, HOLD_MS)
          : null,
      }
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const l = lift.current
      if (!l || e.pointerId !== l.pointer) return
      if (!l.started) {
        const dx = Math.abs(e.clientX - l.x0)
        const dy = Math.abs(e.clientY - l.y0)
        if (Math.hypot(dx, dy) < THRESHOLD) return
        /* Sideways, or before a finger's hold: not a carry. */
        if (dx > dy || !l.ready) {
          putDown(false)
          return
        }
        l.started = true
        /* Held once it is a carry, not on the press: a press on the name
           still opens the task. */
        l.el.setPointerCapture(l.pointer)
        atLiftEdge.current = edgeHold()
        liftLoop.current = requestAnimationFrame(liftEdge)
      }
      liftTo(e.clientY)
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      if (lift.current && e.pointerId === lift.current.pointer) putDown(true)
    },
    onPointerCancel: () => putDown(false),
  })
  /* Escape puts a carried row back where it was. */
  useEffect(() => {
    if (!lifted) return
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      putDown(false)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  /* Escape puts it back. */
  useEffect(() => {
    if (!live) return
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      letGo(false)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [live, letGo])

  /* ---------------------------------------------------------------- draw */

  const rowOf = useMemo(() => {
    const m = new Map<string, { task: Task; mark: Mark; top: number }>()
    for (const r of rows.rows) if (r.kind === 'task' && r.mark) m.set(r.task.id, { task: r.task, mark: r.mark, top: r.top })
    return m
  }, [rows])

  /* Where a mark sits on the scale, in its own coordinates. */
  const xOf = (day: number) => (day - origin) * px
  const box = (m: Mark) =>
    m.kind === 'bar'
      ? { left: xOf(m.from), right: xOf(m.to) + px }
      : { left: xOf(m.on) + px / 2 - DIAMOND / 2 - 2, right: xOf(m.on) + px / 2 + DIAMOND / 2 + 2 }

  /* Each render, which is cheap: a project has tens of pairs, and the
     carried bar's own arrows follow it. */
  const arrows = (() => {
    const out: { key: string; d: string; late: boolean; lit: boolean; x0: number; x1: number; y0: number; y1: number }[] = []
    for (const p of pairs) {
      const waits = rowOf.get(p.task_id)
      const blocker = rowOf.get(p.blocked_by)
      if (!waits || !blocker) continue
      const bm = markAt(blocker.task.id, blocker.mark)
      const wm = markAt(waits.task.id, waits.mark)
      const x1 = box(bm).right
      const y1 = blocker.top + ROW / 2
      const x2 = box(wm).left
      const y2 = waits.top + ROW / 2
      out.push({
        key: `${p.blocked_by}>${p.task_id}`,
        d: arrowPath(x1, y1, x2, y2, ROW / 2),
        late: startOf(wm) < endOf(bm),
        lit: hovered === p.task_id || hovered === p.blocked_by,
        x0: Math.min(x1, x2 - 8),
        x1: Math.max(x1 + 8, x2),
        y0: Math.min(y1, y2),
        y1: Math.max(y1, y2),
      })
    }
    return out
  })()
  const sx0 = xOf(days.from)
  const sx1 = xOf(days.to + 1)
  const shownArrows = arrows.filter((a) => a.x1 >= sx0 && a.x0 <= sx1 && a.y1 >= yFrom && a.y0 <= yTo)

  const year = new Date().getFullYear()
  const monthName = (day: number) => {
    const d = new Date(day * 86_400_000)
    return nameOfMonth(d, 'long', { zone: 'UTC', year: d.getUTCFullYear() !== year })
  }

  /* The project's week: its first day and its weekend. */
  const week = useWeek(projectId)
  const off = (d: number) => week.weekend.includes(weekdayOf(d))
  const weekStarts = mondays(days.from, days.to, week.starts)
  const monthsDrawn = monthStarts(days.from, days.to)
  const dayList: number[] = []
  for (let d = days.from; d <= days.to; d++) dayList.push(d)

  /* The rows' own grid, drawn on each row so it scrolls with it and stays
     inside the panel: a hairline down every day (every Monday in Months),
     Saturday and Sunday hatched in Weeks, and a hairline over every row of
     a band but its first. Patterns, not an element a day. */
  const weekOf = (want: (weekday: number) => boolean, width: number) => {
    const stops: string[] = []
    for (let i = 0; i < 7; i++) {
      const on = want(weekdayOf(origin + i))
      stops.push(`${on ? '#000' : 'transparent'} ${i * px}px ${i * px + (width || px)}px`)
      if (width && width < px) stops.push(`transparent ${i * px + width}px ${(i + 1) * px}px`)
    }
    return `repeating-linear-gradient(90deg, ${stops.join(', ')})`
  }
  const dayLines =
    scale === 'weeks'
      ? `repeating-linear-gradient(90deg, var(--line) 0 1px, transparent 1px ${px}px)`
      : weekOf((w) => w === week.starts, 1).replaceAll('#000', 'var(--line)')
  const weekends = weekOf((w) => week.weekend.includes(w), 0)
  const grid = (top: number, first: boolean) => (
    <>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0"
        style={{
          left: names,
          width: scaleWidth,
          background: dayLines,
        }}
      />
      {/* The line over the row on the days, its own element so a lit row can
          let it go — with the name's `Rule`, one boundary across both halves. */}
      {!first && (
        <span
          aria-hidden
          data-row-rule
          className="pointer-events-none absolute top-0 h-px bg-line"
          style={{ left: names, width: scaleWidth }}
        />
      )}
      {scale === 'weeks' && (
        <div
          aria-hidden
          data-weekend={week.weekend.join(',')}
          className="pointer-events-none absolute inset-y-0"
          style={{
            left: names,
            width: scaleWidth,
            background: HATCH,
            backgroundPosition: `0 ${-top}px`,
            maskImage: weekends,
            WebkitMaskImage: weekends,
          }}
        />
      )}
    </>
  )
  /* A row's name on the panel, inside the block's four: the band's first
     and last rows round the panel's corners on the names' side. */
  const cell = (first: boolean, last: boolean): React.CSSProperties => ({
    left: SIDE + INSET,
    width: names - SIDE - INSET - 1,
    ...(first ? { borderTopLeftRadius: CORNER } : {}),
    ...(last ? { borderBottomLeftRadius: CORNER } : {}),
  })

  return (
    <div data-timeline className="-mb-6 flex min-h-0 flex-1 flex-col">
      {/* The new-task window, with the band's list chosen. */}
      <NewDialog open={adding !== null} what={taskWhat(adding ?? undefined)} onClose={() => setAdding(null)} onMade={load} />
      {/* A bar's right-click: its dates taken off, the board's menu's look. */}
      <DatesMenu
        at={menu}
        onClose={closeMenu}
        onClear={() => {
          if (menu) clearDates(menu.task)
        }}
      />
      <div className="flex min-h-0 flex-1">
        <div className="relative flex min-h-0 min-w-px flex-1 flex-col">
          <div
            ref={scroller}
            data-timeline-scroll
            onScroll={onScroll}
            className="relative min-h-0 flex-1 overflow-auto"
            style={{
              overscrollBehaviorX: 'contain',
              background: BODY,
              /* Four corners named, never a shorthand with a corner over it:
                 React clearing the corner took the shorthand's with it. */
              borderTopLeftRadius: 'var(--r-card)',
              borderTopRightRadius: 'var(--r-card)',
              borderBottomLeftRadius: atFoot ? 'var(--r-card)' : 0,
              borderBottomRightRadius: atFoot ? 'var(--r-card)' : 0,
            }}
          >
            {ready && (
              /* Clipped, not scrolled: a bar dated past the reach is cut at
               its edge rather than widening the scale. `clip` keeps the
               names and the head sticky, where `hidden` would not. */
              <div className="relative" style={{ width: names + scaleWidth, height: HEADER + bodyHeight, overflowX: 'clip' }}>
                {/* The scale's head, as the author's reference draws it: the
                  month's name over its first day, every day's number under
                  it — dimmer at the weekend — and today's with a dot. */}
                <div className="sticky top-0 z-[3]" style={{ height: HEADER, background: BODY, borderBottom: '1px solid var(--line)' }}>
                  {/* The names' corner of the head, a pixel short of it so the
                      head's line runs on under it to the left edge. */}
                  <div className="sticky left-0 z-[1]" style={{ width: names, height: HEADER - 1, background: BODY }} />
                  {scale === 'weeks' &&
                    dayList
                      .filter(off)
                      .map((d) => (
                        <span
                          key={`h${d}`}
                          aria-hidden
                          className="absolute bottom-0"
                          style={{ left: names + xOf(d), width: px, height: 24, background: HATCH }}
                        />
                      ))}
                  {/* Each month a box as wide as its days, its name sticky inside
                    it: held at the scale's left edge by the compositor while
                    the month goes by, and pushed out by the next one's, as a
                    sticky header is — nothing computed per frame. */}
                  {monthsDrawn.map((d) => (
                    <div
                      key={`m${d}`}
                      data-month={isoOf(d)}
                      className="pointer-events-none absolute top-1"
                      style={{ left: names + xOf(d), width: (nextMonth(d) - d) * px, height: 20 }}
                    >
                      <span
                        data-month-name
                        className="sticky inline-block whitespace-nowrap text-sm font-medium text-ink"
                        /* Its first letter over its first day's number: a
                           number is centred in its day, one digit about eight
                           wide, so twelve in at thirty-two — and four in Months,
                           where the numbers start at their week's edge. */
                        style={{
                          left: names,
                          lineHeight: '20px',
                          paddingLeft: scale === 'weeks' ? Math.max(4, Math.round((px - 8) / 8) * 4) : 4,
                        }}
                      >
                        {monthName(d)}
                      </span>
                    </div>
                  ))}
                  {(scale === 'weeks' ? dayList : weekStarts).map((d) => (
                    <span
                      key={`d${d}`}
                      data-today={d === today || undefined}
                      data-day-head={isoOf(d)}
                      data-off={off(d) || undefined}
                      className="absolute flex justify-center text-xs tabular-nums"
                      style={{
                        left: names + xOf(d),
                        top: 24,
                        width: scale === 'weeks' ? px : 7 * px,
                        height: 20,
                        justifyContent: scale === 'weeks' ? 'center' : 'flex-start',
                        paddingLeft: scale === 'weeks' ? 0 : 4,
                        color: d === today ? TODAY : off(d) ? 'var(--ink-3)' : 'var(--ink-2)',
                        fontWeight: d === today ? 600 : undefined,
                      }}
                    >
                      {dateOf(d)}
                      {d === today && (
                        <span
                          aria-hidden
                          className="absolute bottom-0 size-1 rounded-full"
                          style={{ background: TODAY, left: px / 2 - 2 }}
                        />
                      )}
                    </span>
                  ))}
                  {/* Today's dot, under its number in Months too, where the
                    numbers are the Mondays'. */}
                  {scale === 'months' && (
                    <span
                      aria-hidden
                      className="absolute size-1 rounded-full"
                      style={{ background: TODAY, left: names + xOf(today) + px / 2 - 2, top: 40 }}
                    />
                  )}
                </div>

                <div className="relative" style={{ height: bodyHeight }}>
                  {/* Behind the names, down the whole height: what scrolls under
                  them goes out of sight there, rows or not. */}
                  <div aria-hidden className="sticky left-0 z-[2]" style={{ width: names, height: bodyHeight, background: BODY }} />
                  {/* Each band the List view's block: its ground, and the
                      panel its rows sit on, inset under its head — held to the
                      window's width so their corners show at both ends. */}
                  {rows.blocks
                    .filter((b) => b.bottom >= yFrom && b.top <= yTo)
                    .map((b) => (
                      <div
                        key={`g${b.id}`}
                        aria-hidden
                        className="pointer-events-none absolute left-0"
                        style={{ top: b.top, height: b.bottom - b.top, width: names + scaleWidth }}
                      >
                        <div
                          data-band-ground
                          className="sticky h-full"
                          style={{
                            left: SIDE,
                            width: Math.max(0, view.width - 2 * SIDE),
                            borderRadius: 'var(--r-card)',
                            background: ground(b.id),
                          }}
                        >
                          {b.panel && (
                            <div
                              className="absolute"
                              style={{
                                left: INSET,
                                right: INSET,
                                top: b.panel.top - b.top,
                                height: b.panel.bottom - b.panel.top,
                                borderRadius: CORNER,
                                background: PANEL,
                              }}
                            />
                          )}
                        </div>
                        {/* And its names' half again, over what scrolls under
                            the names: the same block and panel, concentric —
                            the block's corner sixteen, the panel inset four
                            and its corner twelve — open to the right, where
                            the scale goes on. */}
                        <div
                          className="sticky z-[2] h-full"
                          style={{
                            marginTop: -(b.bottom - b.top),
                            left: SIDE,
                            width: names - SIDE,
                            borderTopLeftRadius: 'var(--r-card)',
                            borderBottomLeftRadius: 'var(--r-card)',
                            background: ground(b.id),
                          }}
                          data-band-ground
                        >
                          {b.panel && (
                            <div
                              className="absolute right-0"
                              style={{
                                left: INSET,
                                top: b.panel.top - b.top,
                                height: b.panel.bottom - b.panel.top,
                                borderTopLeftRadius: CORNER,
                                borderBottomLeftRadius: CORNER,
                                background: PANEL,
                                borderRight: '1px solid var(--line)',
                              }}
                            />
                          )}
                        </div>
                      </div>
                    ))}
                  {/* Today, one line from the head's dot to the foot, over the
                    bands' heads as over the rows. */}
                  <div
                    data-testid="timeline-today-line"
                    className="pointer-events-none absolute inset-y-0"
                    /* Centred on the day's middle, as the dot over it is: a pixel wide, so
                       half of it either side — whole device pixels on a
                       Retina screen. */
                    style={{ left: names + xOf(today) + px / 2 - 0.5, width: 1, background: TODAY }}
                  />
                  {/* The arrows, one drawing over what is drawn. */}
                  {shownArrows.length > 0 && (
                    <svg
                      data-arrows
                      aria-hidden
                      className="pointer-events-none absolute top-0 overflow-visible"
                      style={{ left: names, width: 1, height: 1 }}
                    >
                      <defs>
                        {(['quiet', 'late', 'lit'] as const).map((k) => (
                          <marker
                            key={k}
                            id={`tl-head-${k}`}
                            viewBox="0 0 8 8"
                            refX="7"
                            refY="4"
                            markerWidth="8"
                            markerHeight="8"
                            markerUnits="userSpaceOnUse"
                            orient="auto"
                          >
                            <path d="M0 0L8 4L0 8Z" fill={k === 'late' ? 'var(--danger)' : k === 'lit' ? 'var(--ink-2)' : 'var(--ink-3)'} />
                          </marker>
                        ))}
                      </defs>
                      {shownArrows.map((a) => (
                        <path
                          key={a.key}
                          data-arrow={a.key}
                          data-late={a.late || undefined}
                          d={a.d}
                          fill="none"
                          strokeWidth={1.5}
                          stroke={a.late ? 'var(--danger)' : a.lit ? 'var(--ink-2)' : 'var(--ink-3)'}
                          markerEnd={`url(#tl-head-${a.late ? 'late' : a.lit ? 'lit' : 'quiet'})`}
                          style={{ opacity: hovered && !a.lit ? 0.24 : 1 }}
                        />
                      ))}
                    </svg>
                  )}

                  {drawn.map((r) => {
                    if (r.kind === 'band')
                      return (
                        <Band
                          names={names}
                          key={`b${r.list.id}`}
                          id={r.list.id}
                          mark={<Dot icon={r.list.icon} color={r.list.color} />}
                          name={r.list.name}
                          count={r.count + unread(r.list.id)}
                          top={r.top}
                          shut={isShut(r.list.id)}
                          onFold={() => narrow(r.list.id, !isShut(r.list.id))}
                          onHover={(on) => setLitBand((was) => (on ? r.list.id : was === r.list.id ? null : was))}
                          width={names + scaleWidth}
                          shows={view.width}
                          plus={
                            canMake ? (
                              <CreateButton
                                label={MAKE.addTask}
                                variant="bare"
                                testId={`timeline-add-${r.list.id}`}
                                onClick={() => setAdding(r.list.id)}
                              />
                            ) : null
                          }
                        />
                      )
                    const colour = markColor(r.list.icon, r.list.color)
                    const ghost = ghostAt?.id === r.task.id && draft === null ? ghostAt.day : null
                    const drawing = draft?.id === r.task.id ? draft.mark : null
                    return (
                      <div
                        key={r.task.id}
                        data-timeline-row={r.task.id}
                        data-dateless={r.mark ? undefined : r.task.number}
                        data-lifted={lifted?.id === r.task.id || undefined}
                        {...rowHandlers(r.task)}
                        className="absolute left-0"
                        style={{
                          top: r.top,
                          height: ROW,
                          width: names + scaleWidth,
                          ...(lifted?.id === r.task.id
                            ? { transform: `translateY(${lifted.dy}px)`, zIndex: 4, opacity: 0.92, boxShadow: 'var(--card-shadow)' }
                            : {}),
                        }}
                      >
                        {grid(r.top, r.first)}
                        {/* A press opens the task, as a card's; not a button,
                            since the face inside it is one. */}
                        <div
                          role="button"
                          tabIndex={0}
                          data-timeline-name={r.task.number}
                          onClick={() => {
                            if (carried.current) carried.current = false
                            else setOpen(r.task.id)
                          }}
                          onKeyDown={(e) => {
                            if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return
                            e.preventDefault()
                            setOpen(r.task.id)
                          }}
                          className="sticky left-0 z-[2] flex h-full cursor-default items-center gap-2 pr-4 pl-4 text-left"
                          style={{ ...cell(r.first, r.last), touchAction: 'pan-x' }}
                          {...nameHandlers(r.task, r.list)}
                        >
                          {!r.first && <Rule />}
                          {answers.shows.id && (
                            <span className="shrink-0 text-sm tabular-nums text-ink-3" style={{ width: handleWidth }}>
                              {projectKey}-{r.task.number}
                            </span>
                          )}
                          <span
                            data-timeline-title
                            className="min-w-0 flex-1 truncate text-base"
                            style={{ color: r.task.completed_at ? 'var(--ink-3)' : 'var(--ink)' }}
                          >
                            {r.task.title}
                          </span>
                          {/* Who has it: the List row's own picker, in a slot
                              of its own so a title never moves when somebody
                              is picked. Its presses are its own — not a carry
                              of the row, not the task opening. */}
                          {answers.shows.who && (
                            <span
                              data-no-drag
                              data-timeline-who
                              className="relative flex h-5 w-8 shrink-0 items-center justify-end"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => e.stopPropagation()}
                              onKeyDown={(e) => e.stopPropagation()}
                            >
                              <WhoPick
                                people={people}
                                value={whoOf(r.task)}
                                said={r.task.title}
                                disabled={!canWrite}
                                task={r.task.id}
                                project={projectId}
                                working={workingAgent(r.task, underWay(r.list.icon), people)?.name ?? null}
                                onPick={(to) => void patch(r.task.id, { assignee_ids: to }, peopleSent(whoOf(r.task), to, projectId))}
                              />
                            </span>
                          )}
                        </div>
                        {/* Its dates, when they are off the window: a mark at that
                            edge, saying which way and on what day, that brings
                            the bar into view — the row would otherwise look
                            empty and refuse to be drawn on (it has its bar). */}
                        {r.mark && (endOf(r.mark) < seenFrom || startOf(r.mark) > seenTo) && (
                          <div
                            className="pointer-events-none sticky z-[1] h-full"
                            style={{ left: names, width: scaleView, marginTop: -ROW }}
                          >
                            <Away
                              side={endOf(r.mark) < seenFrom ? 'left' : 'right'}
                              day={endOf(r.mark) < seenFrom ? endOf(r.mark) : startOf(r.mark)}
                              today={today}
                              colour={colour}
                              onPress={() => toMark(r.task)}
                            />
                          </div>
                        )}
                        {/* The empty day a press would draw on, under the pointer. */}
                        {ghost !== null && (
                          <span
                            aria-hidden
                            data-testid="timeline-ghost"
                            className="pointer-events-none absolute"
                            style={{
                              left: names + xOf(ghost),
                              top: (ROW - BAR) / 2,
                              width: px,
                              height: BAR,
                              borderRadius: px >= 32 ? 8 : 4,
                              background: 'var(--hover)',
                            }}
                          />
                        )}
                        {/* The bar being drawn, in its list's colour. */}
                        {drawing && drawing.kind === 'bar' && (
                          <span
                            aria-hidden
                            data-testid="timeline-draft"
                            className="pointer-events-none absolute"
                            style={{
                              left: names + xOf(drawing.from),
                              top: (ROW - BAR) / 2,
                              width: (drawing.to - drawing.from + 1) * px,
                              height: BAR,
                              borderRadius: px >= 32 ? 8 : 4,
                              background: colour,
                              opacity: 0.64,
                            }}
                          />
                        )}
                        {r.mark && (
                          <Bar
                            task={r.task}
                            list={r.list}
                            mark={markAt(r.task.id, r.mark)}
                            x={(d) => names + xOf(d)}
                            px={px}
                            today={today}
                            carried={live?.id === r.task.id}
                            held={held === r.task.id}
                            canWrite={canWrite}
                            onPointerDown={(e) => press(e, r.task, r.mark!)}
                            onPointerMove={drag}
                            onPointerUp={(e) => release(e, r.task)}
                            onPointerCancel={() => letGo(false)}
                            onHover={(on) => setHovered(on ? r.task.id : null)}
                            onMenu={canWrite ? (e) => setMenu({ task: r.task, x: e.clientX, y: e.clientY }) : undefined}
                          />
                        )}
                        {live?.id === r.task.id && <Said mark={live.mark} x={(d) => names + xOf(d)} px={px} below={r.top < ROW} />}
                        {drawing && <Said mark={drawing} x={(d) => names + xOf(d)} px={px} below={r.top < ROW} />}
                      </div>
                    )
                  })}
                  {/* The panels' right ends, held to the window's edge: the
                      block's ground and the panel's corners over the rows'
                      lines and bars, so they end inside the panel's radius. */}
                  {rows.blocks
                    .filter((b) => b.panel && b.bottom >= yFrom && b.top <= yTo)
                    .map((b) => (
                      <div
                        key={`c${b.id}`}
                        aria-hidden
                        className="pointer-events-none absolute left-0 z-[1] flex justify-end"
                        style={{ top: b.panel!.top, height: b.panel!.bottom - b.panel!.top, width: names + scaleWidth }}
                      >
                        <div className="sticky right-0 h-full" style={{ width: SIDE + INSET + CORNER }}>
                          <div className="absolute inset-y-0 right-0" style={{ width: SIDE, background: BODY }} />
                          {/* The block's ground beside the panel, down to where the
                              block's own corner begins. */}
                          <div className="absolute top-0" style={{ right: SIDE, width: INSET, bottom: CORNER, background: ground(b.id) }} />
                          <div
                            className="absolute top-0"
                            style={{
                              right: SIDE + INSET,
                              width: CORNER,
                              height: CORNER,
                              background: `radial-gradient(circle at 0 100%, transparent ${CORNER - 0.5}px, ${ground(b.id)} ${CORNER}px)`,
                            }}
                          />
                          {/* The bottom corner, panel's and block's in one: the two
                              radii are concentric, so inside the panel's the rows
                              show, between the two the block's ground, and outside
                              the block's the timeline's — the block's corner was a
                              square of its ground here, over its own curve. */}
                          <div
                            className="absolute"
                            style={{
                              bottom: -INSET,
                              right: SIDE,
                              width: INSET + CORNER,
                              height: INSET + CORNER,
                              background: `radial-gradient(circle at 0 0, transparent ${CORNER - 0.5}px, ${ground(b.id)} ${CORNER}px, ${ground(b.id)} ${CORNER + INSET - 0.5}px, ${BODY} ${CORNER + INSET}px)`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  {/* Where a carried row would land. */}
                  {lifted?.spot && (
                    <div
                      aria-hidden
                      data-testid="timeline-drop-line"
                      className="pointer-events-none absolute left-0 z-[5]"
                      style={{ top: lifted.spot.y - 1, height: 2, width: names + scaleWidth }}
                    >
                      <div className="sticky left-0 h-full" style={{ width: view.width, background: 'var(--accent)' }} />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
          {/* The names column's edge: dragged to widen or narrow it, a
            double-click to put it back. Over the scroller, not in it, so it
            does not travel with the scale. */}
          <div aria-hidden={false} className="pointer-events-none absolute top-0 bottom-0 left-0" style={{ width: names }}>
            <div className="pointer-events-auto absolute inset-y-0 right-0 w-0">
              <Resizer
                width={names}
                onChange={setNames}
                onReset={() => setNamesWidth(NAMES)}
                min={NAMES_LEAST}
                max={NAMES_MOST}
                label={W.namesWidth}
              />
            </div>
          </div>
        </div>
        {/* The board's View panel, beside the scale as beside the board. */}
        <ViewPanel {...answers} scale={{ value: scale, onPick: setScale }} onToday={() => toToday.current()} />
      </div>
    </div>
  )
}

/** A band's head: the list's mark, its name, how many tasks it holds, and
    the fold — the same fold as the board's narrowed column. */
function Band({
  names,
  id,
  mark,
  name,
  count,
  top,
  shut,
  onFold,
  onHover,
  width,
  shows,
  plus,
}: {
  names: number
  id: string
  mark?: React.ReactNode
  name: string
  count: number
  top: number
  shut: boolean
  onFold: () => void
  /** The pointer on the head or off it — a mouse's only, as the List's. */
  onHover: (on: boolean) => void
  width: number
  /** How wide the scale's window is: the + stands at its right edge. */
  shows: number
  /** Making a task in this list: the List's + at the right of its head. */
  plus: React.ReactNode
}) {
  return (
    <div data-band={id} className="absolute left-0" style={{ top, height: BAND, width }}>
      <button
        type="button"
        aria-expanded={!shut}
        aria-label={shut ? W.unfold(name) : W.fold(name)}
        onClick={onFold}
        onPointerEnter={(e) => e.pointerType === 'mouse' && onHover(true)}
        onPointerLeave={() => onHover(false)}
        /* The List's head: four into the block, forty-four tall, sixteen
           to the chevron — over the block's ground drawn behind the names. */
        className="sticky z-[2] flex items-center gap-2 pr-4 pl-4 text-left"
        style={{ left: SIDE + INSET, marginTop: INSET, height: HEAD_H, width: names - SIDE - INSET }}
      >
        <span
          className="flex shrink-0 text-ink-3 transition-transform duration-150"
          style={{ transform: shut ? 'rotate(0deg)' : 'rotate(90deg)', transitionTimingFunction: EASE }}
        >
          <Icon name="chevR" size={16} />
        </span>
        {mark}
        <span className="min-w-0 truncate text-base font-medium text-ink">{name}</span>
        <span className="shrink-0 text-base tabular-nums text-ink-3">{count}</span>
      </button>
      {/* The +, at the right of the block as the window shows it — the
          List's own, where its head's ends. Held to the window, as the
          block's corners are, so it stays at the edge as the scale scrolls. */}
      {plus && (
        <div className="pointer-events-none sticky left-0 z-[2] h-0" style={{ width: shows, marginTop: -(INSET + HEAD_H) }}>
          <div className="pointer-events-auto absolute flex items-center" style={{ right: SIDE + INSET + 12, top: INSET, height: HEAD_H }}>
            {plus}
          </div>
        </div>
      )}
    </div>
  )
}

/** A task on the scale: a bar from its start to its due date, or a diamond
    on the day it is due. */
function Bar({
  task,
  list,
  mark,
  x,
  px,
  today,
  carried,
  held,
  canWrite,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onHover,
  onMenu,
}: {
  task: Task
  list: List
  mark: Mark
  x: (day: number) => number
  px: number
  today: number
  carried: boolean
  held: boolean
  canWrite: boolean
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void
  onPointerMove: (e: React.PointerEvent<HTMLElement>) => void
  onPointerUp: (e: React.PointerEvent<HTMLElement>) => void
  onPointerCancel: () => void
  onHover: (on: boolean) => void
  /** A right-click on it: the menu with its dates' one answer. */
  onMenu?: ((e: React.MouseEvent<HTMLElement>) => void) | undefined
}) {
  const finished = !!task.completed_at || list.finishes
  const late = isLate(task.due_on, today, finished)
  /* A solid bar in the list's own colour, finished work too — Done is its
     green — with the title in the ink that reads on it. */
  const colour = markColor(list.icon, list.color)
  const ink = inkOn(list.color)
  const handlers = {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onPointerEnter: () => onHover(true),
    onPointerLeave: () => onHover(false),
    onContextMenu: (e: React.MouseEvent<HTMLElement>) => {
      if (!onMenu) return
      e.preventDefault()
      onMenu(e)
    },
  }
  const said =
    mark.kind === 'diamond'
      ? W.dueOnly(task.title, writtenDay(isoOf(mark.on)))
      : task.due_on
        ? W.span(task.title, writtenDay(isoOf(mark.from)), writtenDay(isoOf(mark.to)))
        : W.startOnly(task.title, writtenDay(isoOf(mark.from)))
  if (mark.kind === 'diamond') {
    const mid = x(mark.on) + px / 2
    /* In Weeks a day is wide enough to be a bar with two ends: under the
       pointer the diamond opens into its day's bar, and its ends stretch it
       into a span (`timeline.md`, "Moving a bar"). In Months a day is eight
       pixels, and the diamond only moves. */
    const opens = canWrite && px >= 32
    const box = opens ? { left: x(mark.on), width: px } : { left: mid - 12, width: 24 }
    const after = box.left + box.width
    return (
      <>
        {/* The same element as a bar's, in the same place, so a diamond
            stretched into a bar mid-carry keeps the pointer it holds. */}
        <div
          data-bar={task.id}
          data-kind="diamond"
          data-opens={opens || undefined}
          data-carried={carried || undefined}
          data-held={held || undefined}
          data-late={late || undefined}
          role="button"
          aria-label={said}
          {...handlers}
          className="absolute flex items-center justify-center"
          style={{
            ...box,
            top: (ROW - BAR) / 2,
            height: BAR,
            touchAction: 'none',
            cursor: canWrite ? (carried ? 'grabbing' : 'grab') : 'pointer',
            zIndex: carried ? 1 : undefined,
          }}
        >
          {opens && (
            <span
              data-diamond-day
              aria-hidden
              className="absolute inset-0"
              style={{ borderRadius: radiusOf(px), background: colour, ['--day-shown' as string]: finished ? 0.64 : 1 }}
            >
              <Grip side="start" colour={inkOn(colour)} />
              <Grip side="end" colour={inkOn(colour)} />
            </span>
          )}
          <span
            data-diamond-mark
            className="pointer-events-none block"
            style={{
              width: DIAMOND,
              height: DIAMOND,
              borderRadius: 2,
              transform: 'rotate(45deg)',
              background: colour,
              ['--mark-shown' as string]: finished ? 0.64 : 1,
              boxShadow: carried ? '0 4px 12px rgb(0 0 0 / 0.16)' : undefined,
            }}
          />
        </div>
        <Beside left={after + 8} finished={finished}>
          {task.title}
        </Beside>
      </>
    )
  }
  const left = x(mark.from)
  const width = (mark.to - mark.from + 1) * px
  const inside = textWidth(task.title) + 24 <= width
  const ends = width >= 32 ? 'both' : width >= 16 ? 'end' : 'none'
  const radius = radiusOf(px)
  return (
    <>
      <div
        data-bar={task.id}
        data-kind="bar"
        data-carried={carried || undefined}
        data-held={held || undefined}
        data-late={late || undefined}
        data-from={isoOf(mark.from)}
        data-to={isoOf(mark.to)}
        role="button"
        aria-label={said}
        {...handlers}
        className="absolute flex items-center overflow-hidden"
        style={{
          left,
          top: (ROW - BAR) / 2,
          width,
          height: BAR,
          borderRadius: radius,
          background: colour,
          boxShadow: carried ? '0 4px 12px rgb(0 0 0 / 0.16)' : undefined,
          touchAction: 'none',
          cursor: canWrite ? (carried ? 'grabbing' : 'grab') : 'pointer',
          zIndex: carried ? 1 : undefined,
        }}
      >
        {inside && (
          <span className="pointer-events-none flex min-w-0 items-center gap-1 px-3 text-sm font-medium" style={{ color: ink }}>
            {/* Finished: a tick before the title, the bar still its colour. */}
            {finished && <Icon name="check" size={12} />}
            <span className="min-w-0 truncate">{task.title}</span>
          </span>
        )}

        {canWrite && ends === 'both' && <Grip side="start" colour={ink} />}
        {canWrite && ends !== 'none' && <Grip side="end" colour={ink} />}
      </div>
      {/* Due and not done: the calendar a card's due chip turns to, just
          after the bar's end, before a title drawn beside it. */}
      {!inside && (
        <Beside left={left + width + 8} finished={finished}>
          {task.title}
        </Beside>
      )}
    </>
  )
}

/** The List view's hairline between two rows, after the row's padding. */
function Rule() {
  return <span aria-hidden data-row-rule className="pointer-events-none absolute top-0 right-0 h-px bg-line" style={{ left: 16 }} />
}

/** A bar's corner: eight on a day of thirty-two, four on a narrower one. */
const radiusOf = (px: number) => (px >= 32 ? 8 : 4)

/** A task's dates off the window's edge: which way, and the day nearest,
    pressed to bring the bar into the middle. A quiet pill in the list's
    colour, so it reads as that bar's and not as a control of the row. It
    covers days of the row, so a mouse pressed on it and dragged draws there
    as anywhere, and a day within the scale's reach has no year: `2 Jan` in
    December is the next one, and with its year it covered three days more. */
function Away({
  side,
  day,
  today,
  colour,
  onPress,
}: {
  side: 'left' | 'right'
  day: number
  today: number
  colour: string
  onPress: () => void
}) {
  const full = writtenDay(isoOf(day))
  const said = Math.abs(day - today) <= REACH ? writtenDay(isoOf(day), false) : full
  return (
    <button
      type="button"
      data-away={side}
      aria-label={W.showDates(full)}
      title={W.showDates(full)}
      onPointerDown={(e) => {
        if (e.pointerType !== 'mouse') e.stopPropagation()
      }}
      onClick={(e) => {
        e.stopPropagation()
        onPress()
      }}
      className="pointer-events-auto absolute flex h-6 items-center gap-1 rounded-full px-2 text-sm tabular-nums text-ink-2 transition-[filter] mouse:hover:brightness-95"
      style={{
        top: (ROW - 24) / 2,
        [side]: 8,
        background: `color-mix(in srgb, ${colour} 20%, var(--tl-ground))`,
      }}
    >
      {side === 'left' && <Icon name="chevL" size={12} />}
      {said}
      {side === 'right' && <Icon name="chevR" size={12} />}
    </button>
  )
}

/**
 * A title drawn beside its bar, outlined in its row's own ground so that a
 * day's line or today's, running under it, does not cut through the
 * letters. The ground is `--tl-ground`, which the row's hover changes
 * (`theme.css`).
 */
function Beside({ left, finished, children }: { left: number; finished: boolean; children: React.ReactNode }) {
  return (
    <span
      data-beside
      className="pointer-events-none absolute truncate text-sm"
      style={{
        left,
        top: 0,
        lineHeight: `${ROW}px`,
        maxWidth: 320,
        color: finished ? 'var(--ink-3)' : 'var(--ink-2)',
        WebkitTextStroke: '3px var(--tl-ground)',
        paintOrder: 'stroke fill',
      }}
    >
      {children}
    </span>
  )
}

/** The ink that reads on a list's colour: dark on yellow and orange, white
    on the rest — in both themes, since a tint is as bright in either. */
function inkOn(color: string | null | undefined): string {
  return color === 'yellow' || color === 'orange' ? 'rgb(0 0 0 / 0.84)' : '#ffffff'
}

/** An end of a bar, shown as a handle under the pointer (`theme.css`). */
function Grip({ side, colour }: { side: 'start' | 'end'; colour: string }) {
  return (
    <span
      data-grip={side}
      className="absolute inset-y-0 flex w-2 items-center justify-center"
      style={{ [side === 'start' ? 'left' : 'right']: 0, cursor: 'ew-resize' }}
    >
      <span
        data-grip-mark
        className="block h-3 w-1 rounded-full"
        style={{ background: `color-mix(in srgb, ${colour} 72%, transparent)` }}
      />
    </span>
  )
}

/** The days a carried bar would land on, over it. */
function Said({ mark, x, px, below }: { mark: Mark; x: (day: number) => number; px: number; below: boolean }) {
  const from = mark.kind === 'bar' ? mark.from : mark.on
  const to = mark.kind === 'bar' ? mark.to : mark.on
  const mid = (x(from) + x(to) + px) / 2
  return (
    <span
      data-testid="timeline-said"
      className="pointer-events-none absolute z-[5] flex h-6 items-center whitespace-nowrap rounded-[var(--r-row)] px-2 text-sm font-medium tabular-nums"
      style={{
        left: mid,
        top: below ? ROW : -4,
        transform: below ? 'translateX(-50%)' : 'translate(-50%, -100%)',
        background: 'var(--ink)',
        color: 'var(--surface)',
      }}
    >
      {spanSaid(mark)}
    </span>
  )
}

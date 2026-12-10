import { useEffect, useState } from 'react'
import type { TimeLogEntry, TimeLogPage } from '@tracker/shared-schema'
import { fullDay } from '../data/words.js'
import { TIME_LOG as W } from '../words/timeLog.js'
import { api } from '../data/api.js'
import { ahead, known } from '../data/ahead.js'
import { asHours, today } from '../data/hours.js'
import { numbered, TIME_RANGES, type TimeSpan } from '../data/route.js'
import { rangeOf, stretchOf, timeLogPath } from '../data/timeLog.js'
import { useWeek, weekIn } from '../data/week.js'
import { Avatar, DateButton, Empty, Hairline, PageTitle, Panel, Select, Toolbar, quietLook, useWide } from './kit.jsx'

/**
 * A project's time log.
 *
 * Who logged how much, on which tasks, in a stretch of days: a page under
 * the project's settings, its days and its person in the address. Nothing
 * is changed here; an entry is changed where it was written, on its task.
 */
type Page = TimeLogPage
type Entry = TimeLogEntry

/** The first page of This month, asked while the pointer is on the door. */
export function warmTimeLog(projectId: string): void {
  void ahead(timeLogPath(projectId, stretchOf({}, today(), weekIn(projectId).starts))).catch(() => {})
}

const RANGE_SAID: Record<(typeof TIME_RANGES)[number], string> = {
  'this-week': W.thisWeek,
  'last-week': W.lastWeek,
  'this-month': W.thisMonth,
  'last-month': W.lastMonth,
  custom: W.custom,
}

/** A day's heading: "Thursday 3 December", the year only when it is not this one. */
function dayHead(on: string): string {
  const [y, m, d] = on.split('-').map(Number) as [number, number, number]
  const day = new Date(y, m - 1, d)
  return fullDay(day, { year: y !== new Date().getFullYear() })
}

export function TimeLog({
  project,
  span,
  onSpan,
  onBack,
  onOpenTask,
}: {
  project: { id: string; key?: string | null | undefined }
  span: TimeSpan
  /** A new narrowing, said whole: a step in the history. */
  onSpan: (next: TimeSpan) => void
  onBack: () => void
  onOpenTask: (id: string) => void
}) {
  const week = useWeek(project.id)
  const wide = useWide()
  const stretch = stretchOf(span, today(), week.starts)
  const range = rangeOf(span)
  const who = span.who
  const path = timeLogPath(project.id, stretch, who)

  /*
   * What is on the screen and which question it answers. Another stretch
   * keeps the numbers it had until its answer replaces them — or starts
   * from the last answer to that stretch — so the page never goes blank
   * between two of them.
   */
  const [shown, setShown] = useState<{ path: string; page: Page } | null>(() => {
    const k = known<Page>(path)
    return k ? { path, page: k } : null
  })
  /* Up to four hundred milliseconds for the first answer before the page
     draws at all: a page that fills a moment later moves under the reader. */
  const [waited, setWaited] = useState(false)
  const [older, setOlder] = useState<{ path: string; entries: Entry[]; next: string | null } | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setWaited(true), 400)
    return () => clearTimeout(t)
  }, [])

  useEffect(() => {
    let live = true
    const k = known<Page>(path)
    if (k) setShown({ path, page: k })
    ahead<Page>(path)
      .then((page) => {
        if (!live) return
        numbered(
          page.entries.filter((e) => e.task_id && e.task_number).map((e) => ({ id: e.task_id!, number: e.task_number! })),
          project.id,
          'task',
        )
        setShown({ path, page })
        setFailed(false)
      })
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [path, project.id])

  const title = (
    <Toolbar>
      <span className="mr-auto flex min-w-px items-center gap-3">
        <PageTitle>
          <button
            type="button"
            data-testid="time-log-back"
            onClick={onBack}
            className="transition-colors hover:text-[var(--ink)]"
            style={{ color: 'var(--ink-3)' }}
          >
            {W.back}
          </button>
          <span aria-hidden className="text-ink-3">
            {' / '}
          </span>
          {W.title}
        </PageTitle>
      </span>
    </Toolbar>
  )

  if (!shown && !waited && !failed) return title

  const mine = older && shown && older.path === shown.path ? older : null
  const rows = shown ? [...shown.page.entries, ...(mine?.entries ?? [])] : []
  const next = mine ? mine.next : (shown?.page.next_cursor ?? null)
  const people = shown?.page.people ?? []
  const total = shown?.page.minutes ?? 0
  const whose = who ? people.find((p) => p.actor_id === who) : undefined

  const showMore = async () => {
    if (!next || !shown || busy) return
    setBusy(true)
    try {
      const at = shown.path
      const page = await api<Page>(`${at}&cursor=${encodeURIComponent(next)}`)
      numbered(
        page.entries.filter((e) => e.task_id && e.task_number).map((e) => ({ id: e.task_id!, number: e.task_number! })),
        project.id,
        'task',
      )
      setOlder((was) => ({
        path: at,
        entries: [...(was && was.path === at ? was.entries : []), ...page.entries],
        next: page.next_cursor ?? null,
      }))
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  /* Each day's entries and its sum. The last day of a page that has more
     after it may go on on the next page, so its sum waits until it is all
     here rather than growing under the reader. */
  const days: { on: string; entries: Entry[]; sum: number | null }[] = []
  for (const e of rows) {
    const day = days[days.length - 1]
    if (day && day.on === e.spent_on) day.entries.push(e)
    else days.push({ on: e.spent_on, entries: [e], sum: 0 })
  }
  days.forEach((d, i) => {
    d.sum = next && i === days.length - 1 ? null : d.entries.reduce((n, e) => n + e.minutes, 0)
  })

  const pick = (to: string) => {
    if (to === 'custom') onSpan({ from: stretch.from, to: stretch.to, ...(who ? { who } : {}) })
    else onSpan({ ...(to === 'this-month' ? {} : { range: to }), ...(who ? { who } : {}) })
  }
  const setDay = (end: 'from' | 'to', day: string | null) => {
    if (!day) return
    let from = end === 'from' ? day : stretch.from
    let to = end === 'to' ? day : stretch.to
    /* The ends stay the right way round: one moved past the other takes it along. */
    if (from > to) {
      if (end === 'from') to = from
      else from = to
    }
    onSpan({ from, to, ...(who ? { who } : {}) })
  }
  const narrow = (actor: string | undefined) => {
    const { who: _was, ...rest } = span
    onSpan(actor ? { ...rest, who: actor } : rest)
  }

  const peoplePanel = (
    <section data-testid="time-log-people" className="flex flex-col gap-2" aria-label={W.people}>
      <Panel>
        {[{ actor_id: '', actor_name: W.everyone, minutes: total }, ...people].map((p, i) => {
          const on = p.actor_id ? who === p.actor_id : !who
          return (
            <div key={p.actor_id || 'everyone'}>
              {i > 0 && <Hairline inset={14} />}
              <button
                type="button"
                data-time-person={p.actor_id || 'everyone'}
                aria-pressed={on}
                aria-label={p.actor_id ? W.onlyTheirs(p.actor_name ?? W.someone) : W.everyone}
                onClick={() => narrow(p.actor_id && !on ? p.actor_id : undefined)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--hover)]"
                style={on ? { background: 'var(--hover)' } : undefined}
              >
                {p.actor_id ? (
                  <Avatar name={p.actor_name ?? W.someone} id={p.actor_id} size={24} />
                ) : (
                  <span aria-hidden className="w-6 shrink-0" />
                )}
                <span className={`min-w-px flex-1 truncate text-base ${p.actor_id ? 'text-ink' : 'font-medium text-ink'}`}>
                  {p.actor_name ?? W.someone}
                </span>
                <span
                  data-testid={p.actor_id ? undefined : 'time-log-total'}
                  className={`shrink-0 text-base tabular-nums ${p.actor_id ? 'text-ink-2' : 'font-medium text-ink'}`}
                >
                  {asHours(p.minutes)}
                </span>
              </button>
            </div>
          )
        })}
      </Panel>
    </section>
  )

  const entriesPanel = (
    <section data-testid="time-log-entries" className="flex min-w-px flex-1 flex-col gap-4">
      {failed && !shown && <Empty>{W.couldNotLoad}</Empty>}
      {shown && rows.length === 0 && <Empty>{whose ? W.nothingTheirs(whose.actor_name ?? W.someone) : W.nothing}</Empty>}
      {days.length > 0 && (
        <Panel>
          {days.map((d, at) => (
            <div key={d.on} data-time-day={d.on}>
              {at > 0 && <Hairline inset={16} />}
              <div className="flex items-center gap-3 px-4 pb-1 pt-3 text-xs font-medium text-ink-3">
                <span className="min-w-px flex-1 truncate">{dayHead(d.on)}</span>
                {d.sum !== null && <span className="shrink-0 tabular-nums">{asHours(d.sum)}</span>}
              </div>
              {d.entries.map((e) => (
                <div key={e.id} data-time-entry className="flex min-h-[48px] items-center gap-3 px-4 py-2">
                  <Avatar name={e.actor_name ?? W.someone} id={e.actor_id} size={24} />
                  <div className="flex min-w-px flex-1 flex-col">
                    {e.task_id && e.task_title ? (
                      <button
                        type="button"
                        data-time-task={e.task_id}
                        onClick={() => onOpenTask(e.task_id!)}
                        className="min-w-px truncate text-left text-base text-ink hover:underline"
                      >
                        {project.key && e.task_number ? (
                          <span className="tabular-nums text-ink-3">{`${project.key}-${e.task_number} `}</span>
                        ) : null}
                        {e.task_title}
                      </button>
                    ) : (
                      <span className="truncate text-base text-ink-3">{e.task_id ? W.deletedTask : W.noTask}</span>
                    )}
                    <span className="truncate text-xs text-ink-3">{[e.actor_name ?? W.someone, e.note].filter(Boolean).join(' · ')}</span>
                  </div>
                  <span className="shrink-0 text-base tabular-nums text-ink-2">{asHours(e.minutes)}</span>
                </div>
              ))}
            </div>
          ))}
        </Panel>
      )}
      {next && rows.length > 0 && (
        <div className="flex justify-center">
          <button
            type="button"
            data-testid="time-log-more"
            data-control
            disabled={busy}
            onClick={() => void showMore()}
            className="inline-flex h-8 items-center rounded-full px-4 text-sm font-medium transition-transform active:scale-[0.97]"
            style={quietLook}
          >
            {W.more}
          </button>
        </div>
      )}
    </section>
  )

  return (
    <div data-foot className="reads min-h-0 flex-1 overflow-y-auto">
      {title}
      <div data-whole="time-log" className="flex flex-col gap-6 pb-10">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            label={W.when}
            testId="time-log-range"
            value={range}
            onPick={pick}
            options={TIME_RANGES.map((r) => ({ id: r, label: RANGE_SAID[r] }))}
          />
          {range === 'custom' && (
            <>
              <DateButton
                project={project.id}
                value={stretch.from}
                onPick={(d) => setDay('from', d)}
                said={W.from}
                testId="time-log-from"
                clearable={false}
                className="inline-flex h-8 items-center rounded-full px-4 text-sm font-medium tabular-nums"
                style={quietLook}
              />
              <span aria-hidden className="text-ink-3">
                –
              </span>
              <DateButton
                project={project.id}
                value={stretch.to}
                onPick={(d) => setDay('to', d)}
                said={W.to}
                testId="time-log-to"
                clearable={false}
                className="inline-flex h-8 items-center rounded-full px-4 text-sm font-medium tabular-nums"
                style={quietLook}
              />
            </>
          )}
        </div>
        {wide ? (
          <div className="flex items-start gap-6">
            {entriesPanel}
            <div className="sticky top-0 w-[240px] shrink-0">{peoplePanel}</div>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            {peoplePanel}
            {entriesPanel}
          </div>
        )}
      </div>
    </div>
  )
}

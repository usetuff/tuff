import { useEffect, useMemo, useRef, useState } from 'react'
import {
  carriedRule,
  ALL_DAY_REMINDERS,
  EVENT_REMINDERS,
  type Repeat,
  eventLinkOk,
  linkHost,
  momentAt,
  reminderDefault,
  reminderOf,
  wallClock,
} from '@tracker/shared-schema'
import { api } from '../data/api.js'
import { daysAfter, today } from '../data/calendar.js'
import { keptEvent, readEvent, type EventInDetail } from '../data/events.js'
import { remember } from '../data/memory.js'
import { offerUndo } from '../data/undo.js'
import { MORE } from '../data/words.js'
import { myZone } from '../data/zone.js'
import { EVENTS } from '../words/events.js'
import { zones } from './account/sessions.jsx'
import { Icon, type IconName } from './glyphs.jsx'
import { Avatar, Button, DateButton, RepeatMark, Switch, WhoPick, writtenDay } from './kit.jsx'
import { type Made, type What, Where, Writing, type WritingProps, useOffered, useProjects } from './New.jsx'
import { ProjectMark, markOf } from './icons.jsx'

/**
 * An event's window.
 *
 * The new-task window's shape (`New.tsx`, `Writing`): the place at the head,
 * the name as tall as it says, the facts under it with their own controls,
 * and the notes in the editor a task's description has, files and all.
 * Basecamp's new event window is the model, without its *Circle event* and
 * *Private to our team*: a name, a start and an end — dates, and times
 * unless it is all day — in its zone, who it is for, where to join, how it
 * repeats, and notes. The same window opens an event to read and change it,
 * with Save and Delete in place of Add event.
 */

/** What the window holds while it is written. */
export type EventDraft = {
  title: string
  doc?: unknown
  sending?: boolean
  allDay: boolean
  startDay: string
  startTime: string
  endDay: string
  endTime: string
  zone: string
  people: string[]
  link: string
  repeat: Repeat | null
  /** Minutes before the start everybody on it is reminded, or null for none. */
  reminder: number | null
}

type Asked = Extract<What, { kind: 'event' }>

/** The hour after this one, for a new event: `10:00` at ten past nine. */
function nextHour(): string {
  const h = (new Date().getHours() + 1) % 24
  return `${String(h).padStart(2, '0')}:00`
}
/** The day after a `YYYY-MM-DD`, as one. */
const dayAfter = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
const plusHour = (time: string) => `${String((Number(time.slice(0, 2)) + 1) % 24).padStart(2, '0')}${time.slice(2)}`

/** A draft from what was asked: the event opened, or the days drawn. */
function draftOf(asked: Asked, title: string, me: string | null): EventDraft {
  const e = asked.event
  if (e) {
    const zone = e.time_zone
    const a = e.starts_at ? wallClock(e.starts_at, zone) : null
    const b = e.ends_at ? wallClock(e.ends_at, zone) : null
    return {
      title: e.title,
      doc: e.body ?? undefined,
      allDay: e.all_day,
      startDay: e.all_day ? (e.starts_on ?? today()) : (a?.day ?? today()),
      startTime: a?.time ?? '09:00',
      endDay: e.all_day ? (e.ends_on ?? e.starts_on ?? today()) : (b?.day ?? today()),
      endTime: b?.time ?? '10:00',
      zone,
      people: e.participant_ids,
      link: e.link ?? '',
      repeat: e.repeat ?? null,
      reminder: reminderOf(e.all_day, e.reminder_minutes),
    }
  }
  const start = nextHour()
  const day = asked.starts ?? today()
  /* After eleven at night the next hour is tomorrow's: midnight on today
     was an event almost a day gone. */
  const first = day === today() && (asked.due ?? day) === day && start === '00:00' ? dayAfter(day) : day
  const last = asked.due && asked.due > first ? asked.due : first
  const end = plusHour(start)
  /* An hour from eleven at night ends after midnight, on the next day:
     23:00 to 00:00 on one day ended before it began, and the window would
     not make it. */
  const past = last === first && end <= start
  return {
    title,
    reminder: reminderDefault(last > first),
    allDay: last > first,
    startDay: first,
    startTime: start,
    endDay: past ? dayAfter(last) : last,
    endTime: end,
    zone: myZone(),
    people: me ? [me] : [],
    link: '',
    repeat: null,
  }
}

/** What the server is sent, or why not. */
function sendable(d: EventDraft): { body: Record<string, unknown> } | { refused: string } {
  const link = d.link.trim()
  if (link && !eventLinkOk(link)) return { refused: EVENTS.badLink }
  const base = {
    title: d.title.trim(),
    all_day: d.allDay,
    time_zone: d.zone,
    participant_ids: d.people,
    link: link || null,
    repeat: d.repeat,
    reminder_minutes: d.reminder,
    ...(d.doc ? { body: d.doc } : {}),
  }
  if (d.allDay) {
    if (d.endDay < d.startDay) return { refused: EVENTS.endBeforeStart }
    return { body: { ...base, starts_on: d.startDay, ends_on: d.endDay, starts_at: null, ends_at: null } }
  }
  const a = momentAt(d.startDay, d.startTime, d.zone)
  const b = momentAt(d.endDay, d.endTime, d.zone)
  if (b < a) return { refused: EVENTS.endBeforeStart }
  return { body: { ...base, starts_at: a.toISOString(), ends_at: b.toISOString(), starts_on: null, ends_on: null } }
}

/**
 * The reminder when *All day* is turned on or off: *None* and *1 day
 * before* kept, anything else the new kind's default — as the server
 * does when it is sent none.
 */
const reminderFlipped = (was: number | null, allDay: boolean) => (was === null || was === 1440 ? was : reminderDefault(allDay))

/** A reminder's choice as the window's list says it. */
function reminderSaid(minutes: number | null, allDay: boolean): string {
  if (minutes === null) return EVENTS.reminderNone
  if (allDay) return minutes >= 1440 ? EVENTS.reminderDayBeforeMorning : EVENTS.reminderOnTheDay
  if (minutes === 0) return EVENTS.reminderAtStart
  if (minutes === 1440) return EVENTS.reminderDayBefore
  if (minutes === 60) return EVENTS.reminderHourBefore
  return EVENTS.reminderMinutesBefore(minutes)
}

/** Days apart, `b - a`. */
const between = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000)

type Making = {
  what: Asked
  /** The name typed so far under the Task tab, carried over. */
  title: string
  onTitle?: ((title: string) => void) | undefined
  tabs: React.ReactNode
  onClose: () => void
  onMade: (made: Made) => Promise<void> | void
}

/** The window on its own: an event opened, or one made with no Task beside it. */
export function EventMaker(p: Making) {
  return <Writing<EventDraft> {...useEventMaking(p)} />
}

/*
 * A fact of the event, in the task window's own shape (`taskDetail/aside.tsx`,
 * `Fact`): its glyph and name in a column of their own, then what answers
 * it. One column, so every row's controls start on one line and none stands
 * past another's edge.
 */
function Line({
  icon,
  label,
  testId,
  wraps = false,
  children,
}: {
  icon: IconName
  label: string
  testId?: string
  /** Its answers may take more than one line: people. */
  wraps?: boolean
  children: React.ReactNode
}) {
  return (
    <div data-testid={testId} data-event-line className={`flex min-w-0 gap-3 ${wraps ? 'items-start' : 'h-9 items-center'}`}>
      <span className="flex h-9 w-[96px] shrink-0 items-center gap-2 text-base text-ink-3">
        <Icon name={icon} size={16} />
        <span className="truncate">{label}</span>
      </span>
      <div className={`flex min-w-0 flex-1 items-center gap-1 ${wraps ? 'min-h-9 flex-wrap content-center' : ''}`}>{children}</div>
    </div>
  )
}

/** One control's ground — the task window's fact's: as tall, as inset, the same corner and hover. */
const PLAIN =
  'flex h-8 min-w-px items-center gap-2 rounded-[var(--r-row)] px-2 text-base tabular-nums transition-colors duration-150 mouse:hover:bg-[var(--hover)] disabled:pointer-events-none'
const GROUND = `${PLAIN} text-ink`
/** The same ground, still: for who may not change it. */
const STILL = 'flex h-8 min-w-px items-center gap-2 px-2 text-base text-ink tabular-nums'

/**
 * Everything the window says and does for an event, for `Writing` to draw —
 * a hook, so the window that offers Task and Event draws one frame and
 * changes only what is in it (`New.tsx`, `TaskOrEvent`).
 */
export function useEventMaking({ what, title, onTitle, tabs, onClose, onMade }: Making): WritingProps<EventDraft> {
  const projectId = what.projectId
  const projects = useProjects()
  /* Only who may be on it, as the server asks: a person on the project who
     has joined the workspace — never an agent, and nobody invited who never
     joined (`joined` on `/projects/:id/members`). */
  const { people: everyone } = useOffered(projectId)
  const people = useMemo(
    () => everyone.filter((p) => !p.agent && (p as { joined?: boolean }).joined !== false && Boolean(p.role)),
    [everyone],
  )
  const me = what.me ?? null
  const existing = what.event
  const [d, setD] = useState<EventDraft>(() => draftOf(what, title, me))
  const touched = useRef(false)
  /* Read whole as it opens — its notes, and its times as the server has
     them now: a copy kept from before a move put the old days back. Laid
     in place while nothing has been changed here. */
  const [notesAt, setNotesAt] = useState(existing?.body !== undefined ? 'read' : 'waiting')
  // biome-ignore lint/correctness/useExhaustiveDependencies: once for the event opened
  useEffect(() => {
    if (!existing) return
    let live = true
    void readEvent(existing.id)
      .then((e) => {
        if (!live) return
        setD((was) => (touched.current ? { ...was, doc: was.doc ?? e.body ?? undefined } : draftOf({ ...what, event: e }, '', me)))
        setNotesAt('read')
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [existing?.id])
  /* Beside the Task tab, one name for both: typed under either, it is the other's too. */
  // biome-ignore lint/correctness/useExhaustiveDependencies: the name from the task's side, when there is one
  useEffect(() => {
    if (onTitle) setD((was) => (was.title === title ? was : { ...was, title }))
  }, [title])
  const set = (part: Partial<EventDraft>) => {
    touched.current = true
    setD((was) => ({ ...was, ...part }))
    if (part.title !== undefined) onTitle?.(part.title)
  }
  const mayEdit = !existing || existing.may_edit
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<string | null>(null)
  /* The link as a link once it is saved; written in a field while it is
     being changed, or before there is one. */
  const [linking, setLinking] = useState(false)
  const linkField = useRef<HTMLInputElement>(null)
  const savedLink = existing?.link && eventLinkOk(existing.link) && d.link.trim() === existing.link ? existing.link : null
  const asLink = Boolean(savedLink) && !linking
  const sent = sendable(d)
  const ready = Boolean(d.title.trim()) && !('refused' in sent) && !d.sending && mayEdit

  const submit = async (draft: EventDraft) => {
    const out = sendable(draft)
    if (!draft.title.trim() || busy || !mayEdit) return
    if ('refused' in out) return setSaid(out.refused)
    setBusy(true)
    setSaid(null)
    try {
      if (existing) {
        const { event } = await api<{ event: EventInDetail }>(`/events/${existing.id}`, { method: 'PATCH', body: JSON.stringify(out.body) })
        remember(`event:${existing.id}`, event)
        onClose()
        void Promise.resolve(onMade({ id: existing.id, projectId })).catch(() => {})
      } else {
        const made = await api<{ id: string; number: number }>(`/projects/${projectId}/events`, {
          method: 'POST',
          body: JSON.stringify(out.body),
        })
        onClose()
        void Promise.resolve(onMade({ id: made.id, projectId })).catch(() => {})
      }
    } catch (e) {
      setSaid((e as { message?: string }).message || EVENTS.couldntSave)
    } finally {
      setBusy(false)
    }
  }

  /* Deleted from its window: gone at once, and Undo in the toast. */
  const remove = () => {
    if (!existing) return
    onClose()
    const deleting = api(`/events/${existing.id}`, { method: 'DELETE' })
    void deleting.then(() => onMade({ id: existing.id, projectId })).catch(() => {})
    offerUndo(
      EVENTS.deleted,
      deleting,
      () => api(`/events/${existing.id}/restore`, { method: 'POST' }),
      () => onMade({ id: existing.id, projectId }),
    )
  }

  /* A start moved takes its end with it, so the event keeps its length, and
     its rule: a weekly one moved from Monday to Wednesday is on Wednesdays. */
  const setStartDay = (to: string | null) => {
    if (!to) return
    const by = between(d.startDay, to)
    set({ startDay: to, endDay: daysAfter(d.endDay, by), repeat: d.repeat && carriedRule(d.repeat, d.startDay, to) })
  }
  const setStartTime = (to: string) => {
    if (!to) return
    if (d.startDay === d.endDay && d.endTime <= to) set({ startTime: to, endTime: plusHour(to) })
    else set({ startTime: to })
  }

  const project = projects.find((x) => x.id === projectId)
  const place = project ? (
    <span className="flex min-w-px items-center gap-2">
      <ProjectMark {...markOf(project)} size={16} />
      <span className="truncate text-ink">{project.name}</span>
    </span>
  ) : null
  const zoneList = useMemo(() => zones(d.zone), [d.zone])
  const named = d.title || EVENTS.event
  const ground = mayEdit ? GROUND : STILL
  const time = `${ground} w-[96px] shrink-0 bg-transparent outline-none [&::-webkit-calendar-picker-indicator]:hidden`

  const facts = (
    <div data-event-facts className="flex shrink-0 flex-col py-1">
      <Line icon="cal" label={EVENTS.starts} testId="event-starts">
        <DateButton
          project={projectId}
          testId="event-start-day"
          said={EVENTS.startDate}
          clearable={false}
          disabled={!mayEdit}
          value={d.startDay}
          onPick={setStartDay}
          className={ground}
        />
        {!d.allDay && (
          <input
            data-testid="event-start-time"
            type="time"
            aria-label={EVENTS.startTime}
            disabled={!mayEdit}
            value={d.startTime}
            onChange={(e) => setStartTime(e.target.value)}
            className={time}
          />
        )}
      </Line>
      <Line icon="cal" label={EVENTS.ends} testId="event-ends">
        <DateButton
          project={projectId}
          testId="event-end-day"
          said={EVENTS.endDate}
          clearable={false}
          disabled={!mayEdit}
          value={d.endDay}
          onPick={(to) => to && set({ endDay: to })}
          className={ground}
        />
        {!d.allDay && (
          <input
            data-testid="event-end-time"
            type="time"
            aria-label={EVENTS.endTime}
            disabled={!mayEdit}
            value={d.endTime}
            onChange={(e) => e.target.value && set({ endTime: e.target.value })}
            className={time}
          />
        )}
      </Line>
      <Line icon="clock" label={EVENTS.allDay} testId="event-all-day">
        <span className="flex h-8 items-center px-2">
          <Switch
            on={d.allDay}
            onChange={(on) => mayEdit && set({ allDay: on, reminder: reminderFlipped(d.reminder, on) })}
            testId="event-all-day-switch"
            said={EVENTS.allDay}
            disabled={!mayEdit}
          />
        </span>
      </Line>
      <Line icon="globe" label={EVENTS.timeZone} testId="event-zone">
        {/* The zone said in the ground's own type, the platform's list
            over it unseen: a select sizes itself to its longest zone. */}
        <label className={`${ground} relative max-w-full cursor-pointer`}>
          <span className="min-w-0 truncate">{zoneList.find((z) => z.id === d.zone)?.label ?? d.zone}</span>
          {mayEdit && <Icon name="chevron" size={12} className="shrink-0 text-ink-3" />}
          <select
            data-testid="event-zone-pick"
            aria-label={EVENTS.timeZone}
            disabled={!mayEdit}
            value={d.zone}
            onChange={(e) => set({ zone: e.target.value })}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
          >
            {zoneList.map((z) => (
              <option key={z.id} value={z.id}>
                {z.label}
              </option>
            ))}
          </select>
        </label>
      </Line>
      <Line icon="repeat" label={EVENTS.repeat} testId="event-repeat">
        <DateButton
          project={projectId}
          testId="event-repeat-pick"
          said={EVENTS.repeat}
          clearable={false}
          disabled={!mayEdit}
          value={d.startDay}
          onPick={setStartDay}
          repeat={{ value: d.repeat, onPick: (rule) => set({ repeat: rule }) }}
          className={ground}
        >
          <span className="flex min-w-0 items-center gap-2" style={{ color: d.repeat ? 'var(--ink)' : 'var(--ink-3)' }}>
            {d.repeat ? <RepeatMark rule={d.repeat} glyph={false} /> : EVENTS.dontRepeat}
          </span>
        </DateButton>
      </Line>
      {/* When its people are reminded, one choice for all of them — the
          zone's ground, the platform's list over it unseen. */}
      <Line icon="bell" label={EVENTS.reminder} testId="event-reminder">
        <label className={`${ground} relative max-w-full cursor-pointer`}>
          <span
            data-testid="event-reminder-said"
            className="min-w-0 truncate"
            style={{ color: d.reminder === null ? 'var(--ink-3)' : undefined }}
          >
            {reminderSaid(d.reminder, d.allDay)}
          </span>
          {mayEdit && <Icon name="chevron" size={12} className="shrink-0 text-ink-3" />}
          <select
            data-testid="event-reminder-pick"
            aria-label={EVENTS.reminder}
            disabled={!mayEdit}
            value={d.reminder === null ? 'none' : String(d.reminder)}
            onChange={(e) => set({ reminder: e.target.value === 'none' ? null : Number(e.target.value) })}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
          >
            <option value="none">{EVENTS.reminderNone}</option>
            {(d.allDay ? ALL_DAY_REMINDERS : EVENT_REMINDERS).map((m) => (
              <option key={m} value={String(m)}>
                {reminderSaid(m, d.allDay)}
              </option>
            ))}
          </select>
        </label>
      </Line>
      {/* Who it is for: chips with ×, and a way to add somebody. */}
      <Line icon="people" label={EVENTS.participants} testId="event-people" wraps>
        {d.people.map((id) => {
          const p = everyone.find((x) => x.actor_id === id)
          if (!p) return null
          return (
            <span
              key={id}
              data-event-person={id}
              className="flex h-8 max-w-full items-center gap-2 rounded-full pr-1 pl-1 text-base text-ink bg-track"
            >
              <Avatar id={p.actor_id} name={p.name} url={p.avatar_url} size={24} />
              <span className="min-w-0 max-w-[160px] truncate">{p.name}</span>
              {mayEdit ? (
                <button
                  type="button"
                  data-testid={`event-person-remove-${id}`}
                  aria-label={EVENTS.removeParticipant(p.name)}
                  onClick={() => set({ people: d.people.filter((x) => x !== id) })}
                  className="flex size-6 shrink-0 items-center justify-center rounded-full text-ink-3 transition-colors duration-150 mouse:hover:text-ink"
                >
                  <Icon name="plus" size={12} style={{ transform: 'rotate(45deg)' }} />
                </button>
              ) : (
                <span className="w-1" />
              )}
            </span>
          )
        })}
        {mayEdit && (
          <WhoPick
            people={people}
            value={d.people}
            said={named}
            label={EVENTS.addParticipant}
            nobody={false}
            onPick={(to) => set({ people: to })}
            face={
              <span data-testid="event-person-add" className={`${GROUND} text-ink-2`}>
                <Icon name="plus" size={14} />
                {d.people.length ? null : EVENTS.addParticipant}
              </span>
            }
          />
        )}
      </Line>
      {/* Where to join: a link once saved — pressed, it opens; the pencil
          writes it again — and a field before there is one. The whole row's
          width, as an address is long. */}
      <Line icon="link" label={EVENTS.link} testId="event-link">
        {asLink && savedLink ? (
          <>
            <a
              data-testid="event-link-open"
              href={savedLink}
              target="_blank"
              rel="noopener noreferrer"
              className={`${PLAIN} min-w-0 flex-1 text-accent`}
            >
              {/* Its host as the browser reads it — punycode, so a name made
                  of look-alike letters shows as what it is; the whole
                  address is the link's own (the security review of 2
                  December 2026). */}
              <span className="min-w-0 truncate" title={savedLink}>
                {linkHost(savedLink)}
              </span>
            </a>
            {mayEdit && (
              <button
                type="button"
                data-testid="event-link-edit"
                aria-label={EVENTS.editLink}
                title={EVENTS.editLink}
                onClick={() => {
                  setLinking(true)
                  requestAnimationFrame(() => linkField.current?.focus())
                }}
                className={`${GROUND} w-8 shrink-0 justify-center px-0 text-ink-3 mouse:hover:text-ink`}
              >
                <Icon name="compose" size={14} />
              </button>
            )}
            <a
              data-testid="event-join"
              href={savedLink}
              target="_blank"
              rel="noopener noreferrer"
              className="ml-1 flex h-6 shrink-0 items-center rounded-full px-3 text-sm font-medium bg-accent text-on-accent transition-transform duration-150 active:scale-[0.97]"
            >
              {EVENTS.join}
            </a>
          </>
        ) : (
          <input
            ref={linkField}
            data-testid="event-link-field"
            type="url"
            inputMode="url"
            aria-label={EVENTS.link}
            placeholder={EVENTS.linkHint}
            disabled={!mayEdit}
            value={d.link}
            onChange={(e) => set({ link: e.target.value })}
            onBlur={() => setLinking(false)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && linking) {
                e.stopPropagation()
                set({ link: existing?.link ?? '' })
                setLinking(false)
              }
            }}
            className={`${ground} min-w-0 flex-1 bg-transparent outline-none placeholder:text-[var(--ink-3)] focus:bg-[var(--hover)]`}
          />
        )}
      </Line>
    </div>
  )

  return {
    what,
    testId: 'new-event',
    head: (
      <>
        {tabs}
        <Where making={existing ? EVENTS.event : EVENTS.newEvent} place={place} />
      </>
    ),
    d,
    set,
    submit,
    busy,
    onClose,
    projectId,
    titleSaid: EVENTS.name,
    bodySaid: EVENTS.notes,
    bodyTestId: 'new-event-body',
    bodyKey: `event:${notesAt}`,
    people,
    footer: (
      <>
        <span className="min-w-0 truncate text-sm text-ink-3 max-sm:hidden" data-testid="event-said">
          {said ??
            ('refused' in sent
              ? sent.refused
              : !mayEdit
                ? EVENTS.readOnly
                : d.repeat && existing
                  ? EVENTS.series
                  : existing
                    ? EVENTS.toSave
                    : EVENTS.toAdd)}
        </span>
        <div className="flex-1" />
        {existing?.may_delete && (
          <span className="mr-2 inline-flex">
            <Button data-testid="event-delete" onClick={remove}>
              {EVENTS.delete}
            </Button>
          </span>
        )}
        <span className="mr-2 inline-flex max-sm:hidden">
          <Button data-testid="event-cancel" onClick={onClose}>
            {MORE.cancel}
          </Button>
        </span>
        <Button tone="primary" data-testid="make" disabled={!ready || busy} onClick={() => void submit(d)}>
          {existing ? EVENTS.save : EVENTS.add}
        </Button>
      </>
    ),
    children: (
      <>
        {facts}
        {existing && !mayEdit && (
          <span className="shrink-0 text-sm text-ink-3">
            {writtenDay(d.startDay)}
            {d.endDay !== d.startDay ? ` → ${writtenDay(d.endDay)}` : ''}
          </span>
        )}
      </>
    ),
  }
}

/** Opened from the calendar: what its row carried at once, the rest as it lands. */
export function eventToOpen(row: Omit<EventInDetail, 'body' | 'created_at' | 'updated_at'> & Partial<EventInDetail>): EventInDetail {
  /* The row the calendar holds is as fresh as the calendar; what was kept
     of the event whole is laid under it for its notes, never over it. */
  const { occurrences: _o, ...fresh } = row as typeof row & { occurrences?: unknown }
  const kept = keptEvent(row.id)
  if (kept) return { ...kept, ...fresh, body: kept.body }
  return {
    ...fresh,
    created_at: row.created_at ?? '',
    updated_at: row.updated_at ?? '',
    author_name: row.author_name ?? null,
    body: undefined as unknown as null,
  }
}

/** Ready for a press: an event read ahead under the pointer. */
export function useEventAhead(): (id: string) => void {
  const asked = useRef(new Set<string>())
  return (id: string) => {
    if (asked.current.has(id)) return
    asked.current.add(id)
    void readEvent(id).catch(() => asked.current.delete(id))
  }
}

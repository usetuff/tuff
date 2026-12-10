import { v7 as uuidv7 } from 'uuid'
import {
  EVENT_LATEST,
  REMINDER_MORNING,
  addDays,
  canonicalZone,
  daysOfEvent,
  momentAt,
  occurrencesIn,
  occurrencesOf,
  reminderOf,
  wallClock,
  type EventTimes,
  type Repeat,
} from '@tracker/shared-schema'
import { asWorker, withActor } from './db.js'
import { LINES } from './notify.js'
import { publish } from './realtime.js'
import { languageOf, type Tongue } from './words.js'

/**
 * An event's reminder before it starts.
 *
 * Nothing of the occurrences is stored ahead; only, per event, the earliest
 * moment its next reminder may be due (`event_next.remind_at`, migration
 * 365), which any change to the event sets back to "work it out again" —
 * due from the moment of the change, behind whatever was due before it
 * (migration 367). Every pass reads the events whose moment has come, by an
 * index, oldest first, page after page while `EVENT_REMIND_BUDGET_MS` lasts,
 * at most `EVENT_REMIND_SHARE` of one workspace's events and notes a round
 * (`events_due_reminding`, one row per event with its people and their
 * zones); works each one's occurrences out once from the rule as the
 * calendar does (`occurrencesIn`); asks once a page which of those due were
 * sent already (`event_reminders_done`, migration 368); sends the rest whose
 * moment has come and is less than `EVENT_REMIND_GRACE_MS` old; and moves
 * each event all of whose went on to its next moment
 * (`event_reminders_next`). Each note is written as its person:
 * the event read again under the read policy — still there, still theirs,
 * its project still one they can see, unchanged since the pass read it —
 * the occurrence claimed in `event_reminder`, and the note written, in one
 * transaction. The claim's key, event × person × occurrence, is what makes
 * it once; and no person is reminded of one event twice within
 * `EVENT_REMIND_APART_MS`, however often it is moved.
 */

/** How late a reminder may still go: a worker down over a meeting says nothing after it. */
export const EVENT_REMIND_GRACE_MS = 10 * 60_000
/** How often the worker looks: a minute somebody chose deserves better than the five-minute clock. */
export const EVENT_REMIND_EVERY_MS = 20_000
/**
 * The least time between two reminders of one event to one person — the
 * security review of 2 December 2026: an event moved into the next quarter
 * of an hour, over and over, reminded its hundred people each time.
 */
export const EVENT_REMIND_APART_MS = 15 * 60_000
/** The events one page of a pass reads. */
export const EVENT_REMIND_MOST = 1000
/**
 * How long one pass reads pages for before it leaves the rest to the next,
 * twenty seconds on — looked at after every note, not only every page: a
 * page of events with a hundred people each is a hundred notes an event.
 * What is due is read oldest first, so nothing waits behind a workspace
 * with many events for longer than its turn.
 */
export const EVENT_REMIND_BUDGET_MS = 5_000
/**
 * How much of a pass one workspace has before everybody else's is read —
 * the fourth review of 2 December 2026: a project archived and back has all
 * its events worked out again at once, and a hundred thousand of them
 * filled every pass while other workspaces' reminders went past their
 * grace. Counted in events read and notes written, an event's first note
 * riding on the event — the review of 8d0b318a: counted in events, a
 * thousand of a hundred people each were a hundred thousand notes. A
 * workspace that has had its share is passed over until the round reaches
 * the end of what is due; then, while the budget lasts, the next round
 * gives each its share again.
 */
export const EVENT_REMIND_SHARE = 1000

/* The zones furthest ahead of UTC and behind it: nine in the morning
   somewhere is between these either side of nine in UTC. */
const AHEAD_MS = 14 * 3_600_000
const BEHIND_MS = 12 * 3_600_000

/** A row of `events_due_reminding`: an event, and the people on it with their zones. */
export type Candidate = {
  id: string
  workspace_id: string
  all_day: boolean
  starts_at: Date | string | null
  ends_at: Date | string | null
  starts_on: string | null
  ends_on: string | null
  time_zone: string
  repeat: Repeat | null
  reminder_minutes: number | null
  /** `updated_at` in the database's own words, to its microsecond — sent back as text,
      since a moment sent as one is a `Date` on the way and loses all but the millisecond. */
  stamp: string
  actor_ids: string[]
  actor_zones: string[]
}

/** What a pass reads: a candidate, and what moves it on. */
type Due = Candidate & {
  /** `event_next.remind_at` as the database wrote it — the cursor of the page. */
  remind_at: string
  /** `event_next.generation`, sent back to say "as I read it": a change since has it worked out again. */
  generation: string
  /** Deleted, or with no reminder: none until it is changed. */
  gone: boolean
  /** In a project that stands, is not archived and has its Calendar on. */
  live: boolean
}

/** One reminder due now: who, about which occurrence, saying what. */
export type DueReminder = {
  workspaceId: string
  eventId: string
  actorId: string
  stamp: string
  /** The occurrence's key: its start, or an all-day one's first day at midnight UTC. */
  occursAt: Date
  /** The pass's moment, kept with the claim: no second reminder of this event to this person near it. */
  now: Date
  line: (language: Tongue) => string
}

const iso = (v: Date | string | null): string | null => (v === null ? null : new Date(v).toISOString())
const dayOf = (at: Date) => at.toISOString().slice(0, 10)

function timesOf(r: Candidate): EventTimes {
  return {
    all_day: r.all_day,
    starts_at: iso(r.starts_at),
    ends_at: iso(r.ends_at),
    starts_on: r.starts_on,
    ends_on: r.ends_on,
    time_zone: r.time_zone,
    repeat: r.repeat,
  }
}

/** The day whose morning an all-day occurrence is reminded on, nine o'clock in UTC. */
const morningOf = (on: string, minutes: number) => Date.parse(`${minutes >= 1440 ? addDays(on, -1) : on}T${REMINDER_MORNING}:00Z`)

/** A zone as the platform spells it, kept for the pass: spelling one out is a clock made. */
export function zoneSpeller(zones = new Map<string, string>()): (raw: string | undefined) => string {
  return (raw) => {
    const key = raw ?? 'UTC'
    let z = zones.get(key)
    if (z === undefined) {
      z = canonicalZone(key) ?? 'UTC'
      zones.set(key, z)
    }
    return z
  }
}

/**
 * The moment of this event's next reminder after `now` — strictly after:
 * the pass that reads it has sent everything due at `now`, so the moment it
 * writes is always ahead of it, and the event is not read again until then
 * (the third review of 2 December 2026: an all-day event's was the zone
 * furthest ahead's morning while the furthest behind's was not yet past, a
 * window longer than a day, so a daily one was due at every pass). A timed
 * one's is the next occurrence's moment; an all-day one's the earliest nine
 * in the morning still ahead in the zones of the people on it. Null when
 * there is none: no reminder, nobody on it, or a series past its last day.
 */
export function nextReminder(r: Candidate, now: Date, zoneOf = zoneSpeller()): Date | null {
  const minutes = reminderOf(r.all_day, r.reminder_minutes)
  if (minutes === null || !r.actor_ids.length) return null
  const times = timesOf(r)
  const days = daysOfEvent(times)
  if (!days) return null
  const t = now.getTime()
  if (!r.repeat && !r.all_day) {
    const at = Date.parse(times.starts_at!) - minutes * 60_000
    return at > t ? new Date(at) : null
  }
  const starts = r.repeat ? occurrencesOf(r.repeat, days.first, addDays(dayOf(now), -3), EVENT_LATEST, 16) : [days.first]
  if (!r.all_day) {
    for (const d of starts) {
      const at = momentAt(d, days.from!, r.time_zone).getTime() - minutes * 60_000
      if (at > t) return new Date(at)
    }
    return null
  }
  const zones = [...new Set(r.actor_zones.map(zoneOf))]
  let best = Number.POSITIVE_INFINITY
  for (const d of starts) {
    const nine = morningOf(d, minutes)
    /* In order: once a day's earliest nine is past the best, so is every later day's. */
    if (nine - AHEAD_MS > best) break
    if (nine + BEHIND_MS <= t) continue
    const on = minutes >= 1440 ? addDays(d, -1) : d
    for (const z of zones) {
      const at = momentAt(on, REMINDER_MORNING, z).getTime()
      if (at > t && at < best) best = at
    }
  }
  return Number.isFinite(best) ? new Date(best) : null
}

/**
 * What is due at `now`, of these rows — a function of them and the clock it
 * is given, so a test says the moment rather than waiting for it. Each
 * event's occurrences are worked out once, whoever is on it, and only one
 * whose moment is near is read for each person; a zone is spelt out once a
 * pass (`zones`), not once a person.
 */
export function dueReminders(rows: readonly Candidate[], now: Date, grace = EVENT_REMIND_GRACE_MS, zoneOf = zoneSpeller()): DueReminder[] {
  const out: DueReminder[] = []
  const today = dayOf(now)
  const t = now.getTime()
  for (const r of rows) {
    const minutes = reminderOf(r.all_day, r.reminder_minutes)
    if (minutes === null || !r.actor_ids.length) continue
    /* Only the occurrences whose reminder is due now somewhere on Earth. */
    const near = occurrencesIn(timesOf(r), addDays(today, -2), addDays(today, 3)).filter((o) => {
      if (r.all_day) {
        if (!o.starts_on) return false
        const nine = morningOf(o.starts_on, minutes)
        return t >= nine - AHEAD_MS && t < nine + BEHIND_MS + grace
      }
      if (!o.starts_at) return false
      const at = Date.parse(o.starts_at) - minutes * 60_000
      return t >= at && t < at + grace
    })
    if (!near.length) continue
    for (const [k, actorId] of r.actor_ids.entries()) {
      const zone = zoneOf(r.actor_zones[k])
      for (const o of near) {
        let at: Date
        let occursAt: Date
        let line: (l: Tongue) => string
        if (r.all_day) {
          /* Nine in the morning on the person's clock: of its day, or the one before. */
          at = momentAt(minutes >= 1440 ? addDays(o.starts_on!, -1) : o.starts_on!, REMINDER_MORNING, zone)
          occursAt = new Date(`${o.starts_on}T00:00:00Z`)
          line = (l) => (minutes >= 1440 ? LINES(l).tomorrow : LINES(l).today)
        } else {
          const start = new Date(o.starts_at!)
          at = new Date(start.getTime() - minutes * 60_000)
          occursAt = start
          /* The time left as it is when it goes, which a late pass makes less than chosen. */
          const left = Math.round((start.getTime() - t) / 60_000)
          line = (l) =>
            left <= 0
              ? LINES(l).startsNow
              : left < 60
                ? LINES(l).startsInMinutes(left)
                : left < 12 * 60
                  ? LINES(l).startsInHours(Math.round(left / 60))
                  : LINES(l).tomorrowAt(wallClock(start, zone).time)
        }
        const late = t - at.getTime()
        if (late < 0 || late >= grace) continue
        out.push({ workspaceId: r.workspace_id, eventId: r.id, actorId, stamp: r.stamp, occursAt, now, line })
      }
    }
  }
  return out
}

/**
 * Written as the person: `'sent'` when the note was; `'not'` when the event
 * is not theirs to be reminded of now — gone, they are off it, its project
 * out of their sight or archived or without its Calendar — when this
 * occurrence was already reminded, or when this event reminded them less
 * than `EVENT_REMIND_APART_MS` before; `'failed'` when the writing failed,
 * or the event was changed since the pass read it, and the next pass tries
 * again within the grace, from the event as it is then.
 * Never held by quiet hours, never merged.
 */
export async function remindOfEvent(d: DueReminder): Promise<'sent' | 'not' | 'failed'> {
  return withActor(d.actorId, d.workspaceId, async (tx) => {
    const [still] = await tx<{ same: boolean }[]>`
      select e.updated_at = ${d.stamp}::text::timestamptz as same from event e
      join project p on p.id = e.project_id and p.deleted_at is null and p.archived_at is null and p.calendar
      where e.id = ${d.eventId} and e.deleted_at is null
        and ${d.actorId}::uuid = any(e.participant_ids)`
    if (!still) return 'not' as const
    /* Changed since the pass read it — the fourth review of 2 December 2026.
       A change of its name, notes or link moves no generation (migration
       366), so answering 'not' let the pass move it on past this occurrence,
       and nobody after the change was reminded of it. Left where it is, it
       is read again next pass as it is now; the claim keeps those already
       reminded from a second note. */
    if (!still.same) return 'failed' as const
    /* By the pass's clock, which a test sets: the same as the database's
       in the worker, to the second. */
    const at = d.now.toISOString()
    const apart = `${EVENT_REMIND_APART_MS} milliseconds`
    const [lately] = await tx<{ event_id: string }[]>`
      select event_id from event_reminder
      where event_id = ${d.eventId} and actor_id = ${d.actorId}
        and reminded_at > ${at}::timestamptz - ${apart}::interval
        and reminded_at < ${at}::timestamptz + ${apart}::interval
      limit 1`
    if (lately) return 'not' as const
    const [claimed] = await tx<{ event_id: string }[]>`
      insert into event_reminder (workspace_id, event_id, actor_id, occurs_at, reminded_at)
      values (${d.workspaceId}, ${d.eventId}, ${d.actorId}, ${d.occursAt.toISOString()}::timestamptz, ${at}::timestamptz)
      on conflict do nothing
      returning event_id`
    if (!claimed) return 'not' as const
    const what = d.line(await languageOf(tx, d.actorId))
    await tx`
      select notify_once(${uuidv7()}, ${d.workspaceId}, ${d.actorId}, 'due'::notify_reason,
                         'event'::object_kind, ${d.eventId}, ${what}, now(), false, 'starts', false)`
    await publish(
      `actor:${d.actorId}`,
      'notification',
      { reason: 'due', object_type: 'event', object_id: d.eventId, workspace_id: d.workspaceId },
      tx,
    )
    return 'sent' as const
  }).catch((e) => {
    console.error('worker: an event reminder failed', e)
    return 'failed' as const
  })
}

/** Where a pass is: the moment and id of the last event it read. */
export type RemindCursor = { at: string; id: string }
const FIRST: RemindCursor = { at: '-infinity', id: '00000000-0000-0000-0000-000000000000' }

/**
 * How a pass shares itself out: how much of each workspace this round has
 * taken, and how much one may have before it is passed over — counted in
 * events read and notes written (`remindPage`).
 */
export type RemindShare = { taken: Map<string, number>; most: number }

/**
 * A page of a pass: at most `most` events whose moment has come by `now`,
 * after `after`, none of a workspace that has had its `share`; the
 * reminders due of them sent; each event all of whose reminders went moved
 * on to its next moment.
 *
 * The share and the budget are counted in notes — the review of 8d0b318a:
 * a thousand events of a hundred people each were one workspace's share,
 * and a page of a hundred thousand notes, a transaction each, held every
 * other workspace past its grace. An event read takes one of its
 * workspace's share, and each note after its first one more; what was sent
 * already is asked of the whole page at once (`event_reminders_done`) and
 * costs nothing. When the share runs out part-way through an event, or
 * `spent()` says after a note that the pass's time is gone, the event is
 * left where it is — never moved past an occurrence somebody on it was not
 * yet reminded of — and read again by the next round or pass, where those
 * already reminded are done and the rest are written.
 *
 * Answers how many notes were written; how many events were moved on —
 * the rows the database wrote, not one locked by a request or with a newer
 * generation; where to read on from, null when this was the last page or
 * the time is spent; and whether it is.
 */
export async function remindPage(
  now: Date,
  grace: number,
  after: RemindCursor | null,
  most: number,
  zoneOf = zoneSpeller(),
  share: RemindShare = { taken: new Map(), most: Number.POSITIVE_INFINITY },
  spent: () => boolean = () => false,
): Promise<{ sent: number; moved: number; next: RemindCursor | null; spent: boolean }> {
  /* The first page from the start of the index, so every page is read by it. */
  const from = after ?? FIRST
  const full = [...share.taken].filter(([, n]) => n >= share.most).map(([ws]) => ws)
  const rows = await asWorker(
    (tx) => tx<Due[]>`
      select id, workspace_id, all_day, starts_at, ends_at, starts_on::text as starts_on, ends_on::text as ends_on,
             time_zone, repeat, reminder_minutes, updated_at::text as stamp, remind_at::text as remind_at,
             generation::text as generation, gone, live, actor_ids, actor_zones
      from events_due_reminding(${now.toISOString()}::timestamptz, ${from.at}::text::timestamptz, ${from.id}::uuid, ${most},
                                ${`{${full.join(',')}}`}::text::uuid[])`,
  )
  /* Every reminder due of the page, less those already sent — asked once. */
  const due = dueReminders(
    rows.filter((r) => !r.gone && r.live),
    now,
    grace,
    zoneOf,
  )
  const done = new Set<number>()
  if (due.length) {
    const said = await asWorker(
      (tx) => tx<{ i: number }[]>`
        select i from event_reminders_done(${due.map((d) => d.eventId)}::uuid[], ${due.map((d) => d.actorId)}::uuid[],
                                           ${due.map((d) => d.occursAt.toISOString())}::timestamptz[],
                                           ${now.toISOString()}::timestamptz, ${EVENT_REMIND_APART_MS}) as i`,
    )
    for (const r of said) done.add(r.i - 1)
  }
  const toSend = new Map<string, DueReminder[]>()
  for (const [i, d] of due.entries()) {
    if (done.has(i)) continue
    const list = toSend.get(d.eventId)
    if (list) list.push(d)
    else toSend.set(d.eventId, [d])
  }
  /* In order, each workspace up to its share; an event whose share or time
     ran out part-way, or one of whose notes failed, stays where it is. */
  let sent = 0
  let out = false
  const settled: Due[] = []
  for (const r of rows) {
    if (out) break
    let n = share.taken.get(r.workspace_id) ?? 0
    if (n >= share.most) continue
    n += 1
    let whole = true
    const notes = toSend.get(r.id) ?? []
    for (const [i, d] of notes.entries()) {
      /* The first note rides on the event's own share, so every event read is a step on. */
      if (i > 0) {
        if (n >= share.most) {
          whole = false
          break
        }
        n += 1
      }
      const said = await remindOfEvent(d)
      if (said === 'sent') sent += 1
      if (said === 'failed') whole = false
      if (spent()) {
        out = true
        if (i < notes.length - 1) whole = false
        break
      }
    }
    share.taken.set(r.workspace_id, n)
    if (whole) settled.push(r)
  }
  /* Each moved on to its next moment, after now: one gone, or in a project
     out of use, to never — its change, or the project's coming back, has it
     worked out again. */
  let moved = 0
  if (settled.length) {
    const next = settled.map((r) => (r.gone || !r.live ? 'infinity' : (nextReminder(r, now, zoneOf)?.toISOString() ?? 'infinity')))
    const wrote = await asWorker(
      (tx) => tx<{ id: string }[]>`
        select id from event_reminders_next(${settled.map((r) => r.id)}::uuid[], ${settled.map((r) => r.generation)}::text[]::bigint[],
                                            ${next}::text[]::timestamptz[]) as id`,
    )
    moved = wrote.length
  }
  const last = rows[rows.length - 1]
  return {
    sent,
    moved,
    next: !out && rows.length >= most && last ? { at: last.remind_at, id: last.id } : null,
    spent: out,
  }
}

/**
 * One pass: every event whose moment has come by `now`, page after page
 * while `budget` lasts — looked at after every note as well as every page —
 * and every reminder due of them sent; in rounds, each workspace up to
 * `share` a round, in events read and notes written, so one workspace's
 * backlog is read between everybody else's rather than ahead of it. A
 * round that reaches the end with a workspace that had its share starts
 * again from the oldest if it wrote anything — a note, or an event moved
 * on; one that wrote nothing would read the same again, and the pass ends
 * there. What is left when the budget is spent is the next pass's, oldest
 * first. The budget is measured on `clock`, in its units — a test gives
 * one that counts. Answers how many notes were written.
 */
export async function remindEventsDue(
  now = new Date(),
  grace = EVENT_REMIND_GRACE_MS,
  most = EVENT_REMIND_MOST,
  budget = EVENT_REMIND_BUDGET_MS,
  share = EVENT_REMIND_SHARE,
  clock: () => number = () => performance.now(),
): Promise<number> {
  const began = clock()
  const spent = () => clock() - began >= budget
  const zoneOf = zoneSpeller()
  const round: RemindShare = { taken: new Map(), most: share }
  let sent = 0
  let wrote = 0
  let after: RemindCursor | null = null
  do {
    const page = await remindPage(now, grace, after, most, zoneOf, round, spent)
    sent += page.sent
    if (page.spent) break
    wrote += page.sent + page.moved
    after = page.next
    if (!after && wrote > 0 && [...round.taken.values()].some((n) => n >= share)) {
      round.taken.clear()
      wrote = 0
      after = FIRST
    }
  } while (after && !spent())
  return sent
}

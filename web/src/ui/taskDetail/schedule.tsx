import { useEffect, useRef, useState } from 'react'
import { SCHEDULE_FAILURES_MOST, nextRunAt, type Repeat, type RepeatAt, type RepeatAtInput } from '@tracker/shared-schema'
import { SCHEDULE as W, scheduleSaid } from '../../words/schedule.js'
import { api, Refused } from '../../data/api.js'
import { format, goTo, type Route } from '../../data/route.js'
import { Icon } from '../glyphs.jsx'
import { Glass } from '../Glass.jsx'
import { Button, Hairline, Over, Fluid, Panel, Switch, inWindow } from '../kit.jsx'
import { writtenMoment } from '../RemindMe.jsx'

/**
 * A task that runs its agent at a time.
 *
 * `SchedulePick` is the fact under the due date: what it runs at, and a
 * menu to set it — what the task suggests, one press each, then the time
 * laid out to change and every hour after it. `ScheduleBlock` stands above
 * the runs while it has a time: the words, the next run, who set it, and
 * Run now.
 */

/** The menu's width, and its rows: six suggestions, the time, the hours, taking it off. */
const MENU_WIDTH = 280
const MENU_HEIGHT = 6 * 36 + 2 * 40 + 36 + 24

/** The reader's own zone, for what is said before the server answers. */
export function myZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return 'UTC'
  }
}

export type ScheduleChange = { repeat?: Repeat; repeat_at: RepeatAtInput | null }

/** What the task suggests: its own rule first when it has one, then the usual ones. */
function suggestions(rule: Repeat | null): { repeat: Repeat; at: RepeatAtInput }[] {
  const nine = { time: '09:00' }
  const out: { repeat: Repeat; at: RepeatAtInput }[] = []
  if (rule && rule.from !== 'done') out.push({ repeat: rule, at: nine })
  out.push(
    { repeat: { every: 'week', weekdays: [1, 2, 3, 4, 5] }, at: nine },
    { repeat: { every: 'day' }, at: nine },
    { repeat: { every: 'week', weekdays: [1] }, at: nine },
    { repeat: { every: 'day' }, at: { time: '00:00', hours: 1 } },
    { repeat: { every: 'month', day: 1 }, at: { time: '10:00' } },
  )
  const seen = new Set<string>()
  return out
    .filter((s) => {
      const key = scheduleSaid(s.repeat, { ...s.at, zone: myZone() })
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, 6)
}

export function SchedulePick({
  rule,
  at,
  paused = false,
  said,
  disabled = false,
  onPick,
}: {
  rule: Repeat | null
  at: RepeatAt | null
  /** It waits for somebody to set it again: the time it has, entered again, does. */
  paused?: boolean
  /** What this is the schedule of, for whoever cannot see the words. */
  said: string
  disabled?: boolean
  onPick: (change: ScheduleChange) => void
}) {
  const [open, setOpen] = useState<{ x: number; y: number; r: number } | null>(null)
  const self = useRef<HTMLButtonElement>(null)
  const [time, setTime] = useState(at?.time ?? '09:00')
  /* Whether somebody typed in the time since it was last shown. Leaving the
     field saves only that: a field focused and left, or the menu closed
     over it, saved the time it showed — on a task without a rule, *Every
     day at 09:00* — with nobody choosing it. */
  const typed = useRef(false)
  useEffect(() => {
    setTime(at?.time ?? '09:00')
    typed.current = false
  }, [at?.time])

  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null)
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [open])

  const face = rule && at ? scheduleSaid(rule, at) : W.none
  /* A change to the laid-out time keeps the days there are, or makes them every day. */
  const keep = (next: RepeatAtInput) =>
    onPick(rule && rule.from !== 'done' ? { repeat_at: next } : { repeat: { every: 'day' }, repeat_at: next })
  const below = open ? open.y + 6 + MENU_HEIGHT <= window.innerHeight : true

  return (
    <>
      <button
        ref={self}
        type="button"
        data-testid="task-schedule"
        data-schedule={at ? face : ''}
        aria-label={W.scheduleOf(said)}
        aria-haspopup="menu"
        aria-expanded={open !== null}
        disabled={disabled}
        onClick={() => {
          if (open) return setOpen(null)
          const box = self.current?.getBoundingClientRect()
          if (box) setOpen({ x: box.left, y: box.bottom, r: box.right })
        }}
        className="flex min-w-0 items-center gap-2 text-base"
        style={{ color: at ? 'var(--ink)' : 'var(--ink-3)' }}
      >
        <span className="truncate">{face}</span>
      </button>
      {open && <Over onClose={() => setOpen(null)} />}
      {open && (
        <div
          data-over
          data-schedule-menu
          role="menu"
          className="fixed z-40"
          style={{
            left: inWindow(open.x, MENU_WIDTH, open.r),
            top: below ? open.y + 6 : undefined,
            bottom: below ? undefined : window.innerHeight - open.y + 38,
            width: MENU_WIDTH,
          }}
        >
          <Glass data-fluid data-menu radius={16} className="overflow-hidden py-1">
            <Fluid />
            {suggestions(rule).map((s) => {
              const words = scheduleSaid(s.repeat, { ...s.at, zone: myZone() })
              const chosen = rule && at && words === face
              return (
                <button
                  key={words}
                  type="button"
                  role="menuitem"
                  data-row
                  data-schedule-pick={words}
                  onClick={() => {
                    setOpen(null)
                    onPick({ repeat: s.repeat, repeat_at: s.at })
                  }}
                  className="flex w-full items-center gap-3 px-3 text-left text-base text-ink"
                  style={{ height: 'var(--row-h)' }}
                >
                  <span className="min-w-px flex-1 truncate">{words}</span>
                  {chosen && <Icon name="tasks" size={14} className="text-ink-2" />}
                </button>
              )
            })}
            <Hairline inset={12} />
            {/* The time, and every hour after it — one height whatever is set,
                so nothing moves under the pointer. */}
            <div className="flex h-10 items-center gap-3 px-3">
              <span className="min-w-px flex-1 text-base text-ink">{W.at}</span>
              <input
                data-testid="schedule-time"
                type="time"
                aria-label={W.time}
                value={time}
                onChange={(e) => {
                  if (!e.target.value) return
                  typed.current = true
                  setTime(e.target.value)
                }}
                onBlur={() => {
                  if (!typed.current || (time === at?.time && !paused)) return
                  typed.current = false
                  keep({ time, ...(at?.hours ? { hours: at.hours } : {}) })
                }}
                onKeyDown={(e) => {
                  /* Enter is a press: it saves what the field says. */
                  if (e.key !== 'Enter' || (time === at?.time && !paused)) return
                  typed.current = false
                  keep({ time, ...(at?.hours ? { hours: at.hours } : {}) })
                }}
                className="h-8 w-[104px] shrink-0 rounded-[var(--r-row)] px-2 text-base tabular-nums bg-track text-ink"
              />
            </div>
            <label className="flex h-10 items-center gap-3 px-3">
              <span className="min-w-px flex-1 text-base text-ink">{W.hourly}</span>
              <Switch
                testId="schedule-hourly"
                said={W.hourly}
                on={Boolean(at?.hours)}
                onChange={(on) => keep({ time, ...(on ? { hours: 1 } : {}) })}
              />
            </label>
            {at && (
              <>
                <Hairline inset={12} />
                <button
                  type="button"
                  role="menuitem"
                  data-row
                  data-schedule-pick="none"
                  onClick={() => {
                    setOpen(null)
                    onPick({ repeat_at: null })
                  }}
                  className="flex w-full items-center gap-3 px-3 text-left text-base"
                  style={{ height: 'var(--row-h)', color: 'var(--ink-2)' }}
                >
                  <span className="min-w-px flex-1 truncate">{W.takeOff}</span>
                </button>
              </>
            )}
          </Glass>
        </div>
      )}
    </>
  )
}

/** An agent's settings, where How it's reached offers a runner. */
const settingsOf = (actorId: string): Route => ({ view: 'members', actorId, tab: 'settings' })

/**
 * The schedule above the runs, while the task has a time: what it runs at,
 * when next and who set it, and Run now for whoever may.
 */
export function ScheduleBlock({
  taskId,
  title,
  rule,
  at,
  nextAt,
  stoppedAt = null,
  setBy,
  canRun,
  canTry = false,
  unwoken = null,
}: {
  taskId: string
  title: string
  rule: Repeat
  at: RepeatAt
  nextAt: string | null
  /** When it was stopped for failing five times in a row. */
  stoppedAt?: string | null
  setBy: string | null
  canRun: boolean
  /** Try run: an agent on it whose runner can start a trial, which changes nothing. */
  canTry?: boolean
  /** An agent on it that nothing starts — reached through MCP alone — whose
      settings say how to give it a runner. */
  unwoken?: { id: string; name: string } | null
}) {
  const [said, setSaid] = useState<{ words: string; bad: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  // biome-ignore lint/correctness/useExhaustiveDependencies: another task starts the block again
  useEffect(() => setSaid(null), [taskId])
  /* A next run that has come and gone while the task was open is worked
     out again here, by the same arithmetic the worker uses, rather than
     read again. */
  const next = nextAt && Date.parse(nextAt) <= Date.now() ? new Date(nextRunAt(rule, at, Date.now())).toISOString() : nextAt
  const second = next
    ? [W.next(writtenMoment(next)), setBy ? W.setBy(setBy) : null].filter(Boolean).join(' · ')
    : stoppedAt
      ? W.stopped(SCHEDULE_FAILURES_MOST)
      : W.paused
  return (
    <section data-task-schedule className="flex shrink-0 flex-col gap-2">
      <Panel>
        <div className="flex items-center gap-3 px-4 py-3">
          <span className="flex size-6 shrink-0 items-center justify-center text-ink-3" aria-hidden>
            <Icon name="repeat" size={16} />
          </span>
          <div className="flex min-w-px flex-1 flex-col">
            <span data-schedule-said className="truncate text-base font-medium text-ink">
              {scheduleSaid(rule, at)}
            </span>
            {/* Why it waits is read whole: what to do is its end. */}
            <span data-schedule-next className={`text-sm text-ink-3 tabular-nums ${next ? 'truncate' : ''}`}>
              {second}
            </span>
          </div>
          {canRun && canTry && (
            <Button
              data-testid="schedule-try-run"
              aria-label={W.tryRunOf(title)}
              title={W.tryRunOf(title)}
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                setSaid(null)
                try {
                  await api(`/tasks/${taskId}/try`, { method: 'POST' })
                  setSaid({ words: W.tried, bad: false })
                } catch (e) {
                  const status = e instanceof Refused ? e.status : 0
                  setSaid({ words: status === 409 ? W.cantTry : W.couldntTry, bad: true })
                } finally {
                  setBusy(false)
                }
              }}
            >
              {W.tryRun}
            </Button>
          )}
          {canRun && (
            <Button
              data-testid="schedule-run-now"
              aria-label={W.runNowOf(title)}
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                setSaid(null)
                try {
                  await api(`/tasks/${taskId}/run`, { method: 'POST' })
                  setSaid({ words: W.ran, bad: false })
                } catch (e) {
                  const status = e instanceof Refused ? e.status : 0
                  setSaid({ words: status === 429 ? W.tooSoon : status === 409 ? W.agentPaused : W.couldntRun, bad: true })
                } finally {
                  setBusy(false)
                }
              }}
            >
              {W.runNow}
            </Button>
          )}
        </div>
        {/* Under the words, in their column: the icon's 24 and the gap's 12
            past the panel's 16. */}
        {unwoken && (
          <p data-schedule-checks-in className="-mt-1 pr-4 pb-3 pl-13 text-sm text-ink-3">
            {W.checksIn(unwoken.name)}{' '}
            <a
              href={format(settingsOf(unwoken.id))}
              data-schedule-set-up-runner
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
                e.preventDefault()
                goTo(settingsOf(unwoken.id))
              }}
              className="font-medium text-accent"
            >
              {W.setUpRunner}
            </a>
          </p>
        )}
      </Panel>
      {said && (
        <p role={said.bad ? 'alert' : 'status'} className={`px-1 text-sm ${said.bad ? 'text-danger' : 'text-ink-3'}`}>
          {said.words}
        </p>
      )}
    </section>
  )
}

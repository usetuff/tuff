import type { Repeat, RepeatAt } from '@tracker/shared-schema'
import { say } from '../data/words.js'
import { repeatSaid } from './repeat.js'

/**
 * A task that runs its agent at a time.
 * As the scheduled messages say it (*Programmer*, *Programmée*), and the
 * rule in the repeat's own words with the time after it: *Every weekday
 * at 09:00*, *Tous les jours ouvrés à 09:00*.
 */
export const SCHEDULE = say('schedule', 'SCHEDULE', {
  /* The fact's label, under the due date. */
  fact: 'Schedule',
  none: 'Not scheduled',
  scheduleOf: (what: string) => `Schedule for ${what}`,
  /* The menu: what the task suggests, then the time laid out to change. */
  at: 'At',
  time: 'Time',
  hourly: 'Every hour after it',
  takeOff: 'Don’t run at a time',
  /* The block above the runs. */
  next: (when: string) => `Next run: ${when}`,
  setBy: (name: string) => `Set by ${name}`,
  paused: 'Paused. Set the time again to restart it.',
  /* Five times in a row its runs failed. */
  stopped: (n: number) => `Stopped after ${n} failed runs in a row. Set the time again to restart it.`,
  /* Under the next run, for an agent reached through MCP alone, which
     nothing starts. */
  checksIn: (name: string) => `${name} does this the next time it checks its tasks.`,
  setUpRunner: 'Set up a runner',
  /* At the foot of the due date's Repeat panel, on a task whose repeat has
     a time: these days are the Schedule row's. */
  inRepeat: (said: string) => `Schedule: ${said}`,
  runNow: 'Run now',
  runNowOf: (what: string) => `Run ${what} now`,
  ran: 'Started. Its agent will pick it up soon.',
  tooSoon: 'It ran less than 15 minutes ago. Try again later.',
  couldntRun: 'Couldn’t run it. Try again.',
  /* Run now on a task its agent is paused on. */
  agentPaused: 'Its agent is paused on this task. Press Continue to let it go on.',
  /* Try run, beside Run now: the agent reads and says what it would do,
     and changes nothing. */
  tryRun: 'Try run',
  tryRunOf: (what: string) => `Try a run of ${what}: the agent changes nothing and says what it would do`,
  tried: 'Trial started. Its agent will say what it would do, and change nothing.',
  cantTry: 'No agent here can do a trial now. One may already be working on this task.',
  couldntTry: 'Couldn’t start the trial. Try again.',
  /* Why a run began, in the task's runs. */
  scheduledBy: (name: string) => `On schedule · set by ${name}`,
  runNowBy: (name: string) => `Run now by ${name}`,
  tryRunBy: (name: string) => `Try run by ${name}`,
  /* A trial's last message, under its steps. */
  wouldDo: 'What it would do',
  /* Under it: the answer is no more private than a comment. */
  wouldDoSeen: 'Everyone who can see this task can read this.',
  /* How a trial ended, when it did not answer. */
  trialGaveWay: 'Stopped: a real run took its place',
  trialUnsupported: 'Its CLI can’t do a trial run',
  trialNoToken: 'The trial couldn’t get its read-only access',
  missed: 'Skipped: its runner wasn’t connected',
  skipped: 'Skipped',
  /* The rule and its time in words: *Every weekday at 09:00*, *Every
     hour*, *Every day, every 2 hours from 08:00*. The days are the
     repeat's own words (`repeatSaid`); each language puts the time to them. */
  said: (at: TimeWords): string => {
    if (at.hours) {
      if (at.daily && at.hours === 1 && at.clock === '00:00') return 'Every hour'
      const every = at.hours === 1 ? 'every hour' : `every ${at.hours} hours`
      return `${at.days}, ${every} from ${at.time}`
    }
    return `${at.days} at ${at.time}`
  },
})

/** What a language's `SCHEDULE.said` is handed. */
export type TimeWords = {
  /** The days, as the repeat says them: *Every weekday*. */
  days: string
  /** The time, with its zone when it is not the reader's: `09:00 (Europe/Paris)`. */
  time: string
  /** The time alone, as kept: `09:00`. */
  clock: string
  /** Every how many hours after it, or none. */
  hours: number | undefined
  /** Whether the days are every day. */
  daily: boolean
}

/** The zone said after a time, when it is not the reader's own: `09:00 (Europe/Paris)`. */
function zoned(time: string, zone: string): string {
  let mine = 'UTC'
  try {
    mine = Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {}
  return zone === mine ? time : `${time} (${zone})`
}

/** The rule and its time in words, in the page's language — `SCHEDULE.said`. */
export const scheduleSaid = (rule: Repeat, at: Pick<RepeatAt, 'time' | 'zone' | 'hours'>): string =>
  SCHEDULE.said({
    days: repeatSaid(rule),
    time: zoned(at.time, at.zone),
    clock: at.time,
    hours: at.hours ?? undefined,
    daily: rule.every === 'day' && (rule.interval ?? 1) === 1,
  })

import { LOCALE, one, say } from '../data/words.js'

/** A run's window over its task — `ui/taskDetail/runWindow.tsx`. */
export const RUN_WINDOW = say('runWindow', 'RUN_WINDOW', {
  /* The block's head, which opens it. */
  open: (name: string) => `Open ${name}’s run`,
  title: (name: string) => `${name}’s run`,
  close: 'Close',
  /* Why it started, beyond what the block already says. */
  passedBy: (name: string) => `Moved into its list by ${name}`,
  unblockedBy: (name: string) => `Unblocked by ${name}`,
  messageFrom: (name: string) => `Message from ${name}`,
  /* When, and how long. */
  startedAt: (when: string) => `Started ${when}`,
  took: (time: string) => `Took ${time}`,
  going: (time: string) => `Working for ${time}`,
  on: (machine: string) => `on ${machine}`,
  /* What it produced. */
  files: (n: number) => (one(n) ? `${n} file changed` : `${n} files changed`),
  commands: (n: number) => (one(n) ? `${n} command` : `${n} commands`),
  showFiles: 'Show the files it changed',
  showCommands: 'Show the commands it ran',
  /* The strip's lanes. */
  model: 'Model',
  tools: 'Tools',
  /* The filter. */
  show: 'Show',
  all: 'All',
  messages: 'Messages',
  toolsFilter: 'Tools',
  filesFilter: 'Files',
  commandsFilter: 'Commands',
  errors: 'Errors',
  find: 'Find in this run',
  someOf: (n: number, of: number) => `${n} of ${of} steps`,
  noMatch: 'No steps match.',
  /* A long detail, folded. */
  showAll: (n: number) => `Show all ${n} lines`,
  showLess: 'Show less',
})

const tenths = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** How long a step took, short: `<0.1 s`, `2.6 s`, `14 s`, `3 min 05 s`. */
export function stepTook(ms: number): string {
  if (ms < 100) return `<${tenths.format(0.1)} s`
  if (ms < 10_000) return `${tenths.format(Math.floor(ms / 100) / 10)} s`
  return spanSaid(ms)
}

/** How long something took, to the second: `41 s`, `4 min 06 s`, `1 h 12 min`. */
export function spanSaid(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s < 60) return `${s} s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} min ${String(s % 60).padStart(2, '0')} s`
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`
}

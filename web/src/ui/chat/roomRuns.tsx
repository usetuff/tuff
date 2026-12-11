import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../data/api.js'
import { recall, remember } from '../../data/memory.js'
import { type Run, type Step, asLine, isLive, readRoomRuns, readRun, readRunAlone } from '../../data/runs.js'
import { RUNS as R } from '../../words/runs.js'
import { Popover } from '../kit.jsx'
import { StepList, failedSaid, stateSaid, took, useNow } from '../taskDetail/runs.jsx'

/*
 * An agent reached by runner at work on a message in a room.
 *
 * Somebody wrote to it, in a direct conversation or by naming it in a
 * channel or a thread, and nothing said it had taken the message. Now the
 * slot under the line, where who is typing is said, says *Claude Code is
 * working… · 1 min* and the step it is on, with Stop; pressed, it opens
 * the run's steps. The room's open runs are read when it opens and again
 * when its socket says `agent.working` — every change of a run in the room,
 * and its steps at most every few seconds — once for a burst of them. A run that ends badly leaves a quiet line for a few
 * seconds; one that is done goes, and its answer is the message.
 */

/** How long a run that failed or was stopped is still said. */
const ENDED_STAYS = 5000

export type Ended = { run: Run; until: number }

/** The room's runs under way, and the ones that just ended badly. */
export function useRoomRuns(roomId: string | null) {
  const key = roomId ? `room-runs:${roomId}` : null
  const [runs, setRuns] = useState<Run[]>(() => (key ? (recall<Run[]>(key) ?? []) : []))
  const [ended, setEnded] = useState<Ended[]>([])
  const runsRef = useRef(runs)
  runsRef.current = runs
  const asked = useRef(0)

  /* How one that left the list ended: a quiet line if it failed or was
     stopped, nothing if it is done — the answer is the message. */
  const settle = useCallback(async (id: string) => {
    const r = await readRunAlone(id).catch(() => null)
    if (!r || (r.run.state !== 'failed' && r.run.state !== 'stopped')) return
    setEnded((had) => [...had.filter((e) => e.run.id !== id), { run: r.run, until: Date.now() + ENDED_STAYS }])
  }, [])

  const read = useCallback(async () => {
    if (!roomId) return
    const n = ++asked.current
    const page = await readRoomRuns(roomId).catch(() => null)
    /* Only the newest answer: two words close together must not land the
       older one last. */
    if (!page || n !== asked.current) return
    const had = runsRef.current
    const now = new Set(page.runs.map((r) => r.id))
    remember(`room-runs:${roomId}`, page.runs)
    setRuns(page.runs)
    for (const r of had) if (!now.has(r.id)) void settle(r.id)
  }, [roomId, settle])

  /* On the socket's word, read once for a burst of them: every working
     agent in the room says its steps every few seconds, and every window
     with the room open reads the list again on each — as the board does
     (`taskRuns.ts`). The last word always gets its read. */
  const soon = useRef<ReturnType<typeof setTimeout> | null>(null)
  const readSoon = useCallback(() => {
    if (soon.current) return
    soon.current = setTimeout(() => {
      soon.current = null
      void read()
    }, 300)
  }, [read])
  // biome-ignore lint/correctness/useExhaustiveDependencies: a different room drops the read the last one held back
  useEffect(
    () => () => {
      if (soon.current) clearTimeout(soon.current)
      soon.current = null
    },
    [roomId],
  )

  /* Another room: what it showed last, then its own answer in place. */
  // biome-ignore lint/correctness/useExhaustiveDependencies: a different room starts again
  useEffect(() => {
    setRuns(roomId ? (recall<Run[]>(`room-runs:${roomId}`) ?? []) : [])
    setEnded([])
    void read()
  }, [roomId])

  /* And again every fifteen seconds while one is going, for a word the
     socket missed. */
  useEffect(() => {
    if (!runs.some(isLive)) return
    const t = setInterval(() => void read(), 15_000)
    return () => clearInterval(t)
  }, [runs, read])

  /* The next ended line to go, gone when its time comes. */
  useEffect(() => {
    if (ended.length === 0) return
    const next = Math.min(...ended.map((e) => e.until)) - Date.now()
    const t = setTimeout(() => setEnded((had) => had.filter((e) => e.until > Date.now())), Math.max(0, next) + 50)
    return () => clearTimeout(t)
  }, [ended])

  /* Stop, said at once: a queued run ends here, a running one says it is
     stopping until its runner hears. */
  const stop = useCallback(async (run: Run) => {
    const was = runsRef.current
    if (run.state === 'queued') {
      setRuns(was.filter((r) => r.id !== run.id))
      setEnded((had) => [...had, { run: { ...run, state: 'stopped', can_stop: false }, until: Date.now() + ENDED_STAYS }])
    } else {
      setRuns(was.map((r) => (r.id === run.id ? { ...r, stop_asked: true, can_stop: false } : r)))
    }
    try {
      await api(`/runs/${run.id}/stop`, { method: 'POST' })
    } catch {
      setRuns(was)
      setEnded((had) => had.filter((e) => e.run.id !== run.id))
    }
  }, [])

  return { runs, ended, read, readSoon, stop }
}
export type RoomRuns = ReturnType<typeof useRoomRuns>

/** Whether a message belongs on this line: the room's own, or a thread's — as an agent at work does. */
function on(t: string | null, message: string | null | undefined, thread: string | null) {
  return thread === null ? t === null : t === thread || (t === null && message === thread)
}
const here = (r: Run, thread: string | null) => on(r.thread_id ?? null, r.message_id, thread)

/**
 * A run as this line says it: `handed` — a message here was handed to it
 * while it works, and its CLI reads it between steps; `behind` — a run
 * waiting for the one under way, as a CLI that takes no message while it
 * works makes it.
 */
export type RunHere = Run & { line?: 'handed' | 'behind' }
/* One object a run and a way of saying it, so a line drawn again is the same run. */
const tagged = new WeakMap<Run, Map<string, RunHere>>()
function tag(r: Run, line: 'handed' | 'behind'): RunHere {
  let m = tagged.get(r)
  if (!m) tagged.set(r, (m = new Map()))
  let t = m.get(line)
  if (!t) m.set(line, (t = { ...r, line }))
  return t
}

/** The run to say on this line, and an ended one when none is going. */
export function runHere(runs: RoomRuns | undefined, thread: string | null): { run: RunHere | null; ended: Run | null } {
  if (!runs) return { run: null, ended: null }
  const live = runs.runs.filter(isLive)
  /* A message here handed to a run at work, wherever that run began. */
  const handed = live.find((r) => r.state === 'running' && !r.stop_asked && r.handed && on(r.handed.thread_id, r.handed.message_id, thread))
  if (handed) return { run: tag(handed, 'handed'), ended: null }
  const run = live.find((r) => here(r, thread)) ?? null
  const behind = run?.state === 'queued' && live.some((o) => o.id !== run.id && o.agent_id === run.agent_id && o.state === 'running')
  const ended = run ? null : (runs.ended.find((e) => here(e.run, thread))?.run ?? null)
  return { run: run && behind ? tag(run, 'behind') : run, ended }
}

/** What an ended run says, quietly. */
export function endedSaid(r: Run): string {
  return r.state === 'failed' ? R.roomFailed(r.agent_name, failedSaid(r)) : R.roomStopped(r.agent_name)
}

/** What a run under way says: will start soon or its place in line, working for so long, stopping — or that it has the message. */
function goingSaid(r: RunHere, now: number): string {
  if (r.state === 'queued') {
    if (r.line === 'behind') return R.roomBehind(r.agent_name)
    /* Waiting for its agent's other runs: where it stands. */
    return r.place ? R.roomInLine(r.agent_name, r.place) : R.roomQueued(r.agent_name)
  }
  if (r.stop_asked) return R.roomStopping(r.agent_name)
  if (r.line === 'handed') return R.roomHanded(r.agent_name)
  const ms = now - Date.parse(r.started_at ?? r.queued_at)
  /* Minutes, not seconds: a number turning over every second under the
     line is a thing to look at, and this is not. */
  return R.roomWorking(r.agent_name, ms >= 60_000 ? took(ms) : null)
}

/**
 * The line itself, a line tall: what it is doing and the step it is on,
 * pressed for its steps; Stop for whoever may stop it.
 */
export function RunLine({ run, onStop, gone = false }: { run: RunHere; onStop: (r: Run) => void; gone?: boolean }) {
  const now = useNow(run.state === 'running' && !gone)
  const [open, setOpen] = useState(false)
  const [steps, setSteps] = useState<Step[] | null>(() => recall<Step[]>(`run-steps:${run.id}`))
  const openRef = useRef(open)
  openRef.current = open
  const stepsRef = useRef(steps)
  stepsRef.current = steps

  /* Read, and the ones since when some are here already. */
  const readSteps = useCallback(async () => {
    const id = run.id
    const k = `run-steps:${id}`
    const had = recall<Step[]>(k) ?? []
    const last = had.length ? had[had.length - 1]!.seq : undefined
    const r = await readRun(id, last).catch(() => null)
    if (!r) return null
    const all = [...had.filter((s) => !r.steps.some((n) => n.seq === s.seq)), ...r.steps].sort((a, b) => a.seq - b.seq)
    remember(k, all)
    setSteps(all)
    return all
  }, [run.id])

  /* A new step while they are open: the ones since. */
  // biome-ignore lint/correctness/useExhaustiveDependencies: read when the run says more
  useEffect(() => {
    if (open) void readSteps()
  }, [run.step?.seq, run.state])

  /* Opened whole: with its steps, read ahead on the pointer, or waited for
     a moment before the panel is drawn at all. */
  const press = async () => {
    if (open) return setOpen(false)
    if (stepsRef.current === null) {
      await Promise.race([readSteps(), new Promise((r) => setTimeout(r, 400))])
    } else void readSteps()
    setOpen(true)
  }

  const step = run.step ? asLine(run.step.title) : ''
  const said = goingSaid(run, now)
  return (
    <div
      data-room-run={run.id}
      data-run-state={run.state}
      data-run-line={run.line}
      className="flex h-5 min-w-px flex-1 items-center"
      style={gone ? { pointerEvents: 'none' } : undefined}
    >
      {/* The panel hangs from here, a point at the start of the line: no
          width, so nothing beside it moves. */}
      <Popover label={null} open={open} onOpenChange={setOpen} width={360} panelLabel={R.roomSteps(run.agent_name)}>
        {() => (
          <div data-room-run-steps className="flex max-h-[400px] flex-col overflow-y-auto">
            <div className="flex flex-col px-4 pt-3 pb-2">
              <span className="truncate text-base font-medium text-ink">{run.agent_name}</span>
              <span className="truncate text-sm text-ink-3 tabular-nums">{stateSaid(run, now)}</span>
            </div>
            <StepList steps={steps} />
          </div>
        )}
      </Popover>
      <button
        type="button"
        data-testid="room-run-open"
        aria-expanded={open}
        title={step ? `${said} · ${step}` : said}
        onPointerEnter={() => {
          if (stepsRef.current === null) void readSteps()
        }}
        onClick={() => void press()}
        /* One line, and what does not fit on it wraps to a second one the
           line's height clips away: the step, with its dot, where it would
           have room for a letter or two — "W…" says nothing. */
        className="flex h-5 min-w-px flex-1 flex-wrap items-center gap-x-2 overflow-hidden text-left"
      >
        <span data-run-said className="h-5 max-w-full shrink-0 truncate tabular-nums text-ink-2">
          {said}
        </span>
        {/* What it is doing and the step it is on are two things: a dot between them, as the title writes them. */}
        {step && (
          <span className="flex h-5 min-w-24 flex-1 basis-24 items-center gap-2">
            <span aria-hidden="true" className="shrink-0 text-ink-3">
              ·
            </span>
            <span data-run-step className="min-w-px truncate text-ink-3">
              {step}
            </span>
          </span>
        )}
      </button>
      {run.can_stop && (
        <button
          type="button"
          data-testid="room-run-stop"
          aria-label={R.stopOf(run.agent_name)}
          onClick={() => onStop(run)}
          className="-mr-2 ml-2 flex h-5 shrink-0 items-center rounded-[var(--r-field)] px-2 text-sm font-medium text-ink-2"
          data-control
        >
          {R.stop}
        </button>
      )}
    </div>
  )
}

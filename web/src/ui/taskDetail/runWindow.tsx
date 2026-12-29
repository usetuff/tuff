import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cliName } from '../../data/clis.js'
import { closeRun, runOf, useRunOpen } from '../../data/route.js'
import {
  type Filter,
  type Kept,
  FILTERS,
  actOf,
  countsOf,
  endOf,
  folded,
  gistOf,
  keptRun,
  lengthsOf,
  narrowed,
  offsetSaid,
  producedOf,
  readKept,
  startOf,
  stripOf,
  toolOf,
} from '../../data/runWindow.js'
import { type Run, type Step, asLine, isLive } from '../../data/runs.js'
import { asDollars, asTokens } from '../../data/spend.js'
import { shortDay, time, inList } from '../../data/words.js'
import { RUNS as R } from '../../words/runs.js'
import { RUN_WINDOW as W, spanSaid, stepTook } from '../../words/runWindow.js'
import { Icon } from '../glyphs.jsx'
import { Avatar, Button, Find, Scrim, Segments, Select, usePhone } from '../kit.jsx'
import { HoldButtons, NoSteps, type RunActs, reasonSaid, took, useNow } from './runs.jsx'

/**
 * A run's window over its task.
 *
 * The task's address with `?run=<id>`: a summary at the head (why it
 * started and who started it, when and how long, the CLI and the model,
 * tokens and cost, what it produced), a strip of where the time went, and
 * every step on a line with its time — searched and filtered here, on the
 * steps the window holds. A fixed height from the first frame; drawn only
 * once its steps are here, or 400 ms have gone. Agent text is drawn as
 * text: React escapes it, and nothing here is HTML or Markdown.
 */

/** Opens over the task when the address says `?run=`; the task's own runs give it what is live. */
export function RunWindowAt({ taskId, runs, acts }: { taskId: string; runs: Run[]; acts?: RunActs }) {
  const open = useRunOpen()
  /* Read on every drawing too: a move made elsewhere (the palette) drops
     the parameter without telling this hook. */
  const id = open && runOf() === open ? open : null
  if (!id) return null
  return <RunWindow key={id} runId={id} taskId={taskId} listed={runs.find((r) => r.id === id) ?? null} acts={acts} />
}

const STATE_TONE = {
  queued: 'var(--ink-3)',
  running: 'var(--accent)',
  done: 'var(--gh-open)',
  failed: 'var(--danger)',
  stopped: 'var(--ink-2)',
} as const
const STATE_SAID = {
  queued: () => R.outcomeQueued,
  running: () => R.outcomeRunning,
  done: () => R.outcomeDone,
  failed: () => R.outcomeFailed,
  stopped: () => R.outcomeStopped,
} as const
const FILTER_SAID: Record<Filter, () => string> = {
  all: () => W.all,
  messages: () => W.messages,
  tools: () => W.toolsFilter,
  files: () => W.filesFilter,
  commands: () => W.commandsFilter,
  errors: () => W.errors,
}

/** A step's glyph: a thought, a message, a command, a file, any other tool, an error. */
function glyphOf(s: Step) {
  if (s.kind === 'thought') return 'spark' as const
  if (s.kind === 'text') return 'bubble' as const
  if (s.kind === 'error') return 'flag' as const
  const a = actOf(s)
  return a === 'command' ? ('prompt' as const) : a ? ('doc' as const) : ('bolt' as const)
}

/** Why it started — the block's words, and the two only the run's `why` can say. */
function whySaid(r: Run): string {
  /* Started in a terminal: the machine is on the line below, beside the CLI. */
  if (r.via === 'hooks') return R.inTerminal
  const by = r.by_name ?? '—'
  if (!r.run_now && !r.scheduled_for && !r.trial) {
    if (r.why === 'passed') return W.passedBy(by)
    if (r.why === 'unblocked') return W.unblockedBy(by)
    if (r.object_type === 'conversation' && r.reason === 'mentioned') return W.messageFrom(by)
  }
  return reasonSaid(r)
}

/** When it started: a time today, a day and a time before. */
function whenSaid(at: string): string {
  const d = new Date(at)
  const today = new Date().toDateString() === d.toDateString()
  const clock = time(d, { hour: '2-digit' })
  if (today) return clock
  return `${shortDay(d)}, ${clock}`
}

/** The words lit where they are found — as text, never as markup. */
function Lit({ text, words }: { text: string; words: string }) {
  const q = folded(words.trim())
  if (!q) return <>{text}</>
  const f = folded(text)
  /* Folding keeps a string's length only when nothing was taken off; where
     it was not, the line is drawn unlit rather than lit in the wrong place. */
  if (f.length !== text.length) return <>{text}</>
  const out: React.ReactNode[] = []
  let at = 0
  for (let i = f.indexOf(q); i !== -1; i = f.indexOf(q, i + q.length)) {
    if (i > at) out.push(text.slice(at, i))
    out.push(
      <mark key={i} data-lit className="rounded-[var(--r-row)] bg-accent-soft text-ink">
        {text.slice(i, i + q.length)}
      </mark>,
    )
    at = i + q.length
  }
  out.push(text.slice(at))
  return <>{out}</>
}

/** A detail is folded past this many lines, with a press to see all of it. */
const FOLD_LINES = 12

function RunWindow({ runId, taskId, listed, acts }: { runId: string; taskId: string; listed: Run | null; acts?: RunActs | undefined }) {
  const remembered = keptRun(runId)
  const [kept, setKept] = useState<Kept | null>(() => (remembered && remembered.run.object_id === taskId ? remembered : null))
  const [waited, setWaited] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [words, setWords] = useState('')
  const [opened, setOpened] = useState<ReadonlySet<number>>(() => new Set())
  const [whole, setWhole] = useState<ReadonlySet<number>>(() => new Set())
  const phone = usePhone()

  /* What the task's runs say of it is the newest word on its state; the
     window's own read carries the steps. */
  const run: Run | null = kept ? (listed ? { ...kept.run, ...listed } : kept.run) : listed
  const steps = kept?.steps ?? []
  const going = run ? isLive(run) : false
  const now = useNow(run?.state === 'running' || Boolean(run?.paused))
  /* What a press of Pause, Continue or Stop here could not do. */
  const [refused, setRefused] = useState<string | null>(null)

  const lastSeq = useRef(-1)
  lastSeq.current = steps.length ? steps[steps.length - 1]!.seq : -1

  /* Read when it opens; what was kept is drawn meanwhile. A run that is not
     this task's, or that the reader cannot see, opens nothing. */
  useEffect(() => {
    let alive = true
    const t = setTimeout(() => alive && setWaited(true), 400)
    void readKept(runId).then((k) => {
      if (!alive) return
      if (k === 'gone' || (k && k.run.object_id !== taskId)) {
        closeRun()
        return
      }
      if (k) setKept(k)
      setWaited(true)
    })
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [runId, taskId])

  /* A live run says more: read on from the last step when the task's runs
     say its count moved or its state changed, and every fifteen seconds
     while it goes, for a task opened where no project's socket listens. */
  const count = Number(listed?.steps_count ?? 0)
  const state = listed?.state
  const readOn = useCallback(() => {
    if (lastSeq.current < 0 && !keptRun(runId)) return
    void readKept(runId, lastSeq.current).then((k) => {
      if (k && k !== 'gone' && k.run.object_id === taskId) setKept(k)
    })
  }, [runId, taskId])
  // biome-ignore lint/correctness/useExhaustiveDependencies: the count and the state are what say there is more
  useEffect(() => {
    readOn()
  }, [count, state, readOn])
  useEffect(() => {
    if (!going) return
    const t = setInterval(readOn, 15_000)
    return () => clearInterval(t)
  }, [going, readOn])

  /* Shut the way it opened, then gone — the dialog's `[data-leaving]`. */
  const leave = useCallback(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return closeRun()
    setLeaving(true)
    setTimeout(closeRun, 160)
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      leave()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [leave])

  const shown = useMemo(() => narrowed(steps, filter, words), [steps, filter, words])
  const counts = useMemo(() => countsOf(steps), [steps])
  const made = useMemo(() => producedOf(steps), [steps])
  const start = run ? startOf(run, steps) : 0
  const end = run ? endOf(run, now) : 0
  const lengths = useMemo(() => {
    const all = lengthsOf(steps, end)
    return new Map(steps.map((s, i) => [s.seq, all[i] ?? 0]))
  }, [steps, end])

  /* The foot is followed: a reader there stays there as steps arrive; one
     scrolled up is left where they are. A run going opens at its foot. */
  const list = useRef<HTMLDivElement>(null)
  const atFoot = useRef(going)
  const onScroll = () => {
    const el = list.current
    if (el) atFoot.current = el.scrollHeight - el.scrollTop - el.clientHeight < 8
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new step is what moves the foot
  useLayoutEffect(() => {
    const el = list.current
    if (el && atFoot.current) el.scrollTop = el.scrollHeight
  }, [shown.length, waited])

  if (!run || (!kept && !waited)) return null

  const toggle = (set: typeof setOpened, seq: number) =>
    set((had) => {
      const next = new Set(had)
      if (next.has(seq)) next.delete(seq)
      else next.add(seq)
      return next
    })
  const pick = (f: Filter) => setFilter((was) => (was === f && f !== 'all' ? 'all' : f))

  const tokens = run.tokens ? run.tokens.input + run.tokens.output + (run.tokens.cache_read ?? 0) + (run.tokens.cache_write ?? 0) : 0
  const tookSaid = run.started_at
    ? going
      ? W.going(spanSaid(now - Date.parse(run.started_at)))
      : W.took(spanSaid(end - Date.parse(run.started_at)))
    : null
  /* Paused, it says so first, as the block does. */
  const pausedSaid = run.paused ? R.pausedBy(run.paused.by_name ?? '—', took(now - Date.parse(run.paused.at))) : null
  const when = [pausedSaid, run.started_at ? W.startedAt(whenSaid(run.started_at)) : null, tookSaid]
  const cli = [
    run.cli ? [cliName(run.cli), run.cli_version].filter(Boolean).join(' ') : null,
    run.model ?? null,
    run.machine ? W.on(run.machine) : null,
  ]
  const spend = [tokens > 0 ? R.tokens(asTokens(tokens)) : null, run.cost_usd != null && run.cost_usd > 0 ? asDollars(run.cost_usd) : null]
  const facts = phone
    ? [[whySaid(run)], [...when, ...spend], cli]
    : [
        [whySaid(run), ...when],
        [...cli, ...spend],
      ]
  const strip = stripOf(steps, start, end, going)
  const files = made.files.length + made.unnamed
  const named = inList(made.files.slice(0, 3)) + (made.files.length > 3 ? ` +${made.files.length - 3}` : '')

  const body = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={W.title(run.agent_name)}
      data-testid="run-window"
      className="flex min-h-0 flex-1 flex-col"
    >
      {phone && (
        <div data-sheet-bar className="flex shrink-0 items-center gap-2 pt-3 pr-4 pb-2">
          <Button data-testid="run-window-close" onClick={leave}>
            {W.close}
          </Button>
        </div>
      )}
      <div className={`flex shrink-0 items-center gap-3 px-4 ${phone ? 'pt-1' : 'pt-4'} pb-2`}>
        <Avatar id={run.agent_id} name={run.agent_name} url={run.agent_avatar_url} size={24} on="var(--surface)" />
        <span className="min-w-px truncate text-base font-medium text-ink">{run.agent_name}</span>
        <span
          data-run-window-state={run.paused ? 'paused' : run.state}
          className="flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-medium"
          style={{ color: STATE_TONE[run.state], background: `color-mix(in srgb, ${STATE_TONE[run.state]} 12%, transparent)` }}
        >
          <span aria-hidden className="size-1 rounded-full" style={{ background: 'currentColor' }} />
          {run.paused ? R.outcomePaused : STATE_SAID[run.state]()}
        </span>
        {/* The block's own presses, in the head. */}
        {acts && (
          <span data-run-window-acts className="ml-auto flex shrink-0 items-center gap-2">
            <HoldButtons run={run} acts={acts} onSaid={setRefused} />
          </span>
        )}
        {!phone && (
          <button
            type="button"
            data-control
            data-testid="run-window-close"
            aria-label={W.close}
            onClick={leave}
            className={`${acts ? '' : 'ml-auto '}flex size-8 shrink-0 items-center justify-center text-ink-3`}
            style={{ borderRadius: 'var(--r-row)' }}
          >
            <Icon name="close" size={12} />
          </button>
        )}
      </div>
      <div data-run-window-facts className="flex shrink-0 flex-col px-4 pb-2">
        {facts.map((line, i) => {
          /* A press refused says so on the first line, in its place, so nothing below it moves. */
          const said = i === 0 && refused ? refused : line.filter(Boolean).join(' · ')
          return (
            <span
              key={i}
              title={said}
              role={i === 0 && refused ? 'alert' : undefined}
              style={i === 0 && refused ? { color: 'var(--danger)' } : undefined}
              className={`h-5 truncate text-sm tabular-nums ${i === 0 ? 'text-ink-2' : 'text-ink-3'}`}
            >
              {said}
            </span>
          )
        })}
      </div>
      {/* What it produced: a press narrows the timeline to those steps. The row keeps its height when there is nothing. */}
      <div data-run-window-made className="flex h-8 shrink-0 items-center gap-2 overflow-hidden px-4">
        {files > 0 && (
          <button
            type="button"
            data-control
            data-testid="run-window-files"
            aria-pressed={filter === 'files'}
            title={W.showFiles}
            onClick={() => pick('files')}
            className="flex h-8 min-w-px items-center gap-2 rounded-full px-3 text-sm"
            style={{ background: filter === 'files' ? 'var(--accent-soft)' : 'var(--track)' }}
          >
            <Icon name="doc" size={12} />
            <span className="shrink-0 font-medium text-ink">{W.files(files)}</span>
            {named && <span className="truncate font-mono text-xs text-ink-3">{named}</span>}
          </button>
        )}
        {made.commands > 0 && (
          <button
            type="button"
            data-control
            data-testid="run-window-commands"
            aria-pressed={filter === 'commands'}
            title={W.showCommands}
            onClick={() => pick('commands')}
            className="flex h-8 shrink-0 items-center gap-2 rounded-full px-3 text-sm"
            style={{ background: filter === 'commands' ? 'var(--accent-soft)' : 'var(--track)' }}
          >
            <Icon name="prompt" size={12} />
            <span className="font-medium text-ink">{W.commands(made.commands)}</span>
          </button>
        )}
      </div>
      <Strip strip={strip} />
      <div
        data-run-window-bar
        className="flex h-12 shrink-0 items-center gap-2 px-4"
        style={{ borderTop: '1px solid var(--line)', borderBottom: '1px solid var(--line)' }}
      >
        {phone ? (
          <Select
            value={filter}
            onPick={setFilter}
            label={W.show}
            testId="run-window-filter"
            options={FILTERS.map((f) => ({ id: f, label: f === 'all' ? W.all : `${FILTER_SAID[f]()} · ${counts[f]}` }))}
          />
        ) : (
          <Segments
            items={FILTERS.map((f) => ({ key: f, label: FILTER_SAID[f](), testId: `run-window-filter-${f}` }))}
            value={filter}
            onPick={setFilter}
          />
        )}
        <span data-run-window-count className="ml-auto shrink-0 text-sm text-ink-3 tabular-nums">
          {shown.length === steps.length ? R.steps(steps.length) : W.someOf(shown.length, steps.length)}
        </span>
        {/* At the right end, after the count, by decision: the
            filters start the bar where the eye starts, and the magnifier
            grows leftwards over the empty middle instead of pushing them. */}
        <Find value={words} onChange={setWords} label={W.find} testId="run-window-find" quiet />
      </div>
      <div
        ref={list}
        data-run-window-steps
        onScroll={onScroll}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-2"
        style={{ scrollbarGutter: 'stable' }}
      >
        {kept && steps.length === 0 && <NoSteps hooked={run?.via === 'hooks'} />}
        {steps.length > 0 && shown.length === 0 && <p className="px-4 py-2 text-sm text-ink-3">{W.noMatch}</p>}
        {shown.map((s) => (
          <StepRow
            key={s.seq}
            step={s}
            offset={offsetSaid(Date.parse(s.at) - start)}
            length={lengths.get(s.seq) ?? 0}
            words={words}
            open={opened.has(s.seq)}
            whole={whole.has(s.seq)}
            onOpen={() => toggle(setOpened, s.seq)}
            onWhole={() => toggle(setWhole, s.seq)}
          />
        ))}
        {kept && <p className="px-4 pt-2 pb-2 text-xs text-ink-3">{R.stepsKept}</p>}
      </div>
    </div>
  )

  if (phone) {
    return createPortal(
      <div
        data-leaving={leaving || undefined}
        className="fixed inset-0 z-50 flex items-start justify-center"
        style={{ paddingTop: 'calc(var(--above) + 8px)' }}
      >
        <Scrim onPress={leave} />
        <div
          data-dialog-panel
          data-sheet
          data-run-window-panel
          className="relative flex w-full flex-col overflow-hidden bg-chrome"
          style={{
            height: 'calc(var(--app-h) - var(--above) - 8px)',
            borderRadius: '16px 16px 0 0',
            boxShadow: 'var(--dialog-shadow), 0 0 0 1px var(--dialog-edge)',
          }}
        >
          {body}
          <div data-sheet-foot aria-hidden className="shrink-0" />
        </div>
      </div>,
      document.body,
    )
  }
  return createPortal(
    <div data-leaving={leaving || undefined} className="fixed inset-0 z-50 flex items-start justify-center pt-[var(--dialog-top)]">
      <Scrim onPress={leave} />
      {/* Opaque, as every window over the work is: the timeline is content, and content is not glass. */}
      <div
        data-dialog-panel
        data-run-window-panel
        className="relative flex w-[min(880px,94vw)] flex-col overflow-hidden bg-surface"
        style={{
          height: 'min(760px, 88dvh, calc(var(--app-h) - var(--dialog-top) - 8px))',
          borderRadius: 16,
          boxShadow: 'var(--dialog-shadow), 0 0 0 1px var(--dialog-edge)',
        }}
      >
        {body}
      </div>
    </div>,
    document.body,
  )
}

/** Where the time went: the model's steps and the tools', each a bar as long as the step. */
function Strip({ strip }: { strip: ReturnType<typeof stripOf> }) {
  const lanes = [
    { key: 'model', label: W.model, ms: strip.modelMs, bars: strip.model, tone: 'var(--accent)' },
    { key: 'tools', label: W.tools, ms: strip.toolsMs, bars: strip.tools, tone: 'var(--ink-3)' },
  ]
  return (
    <div
      data-run-window-strip
      aria-hidden
      className="grid shrink-0 grid-cols-[minmax(0,max-content)_1fr] items-center gap-x-3 gap-y-2 px-4 pt-2 pb-4"
    >
      {lanes.map((l) => (
        <Fragment key={l.key}>
          <span className="flex gap-2 text-xs text-ink-3 tabular-nums">
            <span className="w-12 text-ink-2">{l.label}</span>
            <span className="w-20 text-right">{spanSaid(l.ms)}</span>
          </span>
          <div className="relative h-3 overflow-hidden rounded-full bg-track">
            {l.bars.map((b, i) => (
              <span
                key={i}
                className="absolute inset-y-0 rounded-full"
                style={{
                  left: `${Math.min(100, b.left * 100)}%`,
                  width: `max(4px, ${Math.min(100, b.width * 100)}%)`,
                  background: b.error ? 'var(--danger)' : l.tone,
                  opacity: b.error ? 1 : 0.8,
                }}
              />
            ))}
          </div>
        </Fragment>
      ))}
    </div>
  )
}

/**
 * One step: its time since the start, its glyph, what it is — a tool by
 * name and gist, the model's words on up to two lines, an error in red —
 * and how long it took. A press opens its detail, folded past twelve lines.
 */
function StepRow({
  step: s,
  offset,
  length,
  words,
  open,
  whole,
  onOpen,
  onWhole,
}: {
  step: Step
  offset: string
  length: number
  words: string
  open: boolean
  whole: boolean
  onOpen: () => void
  onWhole: () => void
}) {
  const tool = toolOf(s)
  const gist = gistOf(s)
  const lines = s.detail ? s.detail.split('\n') : []
  const folds = lines.length > FOLD_LINES
  const detail = folds && !whole ? lines.slice(0, FOLD_LINES).join('\n') : s.detail
  const tone = s.kind === 'error' ? 'var(--danger)' : s.kind === 'thought' ? 'var(--ink-2)' : 'var(--ink)'
  const row = (
    <>
      <span className="w-16 shrink-0 font-mono text-xs leading-5 text-ink-3 tabular-nums">{offset}</span>
      <span
        aria-hidden
        className="flex size-5 shrink-0 items-center justify-center"
        style={{ color: s.kind === 'text' ? 'var(--accent)' : s.kind === 'error' ? 'var(--danger)' : 'var(--ink-3)' }}
      >
        <Icon name={glyphOf(s)} size={12} />
      </span>
      {s.kind === 'tool' ? (
        <span className="flex min-w-px flex-1 items-baseline gap-2">
          <span className="shrink-0 font-medium text-ink">
            <Lit text={tool ?? ''} words={words} />
          </span>
          {gist && (
            <span className="min-w-px truncate font-mono text-xs text-ink-2">
              <Lit text={gist} words={words} />
            </span>
          )}
        </span>
      ) : (
        <span className="line-clamp-2 min-w-px flex-1 break-words" style={{ color: tone }}>
          <Lit text={asLine(s.title)} words={words} />
        </span>
      )}
      {s.kind === 'tool' && <span className="shrink-0 text-xs leading-5 text-ink-3 tabular-nums">{stepTook(length)}</span>}
    </>
  )
  return (
    <div data-run-window-step={s.seq} data-step-kind={s.kind} className="flex flex-col">
      {/* A step with nothing more to show is a line, not a button that is greyed out. */}
      {s.detail ? (
        <button
          type="button"
          data-row
          aria-expanded={open}
          onClick={onOpen}
          className="flex min-h-8 items-start gap-3 px-4 py-1 text-left text-sm leading-5 max-sm:min-h-12 max-sm:py-3"
        >
          {row}
        </button>
      ) : (
        <div className="flex min-h-8 items-start gap-3 px-4 py-1 text-left text-sm leading-5 max-sm:min-h-12 max-sm:py-3">{row}</div>
      )}
      {open && s.detail && (
        <div className="mr-4 mb-2 ml-[124px] flex flex-col max-sm:ml-4">
          <pre
            data-run-window-detail={s.seq}
            className="overflow-x-auto rounded-[var(--r-row)] p-3 font-mono text-xs leading-4 break-words whitespace-pre-wrap bg-sunken text-ink-2"
          >
            <Lit text={detail ?? ''} words={words} />
          </pre>
          {folds && (
            <button
              type="button"
              data-control
              data-testid="run-window-whole"
              onClick={onWhole}
              className="flex h-8 items-center self-start text-sm text-accent"
            >
              {whole ? W.showLess : W.showAll(lines.length)}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

import { inList } from '../data/words.js'
import { createContext, useContext, useMemo, useRef, useState } from 'react'
import type { RunRow } from '@tracker/shared-schema'
import {
  type AgentMessage,
  type Delivery,
  type Thing,
  hasLine,
  removeAgentMessage,
  saidOf,
  useAgentMessages,
  waiting,
} from '../data/agentMessages.js'
import { AGENT_MESSAGES as W } from '../words/agentMessages.js'
import { Icon, type IconName } from './glyphs.jsx'
import { Popover } from './kit.jsx'

/*
 * Writing to an agent while it works.
 *
 * Three pieces, each drawn where the reply field already is: the choice
 * beside the send button, the list of what waits for a next run over the
 * field, and the line under a message saying how far it got. The screen
 * that draws the field says which runs its words would reach; this file
 * knows nothing of rooms or tasks beyond that.
 */

/** The thing a message or comment drawn here was written on, for the line under it. */
export const AgentMessagesThing = createContext<Thing | null>(null)

/** A choice, or none: a task's comment is sent to nobody until somebody picks. */
type Pick = Delivery | 'none'

/**
 * The choice for the runs a line being written would reach: running, and
 * the reader's to give work to (`can_stop` is `agent.give` on the thing).
 * Gone when they end, and back to its default after every send — the next
 * message is another question.
 *
 * In a room the agent hears the line anyway, so the default is how it
 * hears it: into its run when its CLI listens, the next run otherwise. On
 * a task (`unless`) a comment that does not name the agent reaches it only
 * when one is picked, so the default is none — *Not sent to Claude Code*.
 */
export function useDelivery(runs: readonly RunRow[], { unless = false }: { unless?: boolean } = {}) {
  /* A runner's runs: a hooked one has nothing to hand a message to or start again (`agent-hooks.md`). */
  const going = runs.filter((r) => r.state === 'running' && r.can_stop && !r.stop_asked && r.via !== 'hooks')
  const names = [...new Set(going.map((r) => r.agent_name))]
  /* Into the run going only where every one of them reads a message while it works. */
  const listening = going.length > 0 && going.every((r) => r.listening)
  const runsKey = going
    .map((r) => r.id)
    .sort()
    .join()
  const [chosen, setChosen] = useState<{ of: string; mode: Pick } | null>(null)
  const fallback: Pick = unless ? 'none' : listening ? 'now' : 'next'
  /* Chosen for these runs, or the default: another run starts it again. */
  let mode: Pick = chosen && chosen.of === runsKey ? chosen.mode : fallback
  if (mode === 'now' && !listening) mode = 'next'
  const modeRef = useRef<Delivery | null>(null)
  modeRef.current = going.length > 0 && mode !== 'none' ? mode : null
  return {
    shown: going.length > 0,
    mode,
    unless,
    listening,
    name: inList(names),
    names,
    set: (m: Pick) => setChosen({ of: runsKey, mode: m }),
    /** What a send says, read when it is pressed — null when nothing is chosen — and back to the default. */
    take: () => {
      const m = modeRef.current
      setChosen(null)
      return m
    },
  }
}
export type DeliveryChoice = ReturnType<typeof useDelivery>

const LABEL: Record<Delivery, string> = { now: W.now, next: W.next, restart: W.restart }
const labelOf = (m: Pick, name: string) => (m === 'none' ? W.notSent(name) : LABEL[m])

/**
 * The pill as a mark and no words, on a line with no room for them — a
 * conversation beside the work at its narrowest, a phone. The
 * line it stands on says so; the mark's tooltip and the menu say the rest.
 */
export const ShortPick = createContext(false)
const MARK: Record<Pick, IconName> = { none: 'bellOff', now: 'bolt', next: 'clock', restart: 'repeat' }

/**
 * The pill beside the send button, the same width whatever it says — its
 * words laid on one another, the widest setting it — so a change of
 * choice moves nothing.
 */
export function DeliveryPick({ d }: { d: DeliveryChoice }) {
  const short = useContext(ShortPick)
  if (!d.shown) return null
  const offered: Pick[] = [...(d.unless ? (['none'] as const) : []), ...(d.listening ? (['now'] as const) : []), 'next', 'restart']
  const faces: Pick[] = [...(d.unless ? (['none'] as const) : []), 'now', 'next', 'restart']
  const hint = (m: Pick) =>
    m === 'none' ? W.notSentHint : m === 'now' ? W.nowHint(d.name) : m === 'next' ? W.nextHint(d.name) : W.restartHint
  return (
    <Popover
      shape="bare"
      width={320}
      align="right"
      sheet={false}
      testId="agent-delivery"
      said={W.how(d.name)}
      label={
        <span
          data-control
          data-delivery={d.mode}
          data-delivery-short={short || undefined}
          /* What its faces say, for the line it stands on to know when they changed. */
          data-delivery-says={faces.map((m) => labelOf(m, d.name)).join('|')}
          title={short ? labelOf(d.mode, d.name) : undefined}
          className={`flex h-6 min-w-0 items-center gap-1 rounded-full text-sm text-ink-2 transition-colors bg-sunken mouse:hover:bg-[var(--hover)] ${
            short ? 'px-2' : 'pr-2 pl-3'
          }`}
        >
          {short ? (
            /* Every mark the same size, so a change of choice moves nothing here either. */
            <Icon name={MARK[d.mode]} size={14} className="shrink-0" />
          ) : (
            <span className="grid min-w-0" style={{ gridTemplateColumns: 'minmax(0, max-content)' }}>
              {faces.map((m) => (
                <span
                  key={m}
                  aria-hidden={m !== d.mode}
                  className="truncate"
                  style={{ gridArea: '1 / 1', visibility: m === d.mode ? 'visible' : 'hidden' }}
                >
                  {labelOf(m, d.name)}
                </span>
              ))}
            </span>
          )}
          <Icon name="chevron" size={10} className="shrink-0" />
        </span>
      }
    >
      {(close) => (
        <div data-menu role="menu" className="p-1">
          {offered.map((m) => (
            <button
              key={m}
              type="button"
              data-row
              role="menuitemradio"
              aria-checked={m === d.mode}
              data-testid={`agent-delivery-${m}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                d.set(m)
                close()
              }}
              className="flex w-full items-start gap-2 px-2 py-2 text-left"
              style={{ borderRadius: 'var(--r-row)' }}
            >
              <span className="flex h-5 w-4 shrink-0 items-center justify-center text-accent">
                {m === d.mode && <Icon name="check" size={14} />}
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-base text-ink">{labelOf(m, d.name)}</span>
                <span className="text-sm text-ink-3">{hint(m)}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </Popover>
  )
}

/**
 * What waits for an agent's next run, over the field: who wrote each and
 * the start of its words, with Edit — the message's own editor — and
 * Remove for its writer, until a run takes it.
 */
export function QueueStrip({
  thing,
  where,
  onEdit,
  paused,
  className = '',
}: {
  /** The runs a pause ended: what waits on them goes with the run Continue starts. */
  paused?: ReadonlySet<string>
  /** Where it stands over its field: a room's gutter, a thread's edge. */
  className?: string
  thing: Thing | null
  /** Which of the thing's rows belong over this field: a room's own line or one thread. */
  where?: (r: AgentMessage) => boolean
  /** Opens the message or comment for editing where it is drawn. */
  onEdit?: (r: AgentMessage) => void
}) {
  const all = useAgentMessages(thing)
  const rows = useMemo(() => waiting(all, where), [all, where])
  const [failed, setFailed] = useState<string | null>(null)
  if (!thing || rows.length === 0) return null
  /* Each agent's heading: its next run, or — paused — when it continues. */
  const heads = [...new Set(rows.map((r) => (paused?.has(r.run_id) ? W.sentWhenContinues : W.waitingFor(r.agent_name))))]
  return (
    <div data-testid="agent-queue" className={`${className} flex flex-col rounded-[var(--r-field)] py-1 bg-sunken`}>
      <span className="flex h-6 items-center px-3 text-xs font-medium text-ink-3">{heads.join(' · ')}</span>
      {rows.map((r) => (
        <div key={r.id} data-agent-queued={r.id} className="flex h-8 items-center gap-2 px-3 text-sm">
          <span className="shrink-0 text-ink">{r.by_name}</span>
          <span className="min-w-0 flex-1 truncate text-ink-2">{(r.excerpt ?? '').replace(/\s+/g, ' ').trim()}</span>
          {failed === r.id && <span className="shrink-0 text-xs text-danger">{W.couldntRemove}</span>}
          {r.can_remove && onEdit && (
            <button
              type="button"
              data-testid="agent-queue-edit"
              onClick={() => onEdit(r)}
              className="flex h-6 shrink-0 items-center rounded-[var(--r-row)] px-2 text-sm text-ink-2 mouse:hover:bg-[var(--hover)]"
            >
              {W.edit}
            </button>
          )}
          {r.can_remove && (
            <button
              type="button"
              data-testid="agent-queue-remove"
              onClick={() => {
                setFailed(null)
                void removeAgentMessage(thing, r.id).catch(() => setFailed(r.id))
              }}
              className="-mr-2 flex h-6 shrink-0 items-center rounded-[var(--r-row)] px-2 text-sm text-ink-2 mouse:hover:bg-[var(--hover)]"
            >
              {W.remove}
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

/**
 * The quiet line under a message or comment written to an agent at work:
 * Sent to, Waits for its next run, will restart with it, got it. Its slot
 * is there from the moment the message is drawn — the screen knew what it
 * chose — so the answer changes the words and moves nothing.
 */
export function AgentReceipt({ id }: { id: string }) {
  const thing = useContext(AgentMessagesThing)
  const all = useAgentMessages(thing)
  if (!thing || !hasLine(all, id)) return null
  const said = saidOf(all, id)
  const words = said
    .map((s) =>
      s.kind === 'got'
        ? W.got(s.name)
        : s.kind === 'waits'
          ? W.waits(s.name)
          : s.kind === 'restarting'
            ? W.restarting(s.name)
            : s.kind === 'removed'
              ? W.removed(s.name)
              : W.sent(s.name),
    )
    .join(' · ')
  return (
    <span data-agent-receipt={said.map((s) => s.kind).join(' ')} className="flex h-5 items-center gap-1 text-sm text-ink-3">
      {said.length > 0 && said.every((s) => s.kind === 'got') && <Icon name="check" size={12} className="shrink-0" />}
      <span className="min-w-0 truncate">{words}</span>
    </span>
  )
}

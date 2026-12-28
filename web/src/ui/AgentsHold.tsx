import { useState } from 'react'
import type { AgentsHeld, AgentsHold } from '@tracker/shared-schema'
import { api } from '../data/api.js'
import { MORE, dayTime, time } from '../data/words.js'
import { AGENTS_HOLD as W } from '../words/agentsHold.js'
import { Button, Dialog, Panel, quietLook } from './kit.jsx'
import { Line } from './WorkspaceSettings.jsx'

/**
 * Every agent in the workspace stopped by one press, and turned back on by
 * another. The band everybody sees while they
 * are stopped, and the part of Settings where the owner presses.
 */

/** When it was pressed: the time today, the day and the time before that. */
function whenSaid(iso: string): string {
  const at = new Date(iso)
  return at.toDateString() === new Date().toDateString() ? time(at, { hour: '2-digit' }) : dayTime(at, { hour: '2-digit' })
}

const byWhen = (hold: AgentsHold): string => (hold.by_name ? W.byWhen(hold.by_name, whenSaid(hold.at)) : whenSaid(hold.at))

/** The press that turns them on. The request says it is that press. */
function useTurnOn(onHeld: (hold: AgentsHold | null) => void) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const go = async () => {
    if (busy) return
    setBusy(true)
    setFailed(false)
    try {
      const said = await api<AgentsHeld>('/workspace/agents/start', { method: 'POST', body: JSON.stringify({ start: true }) })
      onHeld(said.agents_hold)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return { busy, failed, go }
}

/**
 * Over the columns, on every screen: agents are stopped, by whom and when,
 * and the way back on for whoever may. One height whatever it says, so
 * pressing moves nothing: a failure stands where the name was.
 */
export function AgentsHoldBand({
  hold,
  may,
  first,
  onHeld,
}: {
  hold: AgentsHold
  may: boolean
  /** Nothing over it — a phone's room, which has no bar. */
  first: boolean
  onHeld: (hold: AgentsHold | null) => void
}) {
  const { busy, failed, go } = useTurnOn(onHeld)
  const who = failed ? W.couldntTurnOn : byWhen(hold)
  return (
    <div
      data-testid="agents-held-band"
      className={`mx-[var(--lift)] mb-[var(--lift)] flex h-12 shrink-0 items-center gap-3 rounded-[var(--r-lift)] pr-2 pl-4 text-sm bg-[var(--danger-wash)] max-sm:h-14 ${first ? 'mt-[var(--lift)]' : ''}`}
    >
      <div role="status" className="flex min-w-px flex-1 gap-1 max-sm:flex-col max-sm:gap-0">
        <span className="shrink-0 truncate font-medium text-ink max-sm:shrink">{W.stopped}</span>
        <span title={who} className={`min-w-px truncate ${failed ? 'text-danger' : 'text-ink-2'}`}>
          {who}
        </span>
      </div>
      {may && (
        <Button data-testid="agents-turn-on" disabled={busy} onClick={() => void go()}>
          {W.turnOn}
        </Button>
      )}
    </div>
  )
}

/** Settings › AI Agents. The owner's: stop them all, or turn them back on. */
export function AgentsHoldPart({ hold, onHeld }: { hold: AgentsHold | null; onHeld: (hold: AgentsHold | null) => void }) {
  const [open, setOpen] = useState(false)
  const { busy, failed, go } = useTurnOn(onHeld)
  return (
    <section className="mt-9 flex flex-col gap-3">
      <Panel>
        {hold ? (
          <Line testId="agents-hold" label={W.stoppedHead} hint={failed ? W.couldntTurnOn : W.stoppedHint}>
            <Button data-testid="agents-turn-on-here" disabled={busy} onClick={() => void go()}>
              {W.turnOn}
            </Button>
          </Line>
        ) : (
          <Line testId="agents-hold" label={W.stopAll} hint={W.stopHint}>
            <Button
              data-testid="agents-stop-all"
              style={{ ...quietLook, height: 'var(--control-h)', color: 'var(--danger)' }}
              onClick={() => setOpen(true)}
            >
              {W.stopAllEllipsis}
            </Button>
          </Line>
        )}
      </Panel>
      {open && <StopWindow onHeld={onHeld} onClose={() => setOpen(false)} />}
    </section>
  )
}

/**
 * What the press will do, and the press. It asks nothing of the server, so
 * it opens whole; the line a refusal is said on is kept from the first
 * frame. The answer comes once nothing an agent began can still be saved,
 * which is a moment, and the button says so meanwhile.
 */
function StopWindow({ onHeld, onClose }: { onHeld: (hold: AgentsHold | null) => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState('')
  const go = async () => {
    if (busy) return
    setBusy(true)
    setSaid('')
    try {
      const now = await api<AgentsHeld>('/workspace/agents/stop', { method: 'POST', body: JSON.stringify({ stop: true }) })
      onHeld(now.agents_hold)
      onClose()
    } catch (e) {
      setSaid((e as Error).message || W.couldntStop)
      setBusy(false)
    }
  }
  return (
    <Dialog
      title={W.ask}
      testId="agents-stop-dialog"
      onClose={onClose}
      footer={
        <div className="flex flex-1 items-center justify-end gap-2">
          <button onClick={onClose} className="h-8 px-3 text-base font-medium text-ink-2">
            {MORE.cancel}
          </button>
          <Button tone="danger" data-testid="agents-stop-go" disabled={busy} onClick={() => void go()}>
            {busy ? W.stopping : W.stopAll}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3 px-4 pt-2 pb-4 text-base leading-5 text-ink-2">
        <p>{W.going}</p>
        <p>{W.nothingNew}</p>
        <p>{W.schedules}</p>
        <p>{W.reading}</p>
        <p>{W.deleted}</p>
        <p role="alert" data-agents-stop-said className="min-h-10 text-sm leading-5 text-danger">
          {said}
        </p>
      </div>
    </Dialog>
  )
}

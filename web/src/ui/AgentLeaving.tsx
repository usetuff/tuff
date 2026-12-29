import { useEffect, useRef, useState } from 'react'
import { AGENT_HANDOVER_MOST, type AgentDisconnected, type AgentHandover, type PersonInWorkspace } from '@tracker/shared-schema'
import { AGENTS as W } from '../words/agents.js'
import { KIT } from '../words/kit.js'
import { BAR, MORE } from '../data/words.js'
import { api, Refused } from '../data/api.js'
import { ahead } from '../data/ahead.js'
import { leavingWith, NO_ANSWER_MS } from '../data/leaving.js'
import { Avatar, Button, Dialog, WhoPick } from './kit.jsx'
import { Icon } from './glyphs.jsx'

/*
 * Disconnecting an agent, and who takes its open tasks.
 */

/** What the agent has open, asked before its window is drawn. */
export type Leaving = {
  /** The answer, null where it could not be read, undefined where it is still on its way. */
  found: AgentHandover | null | undefined
  asked: Promise<AgentHandover | null>
}

const read = (id: string) => ahead<AgentHandover>(`/agents/${id}/handover`, true).catch(() => null)

/** The menu's row. The question is asked as the menu opens, so the press
    after it mostly finds the answer there, and waits 400 ms at most. */
export function LeaveRow({ id, onPress, onLeave }: { id: string; onPress: () => void; onLeave: (l: Leaving) => void }) {
  const asked = useRef<Promise<AgentHandover | null> | null>(null)
  useEffect(() => {
    asked.current = read(id)
  }, [id])
  return (
    <button
      data-row
      data-testid="agent-disconnect"
      onClick={() => {
        const answer = asked.current ?? read(id)
        onPress()
        void Promise.race([answer, new Promise<undefined>((r) => setTimeout(r, 400))]).then((found) => onLeave({ found, asked: answer }))
      }}
      className="flex w-full items-center gap-3 whitespace-nowrap px-3 text-left text-base text-danger"
      style={{ height: 'var(--row-h)' }}
    >
      <Icon name="trash" size={16} />
      <span className="min-w-0 truncate">{W.disconnect}</span>
    </button>
  )
}

/**
 * Asked first: it comes off its work at once, and its open tasks go to
 * whoever is chosen here, nobody until somebody is.
 *
 * What it asks is settled as it opens and no line of it comes or goes
 * after: what is said of whoever is chosen, a refusal, and what is said once
 * it is done, all stand in room kept for them. A number that could not be
 * read asks as one still on its way does, so the choice is never lost to it.
 *
 * Once pressed it stays until the answer: the disconnecting cannot be
 * called back, and a window that shut would look as though it had been. With
 * no answer in fifteen seconds it says so and where to look, and may be
 * shut; an answer that comes after is still taken.
 */
export function Disconnect({
  agent,
  leaving,
  people,
  onClose,
  onGone,
  onLate,
}: {
  agent: { actor_id: string; name: string }
  leaving: Leaving
  /** Who could take them: the workspace's people and agents. */
  people: PersonInWorkspace[]
  onClose: () => void
  onGone: () => void
  /** Disconnected after all, once the window was shut without an answer. */
  onLate: () => void
}) {
  const { found, asked } = leaving
  const [work, setWork] = useState(found)
  useEffect(() => {
    if (found !== undefined) return
    let here = true
    void asked.then((a) => here && a && setWork(a))
    return () => {
      here = false
    }
  }, [found, asked])
  const asks = !found || found.tasks > 0
  const timed = !found || found.scheduled > 0
  const [picked, setPicked] = useState<PersonInWorkspace | null>(null)
  const { many, taker, init } = leavingWith(work, people, picked)
  const [said, setSaid] = useState<string | null>(null)
  /* Why not, under the choice it is about; where there is none, in place of
     what the disconnecting does. */
  const choice = asks && !many
  const refusal = said && (
    <p role="alert" className="col-start-1 row-start-1 text-danger">
      {said}
    </p>
  )
  const [busy, setBusy] = useState(false)
  const [unsure, setUnsure] = useState(false)
  const here = useRef(true)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
    }
  }, [])
  const [after, setAfter] = useState<{ handed: number; left: number; who: string } | null>(null)
  const gone = () => {
    onGone()
    onClose()
  }
  async function go() {
    setBusy(true)
    setSaid(null)
    const noAnswer = setTimeout(() => setUnsure(true), NO_ANSWER_MS)
    try {
      const r = await api<AgentDisconnected>(`/agents/${agent.actor_id}`, init)
      if (!here.current) return onLate()
      if (taker && r.not_handed) setAfter({ handed: r.handed ?? 0, left: r.not_handed, who: taker.name })
      else gone()
    } catch (e) {
      /* Why the tasks could not be given, in the server's words: they left,
         the agent takes work from somebody else, there are too many. */
      const why = taker && e instanceof Refused ? (e.said as { error?: { message?: string } } | undefined)?.error?.message : undefined
      setSaid(why ?? W.couldntDisconnect)
      setBusy(false)
    } finally {
      clearTimeout(noAnswer)
      setUnsure(false)
    }
  }
  return (
    <Dialog
      title={after ? W.disconnected : W.disconnectName(agent.name)}
      testId="agent-disconnect-dialog"
      onClose={after ? gone : onClose}
      held={busy && !after && !unsure}
      footer={
        <div className="flex flex-1 items-center justify-end gap-2">
          {after ? (
            <Button tone="primary" data-testid="agent-disconnect-done" onClick={gone}>
              {W.done}
            </Button>
          ) : unsure ? (
            <Button tone="primary" data-testid="agent-disconnect-shut" onClick={onClose}>
              {BAR.close}
            </Button>
          ) : (
            <>
              <button
                data-testid="agent-disconnect-cancel"
                disabled={busy}
                onClick={onClose}
                className="h-8 px-3 text-base font-medium text-ink-2"
              >
                {MORE.cancel}
              </button>
              <Button tone="danger" data-testid="agent-disconnect-go" disabled={busy} onClick={() => void go()}>
                {W.disconnect}
              </Button>
            </>
          )}
        </div>
      }
    >
      <div className="grid px-4 pt-2 pb-4 text-base leading-5 text-ink-2">
        {after && (
          <div role="status" data-testid="agent-disconnect-after" className="col-start-1 row-start-1 flex flex-col gap-2">
            {after.handed > 0 && <p>{W.tasksGiven(after.handed, after.who)}</p>}
            <p className="text-ink">{W.tasksNotGiven(after.left, after.who)}</p>
          </div>
        )}
        {/* Drawn from the first, unseen, so the window has the room for it. */}
        <p
          role={unsure ? 'status' : undefined}
          data-testid="agent-disconnect-unsure"
          className="col-start-1 row-start-1"
          style={unsure ? undefined : { visibility: 'hidden' }}
        >
          {W.noAnswerYet}
        </p>
        <div className="col-start-1 row-start-1 flex flex-col gap-4" style={after || unsure ? { visibility: 'hidden' } : undefined}>
          <div className="grid">
            <p className="col-start-1 row-start-1" style={said && !choice ? { visibility: 'hidden' } : undefined}>
              {W.disconnectSays}
            </p>
            {!choice && refusal}
          </div>
          {asks && (
            <div data-testid="agent-handover" className="flex flex-col gap-2">
              <p data-testid="agent-handover-count" className="truncate font-medium text-ink">
                {work ? W.openTasks(work.tasks, work.scheduled) : W.openTasksUnread}
              </p>
              <div className="grid">
                {(many || found === undefined) && (
                  <p
                    data-testid="agent-handover-many"
                    className="col-start-1 row-start-1"
                    style={many ? undefined : { visibility: 'hidden' }}
                  >
                    {W.tooManyToGive(AGENT_HANDOVER_MOST)}
                  </p>
                )}
                <div className="col-start-1 row-start-1 flex flex-col gap-2" style={many ? { visibility: 'hidden' } : undefined}>
                  <div className="flex items-center justify-between gap-4">
                    <span className="min-w-0">{W.giveThemTo}</span>
                    <WhoPick
                      people={people}
                      value={taker ? [taker.actor_id] : []}
                      said={agent.name}
                      label={`${W.giveThemTo}: ${taker?.name ?? KIT.noOne}`}
                      single
                      disabled={busy || many}
                      onPick={([one]) => setPicked(people.find((p) => p.actor_id === one) ?? null)}
                      face={
                        <span
                          data-testid="agent-handover-to"
                          className="flex h-8 w-44 items-center gap-2 rounded-full bg-track sm:w-64 pr-3 pl-2 text-left text-ink"
                        >
                          {taker ? (
                            <Avatar id={taker.actor_id} name={taker.name} url={taker.avatar_url} size={20} />
                          ) : (
                            <span className="flex size-5 shrink-0 items-center justify-center text-ink-3">
                              <Icon name="person" size={12} />
                            </span>
                          )}
                          <span className="min-w-0 flex-1 truncate">{taker?.name ?? KIT.noOne}</span>
                          <Icon name="updown" size={12} className="shrink-0 text-ink-3" />
                        </span>
                      }
                    />
                  </div>
                  <div className="grid">
                    <div
                      className="col-start-1 row-start-1 flex flex-col gap-2 text-sm leading-5 text-ink-3"
                      style={said ? { visibility: 'hidden' } : undefined}
                    >
                      <p>{W.giveThemLeft}</p>
                      {/* One place for what whoever is chosen means for the
                          work. Neither says its own `visible`, which would
                          show it through the refusal over it. */}
                      <div className="grid">
                        {timed && (
                          <p className="col-start-1 row-start-1" style={taker?.agent ? { visibility: 'hidden' } : undefined}>
                            {W.giveThemTimed}
                          </p>
                        )}
                        <p
                          data-testid="agent-handover-starts"
                          className="col-start-1 row-start-1"
                          style={taker?.agent ? undefined : { visibility: 'hidden' }}
                        >
                          {W.giveThemStarts}
                        </p>
                      </div>
                    </div>
                    {choice && refusal}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </Dialog>
  )
}

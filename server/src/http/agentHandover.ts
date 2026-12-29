import { AGENT_HANDOVER_MOST } from '@tracker/shared-schema'
import type { Tx } from '../db.js'
import type { AuthContext } from '../auth/context.js'
import { notTaking, type NotTaken } from '../intake.js'
import { doer, LINES, notify } from '../notify.js'
import { maySchedule } from '../schedule.js'
import { record } from './activity.js'
import { mayEdit } from './objects.js'
import { refusesPeople } from './tasks.js'

/**
 * An agent's open tasks given to somebody as it is disconnected.
 *
 * Not a second way to assign. Each task is the change of assignee
 * `PATCH /tasks/:id` makes, made by the one pressing: `mayEdit` on the task,
 * `refusesPeople` for who may be on it, `maySchedule` where it has a time,
 * all under their own row-level security — and the triggers that ask again on
 * the row. A task that change would be refused on is left, and
 * `agent_disconnect` takes the agent off it, as it does every task.
 */

/**
 * What one press may take of everybody else's time. It moves many tasks in
 * one transaction, and holds what they and the one taking over need until it
 * ends: five seconds, after which nothing of it is kept, and as long again at
 * most where one statement of it waits for somebody. A test shortens it.
 */
export const HANDOVER = { deadline: 5000 }

class RanOut extends Error {}

/** Whether it was given up for time: its own look at the clock, or a lock not got by then. */
export const ranOut = (e: unknown): boolean => e instanceof RanOut || (e as { code?: string } | null)?.code === '55P03'

/**
 * Begins one, or null while another is going in the workspace: refused at
 * once, so presses never stand in a line each with a connection of the pool.
 * Answers with its look at the clock, which throws past the deadline —
 * thrown, so the transaction and every task in it goes back.
 */
export async function beginHandover(tx: Tx, ctx: AuthContext): Promise<(() => void) | null> {
  const end = performance.now() + HANDOVER.deadline
  const [r] = await tx<{ alone: boolean }[]>`
    select pg_try_advisory_xact_lock(hashtext('agent_handover:' || ${ctx.workspaceId}::text)) as alone,
           set_config('lock_timeout', ${String(Math.max(1, HANDOVER.deadline))}, true)`
  if (!r?.alone) return null
  return () => {
    if (performance.now() >= end) throw new RanOut()
  }
}

type Open = {
  id: string
  author_id: string
  project_id: string
  assignee_ids: string[]
  due_on: string | null
  timed: boolean
  updated_at: Date
}

/**
 * What the agent has open that the one asking could change themselves: seen
 * by them, in a project that stands and is not archived, and theirs to edit.
 * A number said from anything wider would tell them of work they are not on.
 */
async function openWork(tx: Tx, ctx: AuthContext, agentId: string, hold: boolean): Promise<Open[]> {
  const rows = await tx<Open[]>`
    select t.id, t.author_id, t.project_id, t.assignee_ids, t.due_on::text as due_on,
           t.repeat_at is not null as timed, t.updated_at
    from task t join project p on p.id = t.project_id and p.archived_at is null and p.deleted_at is null
    where t.workspace_id = ${ctx.workspaceId} and t.assignee_ids @> array[${agentId}]::uuid[]
      and t.completed_at is null and t.deleted_at is null
    /* One order, for whoever else holds several of them. */
    order by t.id
    ${hold ? tx`for update of t` : tx``}`
  return rows.filter((t) => mayEdit(ctx, t.author_id, t.project_id))
}

/** What there is to hand over, for the window that asks: how many, and how many have a time. */
export async function toHandOver(tx: Tx, ctx: AuthContext, agentId: string): Promise<{ tasks: number; scheduled: number }> {
  const rows = await openWork(tx, ctx, agentId, false)
  return { tasks: rows.length, scheduled: rows.filter((t) => t.timed).length }
}

/** Who takes the tasks, once they are known to be somebody who may. */
type Taker = { id: string; name: string; agent: boolean }

/**
 * Whether these tasks may be left to this person or agent at all, asked
 * before anything is written: somebody joined and in this workspace, not the
 * agent itself, not a feedback page's actor, not an agent stopped for good
 * (its connector's account changed hands). All of those are one answer, so
 * it never says whether an id is somebody's elsewhere. An agent that takes
 * no work from the one pressing is refused by name, as giving it one task is.
 */
export async function takerOf(tx: Tx, ctx: AuthContext, agentId: string, to: string): Promise<Taker | 'nobody' | { not_taken: NotTaken }> {
  const [who] = await tx<{ id: string; name: string; agent: boolean }[]>`
    select a.id, a.name, g.actor_id is not null as agent
    from membership m join actor a on a.id = m.actor_id
    left join agent g on g.actor_id = m.actor_id
    where m.workspace_id = ${ctx.workspaceId} and m.actor_id = ${to} and m.actor_id <> ${agentId}
      and m.deleted_at is null and m.joined_at is not null and not page_actor(m.actor_id)
      and (g.actor_id is null or (g.deleted_at is null and g.stopped_at is null))`
  if (!who) return 'nobody'
  const [n] = await notTaking(tx, ctx, [who.id])
  return n ? { not_taken: n } : who
}

/**
 * Gives them: every open task the one pressing could give one at a time, and
 * none of them past `AGENT_HANDOVER_MOST`. Called in the transaction that
 * disconnects the agent, before it does.
 *
 * Every task is written before anybody is told of one. Telling an agent
 * takes its queue's lock (`agent_run:`), and putting an agent on a task with
 * a time takes the workspace's (`task_schedule:`): any other write takes the
 * second first, and told task by task this took them the other way round —
 * and kept the agent's queue from everybody for as long as it wrote.
 */
export async function handOver(
  tx: Tx,
  ctx: AuthContext,
  from: { id: string; name: string },
  to: Taker,
  look: () => void,
): Promise<{ handed: number; not_handed: number } | 'too_many'> {
  const open = await openWork(tx, ctx, from.id, true)
  if (open.length > AGENT_HANDOVER_MOST) return 'too_many'
  const who = await doer(tx, ctx.actorId)
  const byProject = new Map<string, number>()
  const given: Open[] = []
  let handed = 0
  for (const t of open) {
    /* In its place in the list, and once if they were on it already. */
    const next = [...new Set(t.assignee_ids.map((x) => (x === from.id ? to.id : x)))]
    const isNew = !t.assignee_ids.includes(to.id)
    if (await refusesPeople(tx, ctx, t.project_id, next, t.assignee_ids)) continue
    /* An agent put on a task with a time is a change of its schedule, which
       is then the presser's; the room under the caps is asked task by task. */
    if (t.timed && isNew && to.agent && (await maySchedule(tx, ctx, t.project_id, next, t.id)) !== 'ok') continue
    await tx`update task set assignee_ids = ${next}::uuid[] where id = ${t.id}`
    handed++
    byProject.set(t.project_id, (byProject.get(t.project_id) ?? 0) + 1)
    if (isNew) given.push(t)
    /* The task's own history says it, and GitHub, the webhooks and the open
       screens hear it, as of any change of assignee. `handover` keeps the
       line out of the feeds, which say it once a project, below. */
    await record(tx, ctx, 'task.update', {
      projectId: t.project_id,
      objectType: 'task',
      objectId: t.id,
      meta: { ...(isNew ? { given_to: to.name, given_ids: [to.id] } : { taken_off: from.name }), handover: from.id },
    })
    look()
  }
  for (const [projectId, tasks] of byProject) {
    await record(tx, ctx, 'task.handover', {
      projectId,
      meta: { tasks, taken_off: from.name, given_to: to.name },
      feedOnly: true,
    })
  }
  /* An agent is told of each, which is what wakes it, as when a person gives
     it several tasks at once on the board. */
  if (to.agent) {
    for (const t of given) {
      await notify(tx, ctx, {
        objectType: 'task',
        objectId: t.id,
        assignees: [to.id],
        watchers: false,
        kind: 'gave',
        whatFor: { assigned: (l) => LINES(l).gaveYou(who(l)) },
        settle: { since: t.updated_at },
      })
      look()
    }
  }
  /* A person is told once, on the one due soonest, and follows them all. */
  const first = given.reduce<Open | null>((a, t) => (a && (a.due_on ?? '9999') <= (t.due_on ?? '9999') ? a : t), null)
  if (first && !to.agent) {
    if (to.id !== ctx.actorId) {
      for (const t of given) await tx`select follow_for(${ctx.workspaceId}, 'task'::object_kind, ${t.id}, ${to.id})`
    }
    await notify(tx, ctx, {
      objectType: 'task',
      objectId: first.id,
      assignees: [to.id],
      watchers: false,
      kind: 'gave',
      whatFor: { assigned: (l) => (given.length > 1 ? LINES(l).gaveYouMore(who(l), given.length - 1) : LINES(l).gaveYou(who(l))) },
    })
  }
  return { handed, not_handed: open.length - handed }
}

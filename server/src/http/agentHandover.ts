import { AGENT_HANDOVER_MOST } from '@tracker/shared-schema'
import type { Tx } from '../db.js'
import type { AuthContext } from '../auth/context.js'
import { notTaking, type NotTaken } from '../intake.js'
import type { Tongue } from '../words.js'
import { doer, LINES, notify } from '../notify.js'
import { mayScheduleFor, roomToSchedule } from '../schedule.js'
import { until } from '../until.js'
import { recordAll } from './activity.js'
import { mayEdit } from './objects.js'
import { refusesPeopleOn } from './tasks.js'

/**
 * An agent's open tasks given to somebody as it is disconnected.
 *
 * Not a second way to assign. Each task is the change of assignee
 * `PATCH /tasks/:id` makes, made by the one pressing: `mayEdit` on the task,
 * `refusesPeopleOn` for who may be on it, `maySchedule`’s two halves where it has a time,
 * all under their own row-level security — and the triggers that ask again on
 * the row. A task that change would be refused on is left, and
 * `agent_disconnect` takes the agent off it, as it does every task.
 */

/**
 * What handing over may take of everybody else's time. It moves many tasks in
 * one transaction, and whoever changes one of them meanwhile waits for it
 * with a connection of the pool: so it has five seconds in all, every wait of
 * its own included, after which nothing of it is kept, and this many may go
 * at once on the whole server. A test sets both.
 */
export const HANDOVER = { deadline: 5000, slots: [1, 2, 3, 4] }

/**
 * Begins one, or null where another is in the way: one at a time in a
 * workspace, one for whoever presses, in whichever workspaces, and
 * `HANDOVER.slots` on the server. Refused at once, so presses never stand in
 * a line each with a connection of the pool, and let go with the transaction.
 *
 * Answers with the transaction to do it in, which keeps the time
 * (`until.ts`): past the deadline what is sent through it throws, so every
 * task in it goes back.
 */
export async function beginHandover(tx: Tx, ctx: AuthContext): Promise<Tx | null> {
  const timed = until(tx, performance.now() + HANDOVER.deadline)
  const [r] = await timed<{ alone: boolean }[]>`
    select pg_try_advisory_xact_lock(hashtext('agent_handover:' || ${ctx.workspaceId}::text))
       and pg_try_advisory_xact_lock(hashtext('agent_handover_by:' || ${ctx.actorId}::text)) as alone`
  if (!r?.alone) return null
  /* One after another, so it holds the first that is free and no more. */
  for (const slot of HANDOVER.slots) {
    const [s] = await timed<{ mine: boolean }[]>`select pg_try_advisory_xact_lock(hashtext('agent_handover_slot'), ${slot}::int) as mine`
    if (s?.mine) return timed
  }
  return null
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
async function openWork(tx: Tx, ctx: AuthContext, agentId: string): Promise<Open[]> {
  const rows = await tx<Open[]>`
    select t.id, t.author_id, t.project_id, t.assignee_ids, t.due_on::text as due_on,
           t.repeat_at is not null as timed, t.updated_at
    ${openOf(tx, ctx, agentId)}
    order by t.id`
  return rows.filter((t) => mayEdit(ctx, t.author_id, t.project_id))
}

const openOf = (tx: Tx, ctx: AuthContext, agentId: string) => tx`
    from task t join project p on p.id = t.project_id and p.archived_at is null and p.deleted_at is null
    where t.workspace_id = ${ctx.workspaceId} and t.assignee_ids @> array[${agentId}]::uuid[]
      and t.completed_at is null and t.deleted_at is null`

/**
 * What there is to hand over, for the window that asks: how many, and how
 * many have a time. Counted by the database, by what `mayEdit` looks at: an
 * agent may have ten thousand, and read here one by one they kept every other
 * request on the server waiting.
 */
export async function toHandOver(tx: Tx, ctx: AuthContext, agentId: string): Promise<{ tasks: number; scheduled: number }> {
  const groups = await tx<{ author_id: string; project_id: string; tasks: number; scheduled: number }[]>`
    select t.author_id, t.project_id, count(*)::int as tasks, count(t.repeat_at)::int as scheduled
    ${openOf(tx, ctx, agentId)}
    group by t.author_id, t.project_id`
  const mine = groups.filter((g) => mayEdit(ctx, g.author_id, g.project_id))
  return { tasks: mine.reduce((n, g) => n + g.tasks, 0), scheduled: mine.reduce((n, g) => n + g.scheduled, 0) }
}

/**
 * Whether there is more than one press gives. Asked before one begins, so
 * that an agent with thousands is refused with no handover's place on the
 * server taken, and none of them read.
 */
export async function tooMany(tx: Tx, ctx: AuthContext, agentId: string): Promise<boolean> {
  return (await toHandOver(tx, ctx, agentId)).tasks > AGENT_HANDOVER_MOST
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
 * The tasks are held from `agent_handover_hold` to the end of that
 * transaction, and everybody changing one waits. So what can be asked before
 * is, and what must be asked after — who may be on them — is asked in one go,
 * and what is written after is written in a few statements for all of them,
 * by the functions that ask and write it for one.
 *
 * Every task is written before anybody is told of one. Telling an agent
 * takes its queue's lock (`agent_run:`), and putting an agent on a task with
 * a time takes the workspace's (`task_schedule:`): any other write takes the
 * second first, and told task by task this took them the other way round.
 */
export async function handOver(
  tx: Tx,
  ctx: AuthContext,
  from: { id: string; name: string },
  to: Taker,
): Promise<{ handed: number; not_handed: number } | 'too_many'> {
  /* In its place in the list, and once if they were on it already. */
  const after = (t: Open) => [...new Set(t.assignee_ids.map((x) => (x === from.id ? to.id : x)))]
  const isNew = (t: Open) => !t.assignee_ids.includes(to.id)
  /** Those of them it could be put on, one at a time. */
  const giveable = async (tasks: Open[]): Promise<Open[]> => {
    const refused = await refusesPeopleOn(
      tx,
      ctx,
      tasks.map((t) => ({ projectId: t.project_id, next: after(t), had: t.assignee_ids })),
    )
    return tasks.filter((_, i) => refused[i] === null)
  }

  /* An agent put on a task with a time is a change of its schedule, which is
     then the presser's. Who it is asked of is the project and the people. */
  const changesSchedule = (t: Open) => t.timed && isNew(t) && to.agent
  const askedTime = new Map<string, Awaited<ReturnType<typeof mayScheduleFor>>>()
  const mayTime = async (t: Open) => {
    const next = after(t)
    const key = [t.project_id, ...next].join(' ')
    const known = askedTime.get(key) ?? (await mayScheduleFor(tx, ctx, t.project_id, next))
    askedTime.set(key, known)
    return known
  }

  const who = await doer(tx, ctx.actorId)
  const before = await openWork(tx, ctx, from.id)
  if (before.length > AGENT_HANDOVER_MOST) return 'too_many'
  for (const t of await giveable(before)) if (changesSchedule(t)) await mayTime(t)

  /* Held, and read again as they are now. Who may be on them is asked only
     here of what is written: holding them may have waited for somebody who
     meanwhile took the new one off a project. Whether a time may be set is
     kept from before: it is the presser's right, and whom the agents on the
     task take work from, which each run asks again. */
  await tx`select agent_handover_hold(${from.id}, ${to.id}, true)`
  const open = await openWork(tx, ctx, from.id)
  if (open.length > AGENT_HANDOVER_MOST) return 'too_many'
  /* Counted a moment ago, and no longer the presser's to give: the agent
     comes off them like off the rest, so they are said among those not
     handed over. Finished, deleted or given to somebody else since, they
     are not left with nobody by this, and are not. */
  const still = new Set(open.map((t) => t.id))
  const missing = before.filter((t) => !still.has(t.id)).map((t) => t.id)
  const settled = missing.length
    ? await tx<{ id: string }[]>`
        select id from task where id = any(${missing}::uuid[])
          and (completed_at is not null or deleted_at is not null or not assignee_ids @> array[${from.id}]::uuid[])`
    : []
  const lost = missing.length - settled.length
  const given: Open[] = []
  const together: Open[] = []
  for (const t of await giveable(open)) {
    /* The room under the caps is what the one before it left, so these are
       asked and written one at a time: an agent has twenty at most. */
    if (changesSchedule(t)) {
      const agents = await mayTime(t)
      if (!Array.isArray(agents) || (await roomToSchedule(tx, t.id, agents)) !== 'ok') continue
      await tx`update task set assignee_ids = ${after(t)}::uuid[] where id = ${t.id}`
    } else together.push(t)
    given.push(t)
  }
  if (together.length) {
    await tx`
      update task t set assignee_ids = x.next
      from jsonb_to_recordset(${tx.json(together.map((t) => ({ id: t.id, next: after(t) })))}) as x(id uuid, next uuid[])
      where t.id = x.id`
  }

  /* Each task's own history says it, and GitHub, the webhooks and the open
     screens hear it, as of any change of assignee. `handover` keeps the line
     out of the feeds, which say it once a project, below. */
  await recordAll(
    tx,
    ctx,
    'task.update',
    given.map((t) => ({
      projectId: t.project_id,
      objectType: 'task',
      objectId: t.id,
      meta: { ...(isNew(t) ? { given_to: to.name, given_ids: [to.id] } : { taken_off: from.name }), handover: from.id },
    })),
  )
  await recordAll(
    tx,
    ctx,
    'task.handover',
    [...new Set(given.map((t) => t.project_id))].map((projectId) => ({
      projectId,
      meta: { tasks: given.filter((t) => t.project_id === projectId).length, taken_off: from.name, given_to: to.name },
      feedOnly: true,
    })),
  )

  const theirs = given.filter(isNew)
  const told = (first: Open, more: number) => ({
    objectType: 'task' as const,
    objectId: first.id,
    assignees: [to.id],
    watchers: false,
    kind: 'gave' as const,
    whatFor: { assigned: (l: Tongue) => (more ? LINES(l).gaveYouMore(who(l), more) : LINES(l).gaveYou(who(l))) },
  })
  if (theirs.length && to.agent) {
    /* An agent is told of each, which is what wakes it, as when a person
       gives it several tasks at once on the board. */
    await notify(tx, ctx, {
      ...told(theirs[0]!, 0),
      settle: { since: theirs[0]!.updated_at },
      each: theirs.map((t) => ({ objectId: t.id, since: t.updated_at })),
    })
  } else if (theirs.length) {
    /* A person is told once, on the one due soonest, and follows them all. */
    const first = theirs.reduce((a, t) => ((a.due_on ?? '9999') <= (t.due_on ?? '9999') ? a : t))
    if (to.id !== ctx.actorId) {
      await tx`
        select follow_for(${ctx.workspaceId}, 'task'::object_kind, x, ${to.id})
        from unnest(${theirs.map((t) => t.id)}::uuid[]) x`
    }
    await notify(tx, ctx, told(first, theirs.length - 1))
  }
  return { handed: given.length, not_handed: open.length - given.length + lost }
}

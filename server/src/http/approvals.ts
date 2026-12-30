import { Hono } from 'hono'
import { z } from 'zod'
import { v7 as uuidv7 } from 'uuid'
import { APPROVAL_REF, ApprovalKind, RUNNER_HELD_KINDS } from '@tracker/shared-schema'
import { withActor } from '../db.js'
import { allow, allowIn, type AuthContext } from '../auth/context.js'
import { record } from './activity.js'
import { publishTo } from '../realtime.js'
import { askedApprovalNote, oneLine, whoMayApprove } from '../questions.js'
import { connectedBy, forbidden, isInProject, missing, subscribe } from './objects.js'

/**
 * An agent asks before it does something that cannot be taken back.
 * Asking is an agent's (`question.ask`);
 * answering is `PUT /api/comments/:id/answer`, which reads an approval
 * apart from any other question (`objects.ts`); the standing approvals are
 * read and taken back here.
 */
type Vars = { ctx: AuthContext }
export const approvals = new Hono<{ Variables: Vars }>()

/** What an approval says, on a task or in a conversation (`roomQuestions.ts`). */
export const AskApproval = z.object({
  /* Bounded before it is cleaned too: a megabyte of nothing is refused, not read. */
  what: z.string().max(2000).transform(oneLine).pipe(z.string().min(1).max(200)),
  kind: ApprovalKind,
  ref: z.string().regex(APPROVAL_REF).nullish(),
})

/*
 * An approval asked. Written as a question on the task, its choices the
 * server's (`approval_choices`), asked of whoever connected the agent and
 * whoever runs the project. A standing approval of this agent, project
 * and kind answers it at once — written answered, telling nobody. For the
 * three kinds the runner holds there is none of those, but the agent's own
 * switch: on, the push, the merge or the deletion is allowed
 * already, so nobody is asked and nothing is written — an
 * approval left on the task would be a second key, spent by some later
 * run after the switch went off. On when this run was claimed, that is:
 * the runner keeps to what the claim told it, so a switch turned on since
 * asks as before (`agent_run_goes_unasked`, migration 521). Neither answers a trial, nor an agent
 * whose run a session on the workspace's own domain started
 * (`agent_on_a_host_now`, migration 517): that asks a person, and the
 * answer says why (`held_by_domain`). An open
 * approval of the same kind the agent asked on the task before is folded
 * to Replaced: only the newest is live.
 */
approvals.post('/tasks/:id/approvals', async (c) => {
  const ctx = c.get('ctx')
  const taskId = c.req.param('id')
  const body = AskApproval.safeParse(await c.req.json().catch(() => ({})))
  if (!body.success)
    return c.json({ error: { code: 'invalid', message: 'what (1–200 characters), kind (like github.merge) and ref are expected.' } }, 400)
  const { what, kind } = body.data
  const ref = body.data.ref ?? null
  const projectId = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    const [row] = await tx<{ project_id: string }[]>`select project_id from task where id = ${taskId} and deleted_at is null`
    return row?.project_id ?? null
  })
  if (!projectId) return c.json(missing, 404)
  if (!allowIn(ctx, 'question.ask', projectId, { inProject: true }) || !allow(ctx, 'content.create', { inProject: true }))
    return c.json({ error: { code: 'forbidden', message: 'Only an agent asks for approval.' } }, 403)

  const id = uuidv7()
  const made = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    if (!(await isInProject(tx, projectId))) return 'missing' as const
    const asked = await whoMayApprove(tx, ctx, taskId, projectId)
    const [may] = await tx<{ switched: boolean; claimed: boolean; held: boolean }[]>`
      select g.git_without_asking and g.reach = 'runner' as switched, agent_run_goes_unasked(${taskId}) as claimed,
             agent_on_a_host_now(g.actor_id) as held
      from agent g where g.actor_id = ${ctx.actorId} and g.workspace_id = ${ctx.workspaceId} and g.deleted_at is null`
    const byItself = may !== undefined && !may.held && !ctx.trialRun
    const runners = (RUNNER_HELD_KINDS as readonly string[]).includes(kind)
    const switched = byItself && may.switched && may.claimed && runners
    if (!asked.length && !switched) return 'nobody' as const
    const [allowed] = switched
      ? []
      : await tx<{ id: string }[]>`
      select id from agent_allow
      where agent_id = ${ctx.actorId} and project_id = ${projectId} and kind = ${kind} and taken_back_at is null`
    const standing = byItself ? allowed : undefined
    /* Asked only because of where its work came from: said, or the agent
       and whoever reads it take the switch for broken. */
    const held = may?.held === true && !ctx.trialRun && (allowed !== undefined || (may.switched && runners))
    const replaced = await tx<{ id: string }[]>`
      update comment set closed_at = now(), closed_by = ${ctx.actorId}, closed_why = 'replaced'
      where object_type = 'task' and object_id = ${taskId} and author_id = ${ctx.actorId}
        and approval_kind = ${kind} and answered_at is null and closed_at is null and deleted_at is null
      returning id`
    /* The older ones drop out of every Needs you they were in. */
    if (replaced.length)
      await publishTo(
        tx,
        asked.map((x) => `actor:${x}`),
        'notification',
        { reason: 'asked', object_type: 'task', object_id: taskId, workspace_id: ctx.workspaceId },
      )
    if (switched) return { id: null, asked: [], approved: true, standing: true, replaced: replaced.map((r) => r.id) }
    const said = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: what }] }] }
    await tx`
      insert into comment
        (id, workspace_id, project_id, object_type, object_id, author_id, body, origin,
         choices, asked, approval_kind, approval_what, approval_ref, approval_allow, answer, answered_at)
      values (${id}, ${ctx.workspaceId}, ${projectId}, 'task', ${taskId}, ${ctx.actorId},
              ${tx.json(said as never)}, ${ctx.viaMcp ? 'mcp' : 'web'}::origin_kind,
              approval_choices(${kind}), ${asked}::uuid[], ${kind}, ${what}, ${ref},
              ${standing?.id ?? null}, ${standing ? 0 : null}, ${standing ? tx`now()` : null})`
    await subscribe(tx, ctx, 'task', taskId)
    /* Allowed without asking: written so the task says what happened, and
       nobody is told. */
    if (!standing) await askedApprovalNote(tx, ctx, taskId, said, asked, kind)
    await record(tx, ctx, 'task.comment', { projectId, objectType: 'task', objectId: taskId })
    return {
      id,
      asked,
      approved: standing ? true : null,
      standing: Boolean(standing),
      replaced: replaced.map((r) => r.id),
      ...(held ? { held_by_domain: true } : {}),
    }
  })
  if (made === 'missing') return c.json(missing, 404)
  if (made === 'nobody') return c.json({ error: { code: 'nobody_to_ask', message: 'No one who may approve this can see this task.' } }, 409)
  return c.json(made, 201)
})

/*
 * The agent closes a question of its own nobody has answered — it got its
 * answer another way. Any question, an approval or not; never somebody
 * else's, and never through anything but the agent that asked.
 */
approvals.put('/comments/:id/closed', async (c) => {
  const ctx = c.get('ctx')
  const id = c.req.param('id')
  const said = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    const [q] = await tx<
      {
        author_id: string
        project_id: string | null
        object_id: string
        choices: unknown
        answered_at: string | null
        closed_at: string | null
        asked: string[] | null
      }[]
    >`select author_id, project_id, object_id, choices, answered_at, closed_at, asked from comment
      where id = ${id} and deleted_at is null and object_type = 'task'`
    if (!q || !q.choices) return 'missing' as const
    if (q.author_id !== ctx.actorId || !allowIn(ctx, 'question.ask', q.project_id ?? undefined, { inProject: true }))
      return 'forbidden' as const
    if (q.answered_at) return 'answered' as const
    if (q.closed_at) return 'closed' as const
    await tx`update comment set closed_at = now(), closed_by = ${ctx.actorId}, closed_why = 'closed' where id = ${id}`
    if (q.asked?.length)
      await publishTo(
        tx,
        q.asked.map((x) => `actor:${x}`),
        'notification',
        { reason: 'asked', object_type: 'task', object_id: q.object_id, workspace_id: ctx.workspaceId },
      )
    await record(tx, ctx, 'task.comment', { projectId: q.project_id, objectType: 'task', objectId: q.object_id })
    return 'done' as const
  })
  if (said === 'missing') return c.json(missing, 404)
  if (said === 'forbidden') return c.json({ error: { code: 'forbidden', message: 'Only the agent that asked closes its question.' } }, 403)
  if (said === 'answered') return c.json({ error: { code: 'answered', message: 'Someone already answered this question.' } }, 409)
  if (said === 'closed') return c.json({ error: { code: 'closed', message: 'This question is closed already.' } }, 409)
  return c.json({ ok: true, closed_why: 'closed' })
})

/* `made_at` to the microsecond, and the id — the newest first. */
const cursorOf = (s: string | undefined) => {
  const m = s ? /^(.+)_([0-9a-f-]{36})$/.exec(s) : null
  return m && !Number.isNaN(Date.parse(m[1]!)) ? { at: m[1]!, id: m[2]! } : null
}

/*
 * An agent's standing approvals — Allowed without asking on its page. Only
 * the rows the reader may take back are read (`aa_read`): whoever connected
 * it, and in each project whoever runs it. Never through a token.
 */
approvals.get('/agents/:id/allows', async (c) => {
  const ctx = c.get('ctx')
  const agentId = c.req.param('id')
  if (ctx.agent || ctx.viaMcp || !allow(ctx, 'people.read')) return c.json(forbidden, 403)
  const from = cursorOf(c.req.query('cursor'))
  const most = 100
  const rows = await withActor(
    ctx.actorId,
    ctx.workspaceId,
    (tx) => tx<
      {
        id: string
        project_id: string
        project_name: string
        kind: string
        made_by: string | null
        made_by_name: string | null
        made_at: string
        at_key: string
      }[]
    >`
      select w.id, w.project_id, p.name as project_name, w.kind, w.made_by, a.name as made_by_name, w.made_at,
             to_char(w.made_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as at_key
      from agent_allow w
      join project p on p.id = w.project_id and p.deleted_at is null
      left join actor a on a.id = w.made_by
      where w.agent_id = ${agentId} and w.taken_back_at is null
        and w.project_id in (select visible_projects())
        ${from ? tx`and (w.made_at, w.id) < (${from.at}::text::timestamptz, ${from.id}::uuid)` : tx``}
      order by w.made_at desc, w.id desc
      limit ${most + 1}`,
  )
  const page = rows.slice(0, most)
  const last = page[page.length - 1]
  return c.json({
    allows: page.map(({ at_key: _k, ...r }) => r),
    next_cursor: rows.length > most && last ? `${last.at_key}_${last.id}` : null,
  })
})

/* Taking one back: the same people, in person. Answered at once; the next
   approval of that kind asks again. */
approvals.delete('/agents/:id/allows/:allowId', async (c) => {
  const ctx = c.get('ctx')
  const agentId = c.req.param('id')
  const allowId = c.req.param('allowId')
  const [row] = await withActor(
    ctx.actorId,
    ctx.workspaceId,
    (tx) => tx<{ project_id: string; kind: string }[]>`
      select project_id, kind from agent_allow where id = ${allowId} and agent_id = ${agentId} and taken_back_at is null`,
  )
  if (!row) return c.json(missing, 404)
  const connectedIt = await connectedBy(ctx, agentId)
  /* `approval.take_back`, not `approval.answer`: it only narrows what the
     agent may do, so a session on a workspace's own domain and an unproved
     address still may — the weekly audit. */
  if (!allowIn(ctx, 'approval.take_back', row.project_id, { inProject: true, connectedIt })) return c.json(forbidden, 403)
  const said = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    const [r] = await tx<{ said: string }[]>`select take_back_allow(${allowId}) as said`
    if (r?.said === 'done')
      await record(tx, ctx, 'agent.allow.take_back', { meta: { agent_id: agentId, project_id: row.project_id, kind: row.kind } })
    return r?.said ?? 'missing'
  })
  if (said !== 'done') return c.json(missing, 404)
  return c.json({ ok: true })
})

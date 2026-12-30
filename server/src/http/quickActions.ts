import { Hono } from 'hono'
import { z } from 'zod'
import { withActor, type Tx } from '../db.js'
import { allowIn, type AuthContext } from '../auth/context.js'
import { missing } from './objects.js'

type Vars = { ctx: AuthContext }

/**
 * Quick actions. A request kept with
 * its name and the agent it is for. Nothing here sends one: the window puts
 * its words in a comment, which is written through the comments' own door
 * and by its own rights.
 */
export const quickActions = new Hono<{ Variables: Vars }>()

const Kept = z.object({
  name: z.string().trim().min(1).max(60),
  text: z.string().trim().min(1).max(2000),
  agent_id: z.uuid().nullish(),
  /** The project's, for everybody on it; otherwise the asker's own. */
  shared: z.boolean().default(false),
})

type Action = { id: string; name: string; text: string; agent_id: string | null }

const refused = (code: string, message?: string) => ({ error: { code, ...(message ? { message } : {}) } })
const isUuid = (s: string) => z.uuid().safeParse(s).success

/* Kept by a person at the screen: words an agent or a token could leave here
   are words somebody else sends in their own name. */
const mayKeep = (ctx: AuthContext, shared: boolean, projectId: string) =>
  !ctx.agent && !ctx.viaMcp && !ctx.viaGithub && !ctx.viaImport && allowIn(ctx, shared ? 'project.tools' : 'content.create', projectId)

const seen = (tx: Tx, id: string) => tx`select 1 from project where id = ${id} and deleted_at is null`

quickActions.get('/projects/:id/quick-actions', async (c) => {
  const ctx = c.get('ctx')
  const id = c.req.param('id')
  if (!isUuid(id)) return c.json(missing, 404)
  const row = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    const [p] = await tx<{ project: Action[]; mine: Action[] | null }[]>`
      select p.quick_actions as project,
             (select m.quick_actions from membership m
              where m.actor_id = ${ctx.actorId} and m.workspace_id = ${ctx.workspaceId} and m.deleted_at is null) as mine
      from project p where p.id = ${id} and p.deleted_at is null`
    return p
  })
  if (!row) return c.json(missing, 404)
  return c.json({ mine: row.mine ?? [], project: row.project, may_share: mayKeep(ctx, true, id) })
})

quickActions.put('/projects/:id/quick-actions/:action', async (c) => {
  const ctx = c.get('ctx')
  const { id, action } = c.req.param()
  const body = Kept.safeParse(await c.req.json().catch(() => ({})))
  if (!isUuid(id)) return c.json(missing, 404)
  if (!body.success || !isUuid(action)) return c.json(refused('invalid'), 400)
  const { shared, name, text, agent_id = null } = body.data
  const done = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    if (!(await seen(tx, id)).length) return 'missing' as const
    if (!mayKeep(ctx, shared, id)) return 'forbidden' as const
    if (agent_id) {
      const [on] = await tx`
        select 1 from project_member pm join agent g on g.actor_id = pm.actor_id
        where pm.project_id = ${id} and pm.actor_id = ${agent_id} and pm.deleted_at is null`
      if (!on) return 'invalid' as const
    }
    const kept = { id: action, name, text, agent_id }
    if (!shared) {
      const [r] = await tx<{ n: number | null }[]>`select keep_my_quick_action(${action}, ${tx.json(kept)}) as n`
      return r?.n == null ? ('too_many' as const) : ('ok' as const)
    }
    await tx`select 1 from project where id = ${id} for update`
    const wrote = await tx`
      update project set quick_actions = quick_actions_with(quick_actions, ${action}, ${tx.json(kept)})
      where id = ${id} and deleted_at is null
        and jsonb_array_length(quick_actions_with(quick_actions, ${action}, ${tx.json(kept)})) <= 20
      returning 1`
    return wrote.length ? ('ok' as const) : ('too_many' as const)
  })
  if (done === 'missing') return c.json(missing, 404)
  if (done === 'forbidden') return c.json(refused('forbidden'), 403)
  if (done === 'invalid') return c.json(refused('invalid', 'That agent isn’t on this project.'), 400)
  if (done === 'too_many') return c.json(refused('too_many', 'Up to 20 quick actions. Delete one first.'), 409)
  return c.json({ ok: true })
})

quickActions.delete('/projects/:id/quick-actions/:action', async (c) => {
  const ctx = c.get('ctx')
  const { id, action } = c.req.param()
  const shared = c.req.query('shared') === 'true'
  if (!isUuid(id) || !isUuid(action)) return c.json(missing, 404)
  const done = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    if (!(await seen(tx, id)).length) return 'missing' as const
    if (!mayKeep(ctx, shared, id)) return 'forbidden' as const
    if (shared) await tx`update project set quick_actions = quick_actions_with(quick_actions, ${action}, null) where id = ${id}`
    else await tx`select keep_my_quick_action(${action}, null)`
    return 'ok' as const
  })
  if (done === 'missing') return c.json(missing, 404)
  if (done === 'forbidden') return c.json(refused('forbidden'), 403)
  return c.json({ ok: true })
})

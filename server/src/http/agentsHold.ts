import { Hono } from 'hono'
import { z } from 'zod'
import { withActor, type Tx } from '../db.js'
import { allow, type AuthContext } from '../auth/context.js'
import { agentsHoldOf, type AgentsHold } from '../agentsHold.js'
import { publish, publishTo } from '../realtime.js'
import { record } from './activity.js'
import { told } from './runner.js'

type Vars = { ctx: AuthContext }

/**
 * Every agent in the workspace stopped by one press, and turned back on by
 * another, migration 536.
 */
export const agentsHold = new Hono<{ Variables: Vars }>()

/** How long the press waits for the writes that began before it, and how
    often it looks. Longer than one statement of a request may run
    (`db.ts`); a test shortens it. */
export const HOLD = { wait: 20_000, every: 50 }

const NOT_THEIRS = { error: { code: 'forbidden', message: 'Only the owner can stop agents or turn them back on.' } }
const NOT_ON_A_HOST = { error: { code: 'not_on_a_host', message: 'Open Tuff at usetuff.com to change this.' } }
const STILL_WRITING = {
  error: { code: 'busy', message: 'Agents are stopped, but something one of them began is still being saved. Try again in a moment.' },
}

type Run = { run_id: string; agent_id: string; project_id: string | null; object_type: string; object_id: string }

/** The open screens hear that a run changed, as `told` says it. */
const tell = (tx: Tx, r: Run) =>
  told(tx, { id: r.run_id, agent_id: r.agent_id, project_id: r.project_id, object_type: r.object_type, object_id: r.object_id })

/**
 * The flag written, its lines, and everybody told: each person in the
 * workspace on their own topic, so a band shows or goes on whatever screen
 * they are on. Committed before anything waits, so from here on nothing
 * new starts and nothing new is written. Null for somebody who may not.
 */
async function press(ctx: AuthContext, on: boolean): Promise<{ hold: AgentsHold | null } | null> {
  return withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    const [r] = await tx<{ changed: boolean; project_ids: string[] }[]>`select changed, project_ids from agents_hold(${on})`
    if (!r) return null
    const hold = await agentsHoldOf(tx, ctx.workspaceId)
    if (!r.changed) return { hold }
    /* The workspace's own line, which the audit log reads. Each project's
       was written by `agents_hold`, for its Activity. */
    await record(tx, ctx, on ? 'agents.hold' : 'agents.release')
    await publishTo(
      tx,
      r.project_ids.map((id) => `project:${id}`),
      on ? 'project.agents.hold' : 'project.agents.release',
      { object_type: null, object_id: null, actor_id: ctx.actorId, tab: ctx.tab ?? null },
    )
    const people = await tx<{ actor_id: string }[]>`
      select m.actor_id from membership m
      where m.workspace_id = ${ctx.workspaceId} and m.deleted_at is null and m.joined_at is not null
        and not exists (select 1 from agent g where g.actor_id = m.actor_id)`
    await publishTo(
      tx,
      people.map((p) => `actor:${p.actor_id}`),
      'agents.hold',
      { workspace_id: ctx.workspaceId, agents_hold: hold },
    )
    /* What waits says why, or stops saying it. */
    const waiting = await tx<Run[]>`select * from agents_hold_waiting()`
    for (const w of waiting) {
      if (w.object_type === 'conversation')
        await publish(`conversation:${w.object_id}`, 'agent.working', { conversation_id: w.object_id, agent_id: w.agent_id }, tx)
      else await tell(tx, w)
    }
    /* And the claims already open take it now rather than at their next look. */
    if (!on) await publishTo(tx, [...new Set(waiting.map((w) => `runner:${w.agent_id}`))], 'run.queued', {})
    return { hold }
  })
}

/**
 * The runs going stopped, and what agents say they are doing taken away,
 * once every write that began before the press has landed or failed.
 * `force` stops them without having waited it out. Null while a write is
 * still going; with the count, the hold as it is now, which somebody may
 * have ended meanwhile.
 */
async function settle(ctx: AuthContext, force: boolean): Promise<{ stopped: number; hold: AgentsHold | null } | null> {
  return withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    if (!force) {
      const [q] = await tx<{ quiet: boolean }[]>`select agents_hold_quiet() as quiet`
      if (q?.quiet !== true) return null
    }
    const runs = await tx<Run[]>`select * from agents_hold_stop()`
    for (const r of runs) await tell(tx, r)
    const said = await tx<
      { agent_id: string; project_id: string | null; conversation_id: string | null }[]
    >`select * from agents_hold_hush()`
    for (const s of said) {
      if (s.project_id) await publish(`project:${s.project_id}`, 'agent.status', { agent_id: s.agent_id, task_id: null }, tx)
      if (s.conversation_id)
        await publish(
          `conversation:${s.conversation_id}`,
          'agent.working',
          { conversation_id: s.conversation_id, agent_id: s.agent_id },
          tx,
        )
    }
    return { stopped: runs.length, hold: await agentsHoldOf(tx, ctx.workspaceId) }
  })
}

/** Who may, asked before the body is read: `agents.hold`, in a session of
    their own. The database asks the same again (`agents_hold_mine`). */
function refused(ctx: AuthContext) {
  if (!ctx.viaMcp && !ctx.agent && ctx.sessionId && allow(ctx, 'agents.hold')) return null
  return ctx.host && ctx.role === 'owner' ? NOT_ON_A_HOST : NOT_THEIRS
}

/**
 * Stop all agents. The body says it is the press. The flag first, so
 * nothing new starts; the runs going at once, so one agent's slow write
 * keeps no other at work; then the writes already going are waited for, and
 * any run they left. The answer means that nothing an agent wrote lands
 * after it. `busy` when a write outlasted the wait: agents are stopped and
 * so are their runs, and the press again waits for that one write.
 *
 * A try that fails — two of the database's locks crossed — is made again.
 * The flag alone stops a run too: its runner is told at its next call
 * (`runner.ts`).
 */
agentsHold.post('/workspace/agents/stop', async (c) => {
  const ctx = c.get('ctx')
  const no = refused(ctx)
  if (no) return c.json(no, 403)
  const body = z.strictObject({ stop: z.literal(true) }).safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: { code: 'invalid' } }, 400)
  const pressed = await press(ctx, true)
  if (!pressed) return c.json(NOT_THEIRS, 403)
  const until = Date.now() + HOLD.wait
  let stopped = 0
  let failed: unknown = null
  const attempt = async (force: boolean) => {
    try {
      const done = await settle(ctx, force)
      stopped += done?.stopped ?? 0
      failed = null
      return done
    } catch (e) {
      failed = e
      return null
    }
  }
  await attempt(true)
  for (;;) {
    const done = await attempt(false)
    if (done) return c.json({ ok: true, agents_hold: done.hold, stopped })
    if (Date.now() >= until) break
    await new Promise((r) => setTimeout(r, HOLD.every))
  }
  await attempt(true)
  if (failed) throw failed
  return c.json(STILL_WRITING, 503)
})

/** Turn agents on: the flag goes, and what waited is taken as runners ask for it. */
agentsHold.post('/workspace/agents/start', async (c) => {
  const ctx = c.get('ctx')
  const no = refused(ctx)
  if (no) return c.json(no, 403)
  const body = z.strictObject({ start: z.literal(true) }).safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: { code: 'invalid' } }, 400)
  const pressed = await press(ctx, false)
  if (!pressed) return c.json(NOT_THEIRS, 403)
  return c.json({ ok: true, agents_hold: pressed.hold, stopped: 0 })
})

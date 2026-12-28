import { Hono } from 'hono'
import { z } from 'zod'
import { withActor, type Tx } from '../db.js'
import { allow, type AuthContext } from '../auth/context.js'
import { STOP_WORDS, stoppedOn } from '../doing.js'
import { RunnerCliName, SPEND_COST_MOST, SPEND_TOKENS_MOST } from '@tracker/shared-schema'
import { agentsHoldOf, agentsStoppedIn } from '../agentsHold.js'
import { STEPS_KEPT, StepIn, keptStep, reachedByRunner, spendLine, told } from './runner.js'

type Vars = { ctx: AuthContext }

/**
 * An MCP agent's work, said by its CLI's hooks,
 *
 * An agent somebody starts in a terminal and connects through MCP has no
 * runner reading its CLI. Claude Code's and Codex's hooks run a program
 * after every tool, which cleans the step on the machine and sends it here
 * with the agent's own token; the answer says whether a person pressed
 * Stop, and the program before the next tool refuses it when one did.
 *
 * The session is the CLI's, held to the agent: one agent's session id names
 * nothing of another's. The task is the one the session's own `set_status`
 * named, which the hook sends as `bind`; the run is opened and closed by
 * the server (`agent_hook_heard`, migration 451), never by the agent.
 *
 * An agent's own token, an agent not reached by runner (`agent.hook`): a
 * person, a person's token or session, and a runner agent are `403`.
 */
export const agentHooks = new Hono<{ Variables: Vars }>()

const forbidden = { error: { code: 'forbidden' } }

/** What a stopped agent's CLI is told while every agent here is: `STOP_WORDS`
    asks for a comment, which would be refused. */
const ALL_STOPPED_WORDS =
  'Agents are stopped in this workspace. Stop now and end your turn. Nothing you write in Tuff is saved until the owner turns agents back on.'

/** The CLI's own session id: words a shell or a path would read as no more. */
const Session = z.string().regex(/^[A-Za-z0-9._:-]{1,200}$/)
/* A name drawn on the run for everybody who reads it — the machine, the
   model, the CLI's version — with no control character and no format one,
   which could make one read as another. */
const Said = (most: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(most)
    .refine((s) => !/[\p{Cc}\p{Cf}]/u.test(s))
/* What one turn spent: no more than one spend line may say. */
const Tokens = z.int().min(0).max(SPEND_TOKENS_MOST)

const Heard = z.object({
  session: Session,
  cli: RunnerCliName,
  cli_version: Said(40).nullish(),
  machine: Said(100),
  model: Said(80).nullish(),
  /* A task id or its handle; one it cannot see is not an error, and binds nothing. */
  bind: z.string().max(100).nullish(),
  /* None at all is a question: whether to stop, or a bind, or the end. */
  steps: z.array(StepIn).max(50).default([]),
  usage: z
    .object({
      input: Tokens,
      output: Tokens,
      cache_read: Tokens.default(0),
      cache_write: Tokens.default(0),
      cost_usd: z.number().min(0).max(SPEND_COST_MOST).nullish(),
    })
    .nullish(),
  end: z.boolean().optional(),
})

/**
 * Whether the one asking may send its hooks' steps: an agent, through its
 * own token — not a session signed in as it — not reached by runner. Asked
 * of `can()`, fed what the database says about the runner.
 */
async function isHooked(ctx: AuthContext): Promise<boolean> {
  if (!ctx.agent || !ctx.viaMcp || ctx.sessionId) return false
  return allow(ctx, 'agent.hook', { runner: await reachedByRunner(ctx) })
}

const HANDLE = /^([A-Za-z]{1,3}[0-9]*)-([1-9][0-9]{0,8})$/

/**
 * The task a bind names, as the agent sees it: by its id or its handle,
 * under the agent's own policies. One it cannot see is null — the same as
 * one that is not there, so a bind tells nobody what exists.
 */
async function taskSeen(tx: Tx, ctx: AuthContext, said: string): Promise<string | null> {
  const asked = said.trim()
  if (z.uuid().safeParse(asked).success) {
    const [t] = await tx<{ id: string }[]>`select id from task where id = ${asked} and deleted_at is null`
    return t?.id ?? null
  }
  const h = HANDLE.exec(asked)
  if (!h) return null
  const [t] = await tx<{ id: string }[]>`
    select t.id from project p
    join task t on t.project_id = p.id and t.number = ${Number(h[2])} and t.deleted_at is null
    where p.workspace_id = ${ctx.workspaceId} and p.key = ${h[1]!.toUpperCase()} and p.deleted_at is null
    limit 1`
  return t?.id ?? null
}

/** The task a session of this agent's is at, under its own policy too (`ahs_read`) — or null. */
async function sessionTask(tx: Tx, ctx: AuthContext, session: string): Promise<string | null> {
  const [s] = await tx<{ task_id: string | null }[]>`
    select task_id from agent_hook_session
    where agent_id = ${ctx.actorId} and workspace_id = ${ctx.workspaceId} and session = ${session}`
  return s?.task_id ?? null
}

/**
 * The answer: whether a person stopped this agent on the session's task,
 * with what it is told. A subagent's session is `<session>:<agent>`, and a
 * Stop on its parent's task holds it too — the work a subagent does is the
 * parent's, and a Stop that let it go on would hold nothing.
 */
async function stopAnswer(tx: Tx, ctx: AuthContext, session: string, taskId: string | null) {
  /* Every agent here is stopped, this one whatever its task. */
  const all = await agentsHoldOf(tx, ctx.workspaceId)
  if (all) return { stop: true, all: true, by_name: all.by_name, at: all.at, words: ALL_STOPPED_WORDS }
  const cut = session.indexOf(':')
  const parent = cut > 0 ? await sessionTask(tx, ctx, session.slice(0, cut)) : null
  let stopped = taskId ? await stoppedOn(tx, ctx.actorId, taskId) : null
  if (!stopped && parent) stopped = await stoppedOn(tx, ctx.actorId, parent)
  return stopped ? { stop: true, by_name: stopped.by_name, at: stopped.at, words: STOP_WORDS } : { stop: false }
}

/**
 * After a tool: the steps since the last call, at most fifty, cut and kept
 * as a runner's are; a `bind` when the session's own `set_status` named a
 * task; what the turn spent; `end` when the session ended. Answers whether
 * to stop. The server numbers the steps itself, after the run's last: a
 * hook that lost its count would otherwise send numbers the run already
 * has, and its steps would be dropped as sent before.
 */
agentHooks.post('/hooks/steps', async (c) => {
  const ctx = c.get('ctx')
  if (!(await isHooked(ctx))) return c.json(forbidden, 403)
  const body = Heard.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: { code: 'invalid' } }, 400)
  const b = body.data
  const steps = b.steps.map(keptStep)
  const cost = b.usage?.cost_usd == null ? null : Math.round(b.usage.cost_usd * 1e6) / 1e6
  const usage = b.usage ? { ...b.usage, cost_usd: cost } : null
  const answer = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    /* Every agent here is stopped: no run is opened and no step kept. What
       a turn already spent and the session's end are taken as ever. */
    const stopped = await agentsStoppedIn(tx, ctx.workspaceId)
    if (stopped) steps.length = 0
    const bind = b.bind && !stopped ? await taskSeen(tx, ctx, b.bind) : null
    const [h] = await tx<{ task_id: string | null; run_id: string | null; changed: string[]; counted: string | null }[]>`
      select * from agent_hook_heard(${b.session}, ${b.machine}, ${b.cli}, ${b.cli_version ?? null}, ${b.model ?? null},
                                     ${bind}, ${tx.json(steps as never)}, ${usage ? tx.json(usage as never) : null},
                                     ${b.end === true}, ${STEPS_KEPT})`
    if (!h) return { stop: false }
    /* The runs that opened or closed, the one that said more and the one
       its turn's usage went to: the open task hears it, as its own changes. */
    const said = [...new Set([...h.changed, ...(h.run_id ? [h.run_id] : []), ...(h.counted ? [h.counted] : [])])]
    if (said.length) {
      const runs = await tx<
        {
          id: string
          project_id: string | null
          object_type: string
          object_id: string
          agent_id: string
          cli: string | null
          model: string | null
          tokens_input: string | null
          tokens_output: string | null
          tokens_cache_read: string | null
          tokens_cache_write: string | null
          cost_usd: number | null
        }[]
      >`
        select id, project_id, object_type::text as object_type, object_id, agent_id, cli, model,
               tokens_input::text, tokens_output::text, tokens_cache_read::text, tokens_cache_write::text,
               cost_usd::float8 as cost_usd
        from agent_run where id = any(${said}::uuid[]) and agent_id = ${ctx.actorId}`
      for (const r of runs) {
        await told(tx, r, { steps: !h.changed.includes(r.id) })
        /* Its spend line, with its sums so far: said again, not added again.
           Keyed on the run the usage went to, which the same call may have
           closed — a turn's tokens arrive with the session's end. */
        if (r.id === h.counted) {
          const n = (v: string | null) => (v === null ? 0 : Number(v))
          await spendLine(tx, ctx, r, {
            model: r.model,
            tokens: {
              input: n(r.tokens_input),
              output: n(r.tokens_output),
              cache_read: n(r.tokens_cache_read),
              cache_write: n(r.tokens_cache_write),
            },
            cost: r.cost_usd,
          })
        }
      }
    }
    return stopAnswer(tx, ctx, b.session, h.task_id)
  })
  return c.json(answer)
})

/**
 * Before a tool, when the last answer is old: whether a person stopped this
 * agent on the task its session said, and nothing else. A session it never
 * sent is no stop. Changes nothing, and is not the agent being at work.
 */
agentHooks.get('/hooks/stop', async (c) => {
  const ctx = c.get('ctx')
  if (!(await isHooked(ctx))) return c.json(forbidden, 403)
  const session = Session.safeParse(c.req.query('session'))
  if (!session.success) return c.json({ error: { code: 'invalid' } }, 400)
  const answer = await withActor(ctx.actorId, ctx.workspaceId, async (tx) =>
    stopAnswer(tx, ctx, session.data, await sessionTask(tx, ctx, session.data)),
  )
  return c.json(answer)
})

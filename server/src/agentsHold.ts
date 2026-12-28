import type { AuthContext } from './auth/context.js'
import { sql, type Tx } from './db.js'

/*
 * Every agent in a workspace stopped by one press,
 * migration 536. Asked here by whatever starts an agent's work or takes a
 * change from one; the press itself is `http/agentsHold.ts`.
 *
 * Not `agentsHeld` of `ceilings.ts`, which is a plan's answer to whether a
 * workspace has agents at all.
 */

/** What an agent, or anything through a token, is told when it writes meanwhile. */
export const AGENTS_STOPPED = {
  error: {
    code: 'agents_held',
    message: 'Agents are stopped in this workspace. Nothing you change is saved until the owner turns them back on. You can still read.',
  },
} as const

/*
 * What a runner and a CLI's hooks say about work already done: here, gone,
 * waiting for work, a run's steps, its end with its session and its spend,
 * a run handed back. None of it is work of the agent's, and refused, a run
 * told to stop could never say it had. The claim asks for itself
 * (`takeRun`), and so do the hooks (`/hooks/steps`).
 */
const ABOUT_A_RUN = /^\/api\/(runner\/(hello|bye|claim|runs\/[^/]+\/(steps|finish|back))|hooks\/steps)$/

/**
 * Whether a request writes as an agent or through a token — an agent's own,
 * a person's MCP connection, a script's — and so is refused while agents
 * are stopped. Asked once, by the gate every request passes; `bounded`
 * carries the answer into every transaction the request makes, where the
 * database asks again (`agents_may_write`).
 */
export const writesAsAgent = (ctx: Pick<AuthContext, 'agent' | 'viaMcp'>, method: string, path: string): boolean =>
  (ctx.agent || ctx.viaMcp) && method !== 'GET' && method !== 'HEAD' && !ABOUT_A_RUN.test(path)

/** Whether every agent in the workspace is stopped, asked before a handler
    does anything: a file it would store, a call it would make outside. */
export async function agentsStopped(workspaceId: string): Promise<boolean> {
  const [r] = await sql<{ stopped: boolean }[]>`select agents_are_stopped(${workspaceId}) as stopped`
  return r?.stopped === true
}

/** The same inside a transaction, which then holds the press off until it
    ends: for a claim, a schedule's wake and a CLI's hooks. */
export async function agentsStoppedIn(tx: Tx, workspaceId: string): Promise<boolean> {
  const [r] = await tx<{ stopped: boolean }[]>`select agents_are_stopped(${workspaceId}) as stopped`
  return r?.stopped === true
}

export type AgentsHold = { at: string; by_id: string | null; by_name: string | null }

/** Since when every agent here is stopped and by whom, or null while they are on. */
export async function agentsHoldOf(tx: Tx, workspaceId: string): Promise<AgentsHold | null> {
  const [r] = await tx<{ at: Date; by_id: string | null; by_name: string | null }[]>`
    select w.agents_held_at as at, w.agents_held_by as by_id, a.name as by_name
    from workspace w left join actor a on a.id = w.agents_held_by
    where w.id = ${workspaceId} and w.agents_held_at is not null`
  return r ? { at: r.at.toISOString(), by_id: r.by_id, by_name: r.by_name } : null
}

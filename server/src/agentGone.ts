import { v7 as uuidv7 } from 'uuid'
import { contextOf } from './auth/context.js'
import { asWorker } from './db.js'
import { mayManage } from './http/agents.js'
import { publish } from './realtime.js'
import { sentIn } from './sent/index.js'
import { languageFor } from './words.js'

/**
 * An agent whose connection the server ended, told to the person who
 * connected it. The worker's: the end
 * is written where it happens (migration 531), and this says it.
 */

/** Why, from a closed list — the check on `oauth_agent_grant.ended_why`. */
export type AgentGoneWhy = 'expired' | 'reused' | 'unlinked'

/** Whether this person, as they stand now in the workspace, may manage this live agent — `can()`. */
export async function stillManages(person: string, agent: string, workspaceId: string): Promise<boolean> {
  const ctx = await contextOf(person, workspaceId)
  return ctx !== null && !ctx.agent && (await mayManage(ctx, agent)) === 'yes'
}

/** The connections nothing refreshed for ninety days, noticed — before the clear-out clears anything. */
export async function expireAgentConnections(): Promise<number> {
  return asWorker(async (tx) => {
    const [r] = await tx<{ n: number }[]>`select oauth_agent_grants_expire() as n`
    return r?.n ?? 0
  })
}

/**
 * Every connection ended and not told: one note each, or none when nobody
 * may hear it. `oauth_agent_ended_tell` marks and writes in one
 * transaction, so a second worker or a retry says nothing more.
 */
export async function tellAgentsGone(): Promise<number> {
  const due = await asWorker(
    (tx) =>
      tx<
        { grant_id: string; workspace_id: string; agent_id: string; agent_name: string; person_id: string; why: AgentGoneWhy }[]
      >`select * from oauth_agent_ended_due(100)`,
  )
  let told = 0
  for (const d of due) {
    try {
      const may = await stillManages(d.person_id, d.agent_id, d.workspace_id)
      const what = may ? sentIn(await languageFor(d.person_id)).agentGone[d.why](d.agent_name) : null
      const wrote = await asWorker(async (tx) => {
        const [r] = await tx<{ ok: boolean }[]>`select oauth_agent_ended_tell(${d.grant_id}, ${uuidv7()}, ${what}) as ok`
        if (!r?.ok) return false
        await publish(
          `actor:${d.person_id}`,
          'notification',
          { reason: 'agent_disconnected', object_type: 'actor', object_id: d.agent_id, workspace_id: d.workspace_id },
          tx,
        )
        return true
      })
      if (wrote) told += 1
    } catch (e) {
      /* The message alone: an error carries its query, and that one names
         the connection. The row stays untold for the next pass. */
      console.error('worker: telling of a disconnected agent failed:', e instanceof Error ? e.message : 'unknown')
    }
  }
  return told
}

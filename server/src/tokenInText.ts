import { v7 as uuidv7 } from 'uuid'
import { stillManages } from './agentGone.js'
import { hashToken } from './auth/crypto.js'
import { asAuthActor } from './db.js'
import { publish } from './realtime.js'
import { sentIn } from './sent/index.js'
import { languageFor } from './words.js'

/**
 * A live Tuff token written into text, told once to whoever made it.
 *
 * The token goes on working: ending it stops an agent in the middle of its
 * work, and that is a press. Nothing is said to the writer, whose answer
 * went out before this ran. Migration 537 finds the token by its hash and
 * writes the note.
 */

/* What `api_token` holds the hash of: an agent's or a person's token, and
   the refresh half of a connection's. */
const ISSUED = /^(tok|ref)_/

/** Between a run of `tellTokensIn` and the test that waits for it. */
const telling = new Set<Promise<void>>()
/** Everything being told now, told — for the tests, since no answer waits. */
export const tokensTold = async (): Promise<void> => {
  while (telling.size > 0) await Promise.allSettled([...telling])
}

export function tellTokensIn(who: { actorId: string; workspaceId: string }, keys: readonly string[]): Promise<void> {
  const hashes = [...new Set(keys.filter((k) => ISSUED.test(k)))].slice(0, 20).map(hashToken)
  if (hashes.length === 0) return Promise.resolve()
  const one = tell(who, hashes)
  telling.add(one)
  return one.finally(() => telling.delete(one))
}

async function tell({ actorId, workspaceId }: { actorId: string; workspaceId: string }, hashes: string[]): Promise<void> {
  const due = await asAuthActor(
    actorId,
    workspaceId,
    (tx) => tx<{ token_id: string; person_id: string; agent_id: string | null; name: string }[]>`
      select * from token_in_text_due(${hashes}::text[])`,
  )
  for (const d of due) {
    /* An agent's is told to whoever may make it a new one, by `can()`. */
    if (d.agent_id && !(await stillManages(d.person_id, d.agent_id, workspaceId))) continue
    const w = sentIn(await languageFor(d.person_id)).tokenInText
    const what = d.agent_id ? w.agent(d.name) : w.own(d.name)
    await asAuthActor(actorId, workspaceId, async (tx) => {
      const [r] = await tx<{ told: string | null }[]>`select token_in_text_tell(${d.token_id}, ${uuidv7()}, ${what}) as told`
      if (!r?.told) return
      await publish(
        `actor:${r.told}`,
        'notification',
        { reason: 'token_in_text', object_type: 'actor', object_id: d.agent_id ?? r.told, workspace_id: workspaceId },
        tx,
      )
    })
  }
}

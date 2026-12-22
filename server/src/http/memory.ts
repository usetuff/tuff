import { Hono } from 'hono'
import { z } from 'zod'
import { v7 as uuidv7 } from 'uuid'
import { AGENT_MEMORY_MOST, AGENT_MEMORY_NOTE_MOST } from '@tracker/shared-schema'
import { withActor, type Tx } from '../db.js'
import { allowIn } from '../auth/context.js'
import { mergeBody, Refused, storePatched, topicOf } from '../coedit.js'
import { publish } from '../realtime.js'
import { keepVersion } from '../versions.js'
import { record } from './activity.js'
import type { AuthContext } from '../auth/context.js'
import { todayFor } from '../day.js'
import { asLanguage, atOf, LOCALES, type Language } from '../words.js'
import { forbidden, heldRunTellsNothing, isInProject, missing } from './objects.js'

type Vars = { ctx: AuthContext }

/**
 * An agent's memory.
 *
 * One written document per agent per project, recorded against it in
 * `agent_memory` (migration 420), made on its first `remember` and never by
 * reading. `remember` adds one dated line at the end; the agent may also
 * change the document with the document tools, as its own, and people on
 * the project correct it as they would any document.
 */
export const memory = new Hono<{ Variables: Vars }>()

type Node = { type?: string; text?: string; content?: Node[] }

/** The document's text, as a reader counts it: its words, and a line for each block. */
export function memoryLength(body: unknown, depth = 0): number {
  if (!body || typeof body !== 'object' || depth > 200) return 0
  const n = body as Node
  let size = typeof n.text === 'string' ? n.text.length : 0
  if (Array.isArray(n.content)) {
    for (const k of n.content) size += memoryLength(k, depth + 1)
    if (n.type && n.type !== 'doc' && n.type !== 'text') size += 1
  }
  return size
}

/** One line: control characters and line breaks to spaces, runs of spaces to one. */
export function memoryNote(s: string): string {
  return s
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** The document's name, in the language of whoever connected the agent. */
export const memoryName = (agent: string, language: Language) =>
  ([`${agent}’s memory`, `Mémoire de ${agent}`, `Memória de ${agent}`] as const)[atOf(language)].slice(0, 300)

const Said = z.object({
  project_id: z.uuid(),
  /* Long enough to be cleaned and then measured: a line that is mostly
     spaces is not refused for the spaces. */
  note: z
    .string()
    .min(1)
    .max(AGENT_MEMORY_NOTE_MOST * 4),
})

const FULL = {
  error: {
    code: 'memory_full',
    message: `Your memory is full: it holds up to ${AGENT_MEMORY_MOST.toLocaleString('en-US')} characters. Rewrite it shorter with update_doc, keeping what still matters, then remember again.`,
  },
} as const

class Full extends Error {}

/** The day the line is dated — the agent's, which is UTC unless it has a
    zone — and the language of whoever connected it, for the date and the
    document's name. */
async function dayOf(tx: Tx, agentId: string): Promise<{ date: string; language: Language; agent: string }> {
  const [r] = await tx<{ today: string; language: string; agent: string }[]>`
    select ${todayFor(tx, agentId)}::text as today,
           language_of(g.created_by) as language,
           (select a.name from actor a where a.id = g.actor_id) as agent
    from agent g where g.actor_id = ${agentId}`
  const language = asLanguage(r?.language)
  const day = new Date(`${r?.today ?? new Date().toISOString().slice(0, 10)}T12:00:00Z`)
  const date = day.toLocaleDateString(LOCALES[language], { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  return { date, language, agent: r?.agent ?? 'Agent' }
}

/**
 * `POST /api/me/memory { project_id, note }` — the agent asking, about
 * itself: a line added to its memory on the project, the document made
 * first when it has none. `agent.remember`: an agent's own token, where it
 * may make a document, never read-only.
 */
memory.post('/me/memory', async (c) => {
  const ctx = c.get('ctx')
  const body = Said.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: { code: 'invalid' } }, 400)
  const projectId = body.data.project_id
  if (!ctx.agent) return c.json({ error: { code: 'forbidden', message: 'Only an agent keeps a memory, through its own token.' } }, 403)
  if (!allowIn(ctx, 'agent.remember', projectId)) return c.json(ctx.heldByAHost ? heldRunTellsNothing : forbidden, 403)
  const note = memoryNote(body.data.note)
  if (!note) return c.json({ error: { code: 'invalid', message: 'Say what to remember.' } }, 400)
  if (note.length > AGENT_MEMORY_NOTE_MOST)
    return c.json({ error: { code: 'invalid', message: `Keep one line under ${AGENT_MEMORY_NOTE_MOST} characters.` } }, 400)

  const result = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    /* One writer of this agent's memory on this project at a time: two
       first lines at once make one document, not two. */
    await tx`select pg_advisory_xact_lock(hashtextextended(${`agent_memory:${ctx.actorId}:${projectId}`}, 0))`
    if (!(await isInProject(tx, projectId))) return 'missing' as const
    const [on] = await tx`
      select 1 from project_member where project_id = ${projectId} and actor_id = ${ctx.actorId} and deleted_at is null`
    if (!on) return 'missing' as const
    const { date, language, agent } = await dayOf(tx, ctx.actorId)
    const line = { type: 'paragraph', content: [{ type: 'text', text: `${date} — ${note}` }] }
    const [had] = await tx<{ id: string | null }[]>`select agent_memory_here(${ctx.actorId}, ${projectId}) as id`

    if (!had?.id) {
      const written = { type: 'doc', content: [line] }
      if (memoryLength(written) > AGENT_MEMORY_MOST) throw new Full()
      const id = uuidv7()
      await tx`
        insert into file (id, workspace_id, project_id, author_id, name, body, audience)
        values (${id}, ${ctx.workspaceId}, ${projectId}, ${ctx.actorId}, ${memoryName(agent, language)},
                ${tx.json(written as never)}, 'project')`
      const [kept] = await tx<{ ok: boolean }[]>`select agent_memory_keep(${projectId}, ${id}) as ok`
      if (!kept?.ok) throw new Refused('stale')
      await record(tx, ctx, 'file.create', { projectId, objectType: 'file', objectId: id, meta: { memory: true } })
      const [f] = await tx<{ number: number }[]>`select number from file where id = ${id}`
      return { id, number: f?.number ?? null, made: true, characters: memoryLength(written) }
    }

    /* Added at the end of the document as it is now — what people are
       typing in it merged with, not written over (`mergeBody`). */
    const id = had.id
    await tx`select pg_advisory_xact_lock(hashtextextended(${`doc:${id}`}, 0))`
    const [row] = await tx<{ body: Node; version: number; number: number }[]>`
      select body, version, number from file where id = ${id} and deleted_at is null`
    if (!row) return 'missing' as const
    if (memoryLength(row.body) + memoryLength({ type: 'doc', content: [line] }) > AGENT_MEMORY_MOST) throw new Full()
    const theirs = { ...row.body, type: 'doc', content: [...(row.body.content ?? []), line] }
    const merged = await mergeBody(tx, ctx, id, theirs)
    const written = merged?.body ?? theirs
    if (memoryLength(written) > AGENT_MEMORY_MOST) throw new Full()
    await storePatched(tx, id, written)
    const [saved] = await tx<{ version: number }[]>`update file set version = version + 1 where id = ${id} returning version`
    if (saved) {
      await publish(topicOf(id), 'saved', { version: saved.version }, tx)
      await keepVersion(tx, {
        fileId: id,
        workspaceId: ctx.workspaceId,
        version: saved.version,
        body: written,
        contributors: [ctx.actorId],
        before: { version: row.version, body: row.body },
      })
    }
    await record(tx, ctx, 'file.update', { projectId, objectType: 'file', objectId: id, meta: { remembered: true } })
    return { id, number: row.number, made: false, characters: memoryLength(written) }
  }).catch((e: unknown) => {
    if (e instanceof Full || e instanceof Refused) return e
    throw e
  })
  if (result instanceof Full) return c.json(FULL, 409)
  if (result instanceof Refused)
    return result.code === 'too_large'
      ? c.json({ error: { code: 'too_large', message: 'This document is too large to add more. Remove something first.' } }, 413)
      : c.json(forbidden, 403)
  if (result === 'missing') return c.json(missing, 404)
  return c.json({ ok: true as const, ...result, most: AGENT_MEMORY_MOST }, result.made ? 201 : 200)
})

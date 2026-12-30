import { Hono } from 'hono'
import { z } from 'zod'
import { v7 as uuidv7 } from 'uuid'
import { secretsIn } from '@tracker/shared-schema'
import { withActor, type Tx } from '../db.js'
import { allow, type AuthContext, allowIn } from '../auth/context.js'
import { editBody, NotEdited, Refused, storePatched, suggestOn, type Suggested, topicOf } from '../coedit.js'
import { EDITS_MOST, WORDS_MOST } from '../mcp/edits.js'
import { doer, LINES, notify } from '../notify.js'
import { publish, publishTo } from '../realtime.js'
import { keepVersion } from '../versions.js'
import { record } from './activity.js'
import { staleWords } from './files.js'
import {
  forbidden,
  held,
  heldRunTellsNothing,
  isInProject,
  mayEdit,
  missing,
  subscribe,
  suggestionColumn,
  toldToProject,
} from './objects.js'

/**
 * Edits suggested to a document, and what a person decides about each.
 * A suggestion is a comment on the words it
 * would change; accepted, it is a point edit in the name of whoever pressed.
 */
type Vars = { ctx: AuthContext }
export const suggestions = new Hono<{ Variables: Vars }>()

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Open on one document at once, and of those one author's: nobody fills it for the rest. */
const OPEN_MOST = 200
const OPEN_EACH = 50

/* Text the database can hold: no null character, no half of an emoji. */
const words = (s: string) => !s.includes('\u0000') && !/[\uD800-\uDFFF]/u.test(s)

/* A person accepts what they read, so what cannot be seen is taken out:
   control characters, everything Unicode says to draw nothing for — tag
   characters spell whole sentences out of sight — and what turns text
   round. Kept is what draws something where it stands: a joiner inside an
   emoji, an emoji's own look, and a joiner between two letters of a script
   written with them. */
const UNSEEN = /[\p{Default_Ignorable_Code_Point}\p{Cc}\u2028\u2029\ufff9-\ufffb]/gu
const JOINED = '[\\p{L}\\p{M}]'
const DRAWN = new RegExp(
  [
    '(?<=\\p{Extended_Pictographic}[\\ufe0f\\p{Emoji_Modifier}]?)\\u200d(?=\\p{Extended_Pictographic})',
    '(?<=\\p{Extended_Pictographic})\\ufe0f',
    '(?<=[0-9#*])\\ufe0f(?=\\u20e3)',
    `(?<=(?=[\\u0600-\\u08ff\\u0900-\\u0dff\\u1780-\\u17ff])${JOINED})[\\u200c\\u200d](?=(?=[\\u0600-\\u08ff\\u0900-\\u0dff\\u1780-\\u17ff])${JOINED})`,
  ].join('|'),
  'uy',
)
/* The three flags a tag sequence draws: England's, Scotland's and Wales's.
   Any other tag characters after a flag spell words nobody sees. */
const FLAG = new RegExp(
  `\\u{1f3f4}(?:${['gbeng', 'gbsct', 'gbwls'].map((t) => [...t].map((x) => String.fromCodePoint(0xe0000 + x.charCodeAt(0))).join('')).join('|')})\\u{e007f}`,
  'uy',
)
const inFlag = (s: string, at: number): boolean => {
  const from = s.lastIndexOf('\u{1f3f4}', at)
  FLAG.lastIndex = from
  return from >= 0 && at - from < 14 && FLAG.test(s) && FLAG.lastIndex > at
}
/** What can be seen of `s` from one place to another, read with what is around it. */
export const seen = (s: string, from = 0, to = s.length): string => {
  let out = ''
  let at = from
  UNSEEN.lastIndex = from
  for (let m = UNSEEN.exec(s); m && m.index < to; m = UNSEEN.exec(s)) {
    const next = UNSEEN.lastIndex
    DRAWN.lastIndex = m.index
    if (m[0] === '\n' || m[0] === '\t' || DRAWN.test(s) || inFlag(s, m.index)) continue
    out += s.slice(at, m.index)
    at = next
  }
  return out + s.slice(at, to)
}
const oneBreak = (s: string) => s.replace(/\r\n?/g, '\n')
/* A key broken by what cannot be seen passes the check every request gets
   (`secrets-in-text.md`), and would be whole once that is taken out. */
const hidesNoKey = (s: string) => {
  const text = seen(oneBreak(s))
  return text === s || secretsIn(text).length <= secretsIn(s).length
}

const Suggest = z.object({
  edits: z
    .array(
      z
        .object({
          old: z.string().min(1).max(WORDS_MOST).refine(words),
          /* Cleaned where it differs from `old`, and not in the words around that (`placesOf`). */
          new: z.string().max(WORDS_MOST).refine(words).refine(hidesNoKey).transform(oneBreak),
          all: z.boolean().optional(),
        })
        .strict(),
    )
    .min(1)
    .max(EDITS_MOST),
  base_rev: z.int().nonnegative().optional(),
  /** Said under each, in plain text. */
  why: z
    .string()
    .trim()
    .min(1)
    .max(2000)
    .refine(words)
    .refine(hidesNoKey)
    .transform((s) => seen(oneBreak(s)).trim() || undefined)
    .optional(),
})

const tooLarge = { error: { code: 'too_large', message: 'This document is too large to add more. Remove something first.' } }

class TooMany extends Error {
  constructor(readonly own: boolean) {
    super()
  }
}

/* Hebrew, Arabic and the scripts beside them, read from the right. */
const FROM_THE_RIGHT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u

const TURNS = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g

/** The change as a comment says it — to an app from before suggestions too:
    the old words struck through, the new ones after them, and why under it.
    With the line breaks Accept will write. Words read from the right are set
    apart (U+2068, U+2069), or they would reorder the ones beside them; and
    what turns text round is left out, the document's own old words too: it
    would close what sets them apart and turn round the rest. */
function bodyFor(place: { old: string; new: string }, why: string | undefined): unknown {
  const p = { old: place.old.replace(TURNS, ''), new: place.new.replace(TURNS, '') }
  const apart = FROM_THE_RIGHT.test(p.old + p.new)
  const lines = (said: string, lead = '', marks?: { type: string }[]) =>
    said.split('\n').flatMap((line, i) => {
      const text = (i === 0 ? lead : '') + (apart && line ? `\u2068${line}\u2069` : line)
      return [...(i > 0 ? [{ type: 'hardBreak' }] : []), ...(text ? [{ type: 'text', text, ...(marks ? { marks } : {}) }] : [])]
    })
  return {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [...lines(p.old, '', [{ type: 'strike' }]), ...(p.new ? lines(p.new, ' ') : [])] },
      ...(why ? [{ type: 'paragraph', content: lines(why) }] : []),
    ],
  }
}

suggestions.post('/files/:id/suggestions', async (c) => {
  const ctx = c.get('ctx')
  const id = c.req.param('id')
  if (!UUID.test(id)) return c.json(missing, 404)
  const body = Suggest.safeParse(await c.req.json().catch(() => ({})))
  if (!body.success) return c.json({ error: { code: 'invalid' } }, 400)
  const { edits, base_rev, why } = body.data

  const result = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    const [file] = await tx<{ project_id: string; written: boolean }[]>`
      select project_id, (body is not null and storage_key is null and url is null) as written
      from file where id = ${id} and deleted_at is null`
    if (!file) return 'missing' as const
    /* A comment, and asked as one: it changes nothing in the document. */
    if (!allow(ctx, 'content.create', { inProject: true }) || !(await isInProject(tx, file.project_id))) return 'forbidden' as const
    if (!file.written) return 'not_document' as const
    const made: { id: string; old: string; new: string }[] = []
    let fresh = 0
    await suggestOn(tx, ctx, id, edits, base_rev, seen, async (places, rev) => {
      const same = await standing(tx, ctx, id, places)
      const names = places.map((p, i) => {
        const had = same[i]
        made.push({ id: had ?? uuidv7(), old: p.old, new: p.new })
        return had ? null : made[i]!.id
      })
      fresh = names.filter(Boolean).length
      if (!fresh) return names
      const [open] = await tx<{ n: number; own: number }[]>`
        select count(*)::int as n, (count(*) filter (where author_id = ${ctx.actorId}))::int as own from comment
        where object_type = 'file' and object_id = ${id} and suggestion_state = 'open' and deleted_at is null`
      if ((open?.own ?? 0) + fresh > OPEN_EACH) throw new TooMany(true)
      if ((open?.n ?? 0) + fresh > OPEN_MOST) throw new TooMany(false)
      for (const [i, name] of names.entries()) {
        if (!name) continue
        const p = places[i]!
        await tx`
          insert into comment
            (id, workspace_id, project_id, object_type, object_id, author_id, body, origin, quote,
             suggested, suggested_rev, suggestion_state)
          values (${name}, ${ctx.workspaceId}, ${file.project_id}, 'file', ${id}, ${ctx.actorId},
                  ${tx.json(bodyFor(p, why) as never)}, ${ctx.viaMcp ? 'mcp' : 'web'}::origin_kind, ${p.old},
                  ${p.new}, ${rev}, 'open')`
      }
      return names
    })
    if (fresh) {
      await subscribe(tx, ctx, 'file', id)
      /* One word about them all, as a person who left several would be one visit. */
      const who = await doer(tx, ctx.actorId)
      await notify(tx, ctx, { objectType: 'file', objectId: id, what: (l) => LINES(l).commented(who(l)), kind: 'commented' })
      if (await toldToProject(tx, 'file', id))
        await record(tx, ctx, 'file.comment', { projectId: file.project_id, objectType: 'file', objectId: id })
    }
    return { suggestions: made }
  }).catch((e: unknown) => {
    if (e instanceof Refused || e instanceof NotEdited || e instanceof TooMany) return e
    throw e
  })

  if (result === 'missing') return c.json(missing, 404)
  if (result === 'forbidden') return c.json(forbidden, 403)
  if (result === 'not_document')
    return c.json({ error: { code: 'not_document', message: 'Only a written document’s words can be edited.' } }, 409)
  if (result instanceof TooMany)
    return c.json(
      result.own
        ? {
            error: {
              code: 'too_many',
              message: 'You have too many open suggestions on this document. Wait until some are decided, or withdraw some.',
            },
          }
        : { error: { code: 'too_many', message: 'This document has too many open suggestions. Accept, decline or withdraw some first.' } },
      409,
    )
  if (result instanceof NotEdited)
    return result.stale
      ? c.json(
          {
            error: { code: 'stale', message: `${result.message} The document changed since it was read: read it again.` },
            rev: result.now.rev,
            body: result.now.body,
          },
          409,
        )
      : c.json({ error: { code: 'not_edited', message: result.message } }, 400)
  if (result instanceof Refused) {
    if (result.code !== 'stale') return c.json(tooLarge, 413)
    const staleSaid = staleWords(result.now, base_rev)
    return c.json(
      { error: { code: 'stale', message: staleSaid }, ...(result.now ? { rev: result.now.rev, body: result.now.body } : {}) },
      409,
    )
  }
  return c.json(result, 201)
})

/** For each place, the asker's own open suggestion of the same change on the same words, if there is one. */
async function standing(tx: Tx, ctx: AuthContext, fileId: string, places: Suggested[]): Promise<(string | null)[]> {
  const near = [...new Set(places.flatMap((p) => p.ids))].filter((x) => UUID.test(x))
  if (!near.length) return places.map(() => null)
  const rows = await tx<{ id: string; quote: string; suggested: string }[]>`
    select id, quote, suggested from comment
    where id = any(${near}::uuid[]) and object_type = 'file' and object_id = ${fileId}
      and author_id = ${ctx.actorId} and suggestion_state = 'open' and deleted_at is null`
  return places.map((p) => rows.find((r) => p.ids.includes(r.id) && r.quote === p.old && r.suggested === p.new)?.id ?? null)
}

const suggestionOf = async (tx: Tx, id: string) =>
  (await tx<{ suggestion: { state: string } | null }[]>`select ${suggestionColumn(tx)} from comment c where c.id = ${id}`)[0]?.suggestion ??
  null

const DECIDED = { accept: 'accepted', decline: 'declined', withdraw: 'withdrawn' } as const

suggestions.put('/comments/:id/suggestion', async (c) => {
  const ctx = c.get('ctx')
  const id = c.req.param('id')
  if (!UUID.test(id)) return c.json(missing, 404)
  const body = z.object({ decision: z.enum(['accept', 'decline', 'withdraw']) }).safeParse(await c.req.json().catch(() => ({})))
  if (!body.success) return c.json({ error: { code: 'invalid' } }, 400)
  const { decision } = body.data
  const row = await held(ctx, id)
  if (!row) return c.json(missing, 404)
  const mine = row.author_id === ctx.actorId
  if (decision === 'withdraw') {
    if (!mine || !allowIn(ctx, 'content.edit.own', row.project_id ?? undefined, { inProject: true, isAuthor: true }))
      return c.json(forbidden, 403)
  } else if (!allowIn(ctx, 'suggestion.decide', row.project_id ?? undefined, { inProject: true })) return c.json(forbidden, 403)
  if (row.object_type !== 'file')
    return c.json({ error: { code: 'not_a_suggestion', message: 'This comment isn’t a suggested edit.' } }, 409)
  const fileId = row.object_id

  const result = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    /* The document's lock, then its row, as every edit takes them: two
       people pressing at once are one after the other, and the second reads
       what the first decided. */
    await tx`select pg_advisory_xact_lock(hashtextextended(${`doc:${fileId}`}, 0))`
    const [file] = await tx<
      {
        author_id: string
        project_id: string
        body: unknown
        version: number
        memory: boolean
        for_agents: boolean
        editors: string
        editor_ids: string[]
      }[]
    >`
      select author_id, project_id, body, version,
             exists(select 1 from agent_memory m where m.workspace_id = file.workspace_id and m.file_id = file.id) as memory,
             for_agents, editors, coalesce((select array_agg(e.actor_id) from file_editor e
                                where e.workspace_id = file.workspace_id and e.file_id = file.id), '{}') as editor_ids
        from file where id = ${fileId} and deleted_at is null
        for update`
    if (!file) return 'missing' as const
    if (
      decision !== 'withdraw' &&
      !mayEdit(ctx, file.author_id, file.project_id, {
        agentMemory: file.memory,
        editors: file.editors,
        editorIds: file.editor_ids,
        forAgents: file.for_agents,
      })
    )
      return ctx.heldByAHost && (file.memory || file.for_agents) ? ('held' as const) : ('forbidden' as const)
    const [s] = await tx<{ author_id: string; quote: string; suggested: string | null; suggested_rev: number; suggestion_state: string }[]>`
      select author_id, quote, suggested, suggested_rev, suggestion_state from comment where id = ${id} and deleted_at is null`
    if (!s) return 'missing' as const
    if (s.suggested === null) return 'not_a_suggestion' as const
    if (s.suggestion_state !== 'open') return { said: 'decided' as const, suggestion: await suggestionOf(tx, id) }

    let state: 'accepted' | 'declined' | 'withdrawn' | 'stale' = DECIDED[decision]
    let saved: { version: number; rev: number | null } | null = null
    if (decision === 'accept') {
      /* The point edit an agent would have made, in this person's name, on
         the words the mark is on and no others. */
      const edited = await editBody(tx, ctx, fileId, [{ old: s.quote, new: s.suggested, thread: id }], { baseRev: s.suggested_rev }).catch(
        (e: unknown) => {
          /* Nothing was written: the words are not the ones it was made on. */
          if ((e instanceof NotEdited && e.moved) || (e instanceof Refused && e.code === 'stale')) return null
          throw e
        },
      )
      if (!edited) state = 'stale'
      else {
        const rev = await storePatched(tx, fileId, edited.body)
        const [v] = await tx<{ version: number }[]>`update file set version = version + 1 where id = ${fileId} returning version`
        saved = { version: v!.version, rev }
        await publish(topicOf(fileId), 'saved', { version: saved.version }, tx)
        await keepVersion(tx, {
          fileId,
          workspaceId: ctx.workspaceId,
          version: saved.version,
          body: edited.body,
          contributors: [ctx.actorId],
          before: { version: file.version, body: file.body },
        })
      }
    }
    /* Asked above, of this document: the database takes a decision on it only then. */
    if (decision !== 'withdraw') await tx`select set_config('app.may_edit_file', ${fileId}, true)`
    const [d] = await tx<{ said: string }[]>`select decide_suggestion(${id}, ${state}) as said`
    /* Under the document's lock nothing else could have decided it; whatever
       did, an edit made for it is not kept. */
    if (d?.said !== 'done') throw new NotDecided()

    /* Whoever suggested it hears, where they come for what was said to them. */
    if (s.author_id !== ctx.actorId) {
      const who = await doer(tx, ctx.actorId)
      await notify(tx, ctx, {
        objectType: 'file',
        objectId: fileId,
        watchers: false,
        also: { ids: [s.author_id], reason: 'mentioned' },
        kind: 'answered',
        what: (l) =>
          state === 'accepted'
            ? LINES(l).suggestionAccepted(who(l))
            : state === 'declined'
              ? LINES(l).suggestionDeclined(who(l))
              : LINES(l).suggestionStale(),
      })
    }
    if (state === 'accepted')
      await record(tx, ctx, 'file.update', { projectId: file.project_id, objectType: 'file', objectId: fileId, meta: { replaced: 1 } })
    else if (await toldToProject(tx, 'file', fileId)) {
      if (state !== 'stale')
        await record(tx, ctx, 'file.comment.resolve', { projectId: file.project_id, objectType: 'file', objectId: fileId })
      /* Nothing happened to the document: the open pages alone hear of it. */ else
        await publishTo(tx, [`project:${file.project_id}`], 'file.comment.edit', {
          object_type: 'file',
          object_id: fileId,
          actor_id: ctx.actorId,
          tab: ctx.tab ?? null,
        })
    }
    return { said: state, suggestion: await suggestionOf(tx, id), ...(saved ?? {}) }
  }).catch((e: unknown) => {
    if (e instanceof Refused || e instanceof NotEdited || e instanceof NotDecided) return e
    throw e
  })

  if (result === 'missing' || result instanceof NotDecided) return c.json(missing, 404)
  if (result === 'held') return c.json(heldRunTellsNothing, 403)
  if (result === 'forbidden') return c.json(forbidden, 403)
  if (result === 'not_a_suggestion')
    return c.json({ error: { code: 'not_a_suggestion', message: 'This comment isn’t a suggested edit.' } }, 409)
  /* The only refusals left are of size. */
  if (result instanceof Refused || result instanceof NotEdited) return c.json(tooLarge, 413)
  const { said, ...now } = result
  if (said === 'decided')
    return c.json({ error: { code: 'suggestion_decided', message: 'This suggestion was already decided.' }, ...now }, 409)
  if (said === 'stale')
    return c.json(
      { error: { code: 'suggestion_stale', message: 'These words changed after the edit was suggested, so nothing was changed.' }, ...now },
      409,
    )
  return c.json({ ok: true, ...now })
})

class NotDecided extends Error {}

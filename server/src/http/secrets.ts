import type { MiddlewareHandler } from 'hono'
import { z } from 'zod'
import { bodyWords, secretsIn, type SecretKind } from '@tracker/shared-schema'
import type { AuthContext } from '../auth/context.js'
import { withActor } from '../db.js'
import { tellTokensIn } from '../tokenInText.js'

/**
 * Keys in what is written.
 *
 * One door for every write, before its handler: an agent, or anything that
 * comes through a token, is asked `secret_ok` for a text with a key in it. A
 * person in a session was asked by their screen, and is not here. Asked at
 * the door rather than in each handler because a handler that forgets is a
 * key in a room, and there are some forty of them.
 *
 * And after the answer, for everybody: a token of Tuff's own in what was
 * sent is told to whoever made it (`tokenInText.ts`).
 */

/* Not words: a runner's and a hook's reports, which are masked where they
   are kept (`runner.ts`) because a refusal would lose them; what is asked
   for a credential by design — the account's, a connection's, a webhook's,
   a repository's; and files and imports, which are read as files. */
const NOT_WORDS =
  /^\/api\/(runner|hooks|webhooks|instance|oauth|2fa|sessions|tokens|push|appsumo|invite|github|slack|me\/(password|email|inbox-code|ways-in|delete|export|avatar))(\/|$)|\/(uploads|icon|icons|images|avatar|display|forge|github|slack|import)(\/|$)/
const WRITES = new Set(['POST', 'PATCH', 'PUT'])

/** A key in a request: what it is, the field it is in and how far into it. Never leaves the server with `key`. */
type Place = { kind: SecretKind; key: string; field: string; offset: number }

/* The names of fields are the caller's too, and an answer repeats them:
   only what looks like one, and never one that is itself a key. */
const named = (k: string) => (/^[a-z][a-z0-9_]{0,31}$/i.test(k) && secretsIn(k).length === 0 ? k : '…')

/**
 * Every key in a request's JSON. A body is read as it reads on the page
 * (`bodyWords`), and its offset is into those words. Not in `old`, which
 * names what an edit takes out — a key can only be taken out by naming it —
 * nor in `base_body`, which is what the writer read.
 */
export function keysIn(sent: unknown): Place[] {
  const found: Place[] = []
  const say = (text: string, field: string, at?: number) => {
    for (const s of secretsIn(text)) found.push({ kind: s.kind, key: text.slice(s.at, s.at + s.length), field, offset: at ?? s.at })
  }
  const walk = (v: unknown, field: string, deep: number) => {
    if (typeof v === 'string') return say(v, field)
    if (typeof v !== 'object' || v === null || deep > 12) return
    if (Array.isArray(v)) return v.forEach((x, i) => walk(x, `${field}[${i}]`, deep + 1))
    /* A request itself is not a body, whatever it has beside its fields. */
    if (field !== '' && Array.isArray((v as { content?: unknown }).content)) {
      const { text, beside } = bodyWords(v)
      say(text, field)
      for (const b of beside) say(b.text, field, b.at)
      return
    }
    for (const [k, x] of Object.entries(v)) {
      if (k === 'old' || k === 'base_body') continue
      walk(x, field ? `${field}.${named(k)}` : named(k), deep + 1)
    }
  }
  walk(sent, '', 0)
  return found
}

/** What a change is written over, by the word in its address. */
const REWRITTEN =
  /^\/api\/(tasks|posts|files|comments|messages|events|projects|scheduled-messages|lists|labels|cycles|conversations|task-templates|time)\/([0-9a-f-]{36})$/i

/**
 * The keys an object holds already, read as the caller: a body that had one
 * before and is only being rewritten round it is not refused for it. What
 * the caller may not read holds nothing here, so a change to it is judged as
 * new words are — the handler answers what it always did.
 */
async function heldAlready(ctx: AuthContext, path: string): Promise<Set<string>> {
  const m = REWRITTEN.exec(path)
  if (!m || !z.uuid().safeParse(m[2]).success) return new Set()
  const id = m[2]!
  const [row] = await withActor(ctx.actorId, ctx.workspaceId, (tx) => {
    switch (m[1]!.toLowerCase()) {
      case 'tasks':
        return tx`select title, body from task where id = ${id} and deleted_at is null`
      case 'posts':
        return tx`select title, body from post where id = ${id} and deleted_at is null`
      case 'files':
        return tx`select name, body, url from file where id = ${id} and deleted_at is null`
      case 'comments':
        return tx`select body from comment where id = ${id} and deleted_at is null`
      case 'messages':
        return tx`select body from message where id = ${id} and deleted_at is null`
      case 'events':
        return tx`select title, body, link from event where id = ${id} and deleted_at is null`
      case 'projects':
        return tx`select name, description from project where id = ${id} and deleted_at is null`
      case 'lists':
        return tx`select name from task_list where id = ${id} and deleted_at is null`
      case 'labels':
        return tx`select name from label where id = ${id} and deleted_at is null`
      case 'cycles':
        return tx`select name from cycle where id = ${id} and deleted_at is null`
      case 'conversations':
        return tx`select name from conversation where id = ${id} and deleted_at is null`
      case 'task-templates':
        return tx`select title from task where id = ${id} and template_at is not null and deleted_at is null`
      case 'time':
        return tx`select note from time_entry where id = ${id} and deleted_at is null`
      default:
        return tx`select body from scheduled_message where id = ${id} and actor_id = ${ctx.actorId}`
    }
  })
  return new Set(row ? keysIn({ ...row }).map((k) => k.key) : [])
}

/* What each is called in the refusal: names people and agents both know,
   the same in every language. */
const NAMES: Record<SecretKind, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  github: 'GitHub',
  aws: 'AWS',
  slack: 'Slack',
  stripe: 'Stripe',
  google: 'Google',
  tuff: 'Tuff',
  private_key: 'PEM',
}

const looksLikeSecret = (p: Place) => ({
  error: {
    code: 'looks_like_secret',
    message: `This looks like a key (${NAMES[p.kind]}, in ${p.field} at character ${p.offset}). Take it out, or send it with secret_ok: true if it is only an example, or a person asked you to write it here.`,
    kind: p.kind,
    field: p.field,
    offset: p.offset,
  },
})

type Json = Record<string, unknown>
/** A request's JSON, or null for anything else — which its handler refuses in its own words. */
const jsonOf = (text: string): Json | null => {
  try {
    const sent: unknown = JSON.parse(text)
    return typeof sent === 'object' && sent !== null && !Array.isArray(sent) ? (sent as Json) : null
  } catch {
    return null
  }
}

export const keysInText: MiddlewareHandler<{ Variables: { ctx: AuthContext } }> = async (c, next) => {
  const ctx = c.get('ctx')
  if (!ctx || !WRITES.has(c.req.method) || NOT_WORDS.test(c.req.path)) return next()
  if (ctx.viaMcp || ctx.agent) {
    const sent = jsonOf(await c.req.text().catch(() => ''))
    if (sent && 'secret_ok' in sent) {
      /* Said to this door alone: taken out before the handler reads it, so
         a strict shape does not refuse the request for the word. */
      const { secret_ok: ok, ...rest } = sent
      c.req.bodyCache.text = Promise.resolve(JSON.stringify(rest)) as unknown as string
      if (ok !== true && ok !== false && ok !== null) return c.json({ error: { code: 'invalid' } }, 400)
    }
    if (sent && sent.secret_ok !== true) {
      const { secret_ok: _, ...rest } = sent
      const found = keysIn(rest)
      if (found.length > 0) {
        const had = c.req.method === 'PATCH' ? await heldAlready(ctx, c.req.path) : new Set<string>()
        const news = found.find((p) => !had.has(p.key))
        if (news) return c.json(looksLikeSecret(news), 422)
      }
    }
  }
  await next()
  /* A handler that read no JSON left nothing here, and nothing is read
     again for it. */
  const read = c.req.bodyCache.text
  if (!c.res.ok || !read) return
  /* Not waited for: how long an answer takes says nothing about whether a
     string in it was a live token. */
  void Promise.resolve(read)
    .then((text) => {
      if (typeof text !== 'string' || !/(tok|ref)_/.test(text)) return
      const sent = jsonOf(text)
      if (sent)
        return tellTokensIn(
          ctx,
          keysIn(sent).map((p) => p.key),
        )
    })
    .catch((e: unknown) => console.error('a token in text: not told:', e instanceof Error ? e.message : 'unknown'))
}

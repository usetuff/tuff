/**
 * Discord, told a project's news through a channel's own webhook.
 *
 * The address of a webhook is the whole of its secret, so it is never
 * logged, answered or put in an error. Only `discord.com` is asked, and
 * the address asked is put together here from the two parts that are the
 * webhook's, never the one somebody pasted.
 */
import { excerpt, type Owed } from './slack.js'
import { publicUrl } from './publicUrl.js'

export type Webhook = { id: string; token: string }

/*
 * As Discord gives it, and nothing that only looks like it: the host is
 * Discord's own four, there is no port, no name and password, and after the
 * token there is nothing — `/github` and `/slack` there are other doors.
 */
const HOSTS = new Set(['discord.com', 'discordapp.com', 'ptb.discord.com', 'canary.discord.com'])
const PATH = /^\/api(?:\/v\d{1,2})?\/webhooks\/(\d{5,25})\/([A-Za-z0-9_-]{20,120})\/?$/

/** The webhook an address names, or null. */
export function webhookOf(raw: string): Webhook | null {
  let u: URL
  try {
    u = new URL(raw.trim())
  } catch {
    return null
  }
  if (u.protocol !== 'https:' || u.port || u.username || u.password || !HOSTS.has(u.hostname)) return null
  const m = PATH.exec(u.pathname)
  return m ? { id: m[1]!, token: m[2]! } : null
}

const doorOf = (w: Webhook) => `https://discord.com/api/v10/webhooks/${w.id}/${w.token}`

export type Said = { ok: true } | { ok: false; error: string; retryAfter?: number; dead?: true; refused?: true }

/*
 * Discord's own numbers for a webhook that will not post again, however
 * long it is asked: 10015, there is no such webhook; 50027, its token is
 * no good; 220001, its channel is a forum, where every message needs a
 * thread's name. Asked once and not again, since Discord blocks whoever
 * keeps asking. The number and not the status: a 403 with no number is
 * something in front of Discord, and says nothing about the webhook.
 */
const GONE = new Set([10015, 50027, 220001])
const codeOf = async (r: Response): Promise<number> => {
  const d = (await r.json().catch(() => null)) as { code?: unknown } | null
  return typeof d?.code === 'number' ? d.code : 0
}

/** Discord's answer, in a word: what is over for good, what waits, and what to try again. */
async function wordOf(r: Response): Promise<Said> {
  if (r.status === 429) {
    const body = (await r.json().catch(() => null)) as { retry_after?: unknown } | null
    const after = Number(body?.retry_after ?? r.headers.get('retry-after'))
    return { ok: false, error: 'ratelimited', retryAfter: Number.isFinite(after) && after > 0 ? Math.min(Math.ceil(after), 3600) : 30 }
  }
  if (r.ok) {
    await r.body?.cancel().catch(() => {})
    return { ok: true }
  }
  const code = await codeOf(r)
  if (GONE.has(code)) return { ok: false, error: `discord_${code}`, dead: true }
  /* A message it will not have: the same one again is the same answer. */
  if (r.status === 400) return { ok: false, error: 'http_400', refused: true }
  return { ok: false, error: `http_${r.status}` }
}

export type Found = { channelId: string; name: string }

/** What a webhook is, asked of Discord: which channel, and what it is called. Null when there is none; throws when Discord did not answer. */
export async function lookUp(w: Webhook): Promise<Found | null> {
  const r = await fetch(doorOf(w), {
    headers: { 'user-agent': 'Tuff' },
    redirect: 'manual',
    signal: AbortSignal.timeout(10_000),
  })
  if (!r.ok) {
    if (GONE.has(await codeOf(r))) return null
    throw new Error(`discord ${r.status}`)
  }
  const d = (await r.json()) as { id?: unknown; type?: unknown; channel_id?: unknown; name?: unknown }
  /* 1 is an incoming webhook; the others belong to an app or follow a channel. */
  if (d.id !== w.id || d.type !== 1 || typeof d.channel_id !== 'string' || !/^\d{5,25}$/.test(d.channel_id)) return null
  return { channelId: d.channel_id, name: (typeof d.name === 'string' ? d.name.trim() : '').slice(0, 80) }
}

/* --------------------------------------------------------------- the text */

/* An address in somebody's words stays whole: a backslash in it breaks it,
   and Discord draws it as the address it is. It ends at a bracket, which
   could otherwise close the words of our own link and open theirs, and at
   whatever else its markup could be made of. */
const ADDRESS = /https?:\/\/[^\s<>[\]*\\`|"]+/gi

/**
 * Somebody's words, made safe for Discord's Markdown. Everything its
 * markup is made of gets a backslash, so nothing of theirs is bold, is a
 * link drawn as ours, or is a mention.
 */
export function escape(text: string): string {
  const out: string[] = []
  let from = 0
  const plain = (s: string) => s.replace(/[\\*_~`|>#[\]()<@]/g, '\\$&')
  for (const m of text.matchAll(ADDRESS)) {
    out.push(plain(text.slice(from, m.index)), m[0])
    from = m.index + m[0].length
  }
  out.push(plain(text.slice(from)))
  /* At the head of a line a dash is a list, and with a hash small print. */
  return out.join('').replace(/^[-+]/, '\\$&')
}

const flat = (text: string) => text.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim()

/** The most a message may hold; past it Discord refuses the whole of it. */
const LIMIT = 2000

/**
 * The message for one thing owed. The link is on the handle and the title
 * stands beside it: Discord does not draw a link whose words hold an
 * address, and a title may.
 */
export function messageOf(o: Owed): string {
  const where = `${publicUrl()}/${encodeURIComponent(o.workspace_slug)}/${encodeURIComponent(o.project_slug)}`
  const who = `**${escape(excerpt(flat(o.actor_name), 100))}**`
  const title = escape(excerpt(flat(o.title), 300))
  const task = `[${escape(o.project_key)}-${o.number}](<${where}/tasks/${o.number}>) ${title}`
  const line = (() => {
    switch (o.kind) {
      case 'created':
        return `${who} created ${task}${o.list_name ? ` in ${escape(excerpt(flat(o.list_name), 100))}` : ''}`
      case 'finished':
        return `${who} ${o.list_icon === 'stopped' ? 'canceled' : 'finished'} ${task}`
      case 'commented':
        return `${who} commented on ${task}`
      case 'announced':
        return `${who} announced ${title} · [Open](<${where}/posts/${o.number}>)`
    }
  })()
  const said = o.said && (o.kind === 'commented' || o.kind === 'announced') ? excerpt(o.said) : ''
  const whole = said ? `${line}\n> ${escape(said)}` : line
  /* Every character escaped is still inside the limit; the words go before the line does. */
  return whole.length <= LIMIT ? whole : line.slice(0, LIMIT)
}

/** Posted, with nobody mentioned whatever it says, and no previews. */
export async function post(w: Webhook, text: string): Promise<Said> {
  const r = await fetch(`${doorOf(w)}?wait=true`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': 'Tuff' },
    body: JSON.stringify({ content: text, allowed_mentions: { parse: [] }, flags: 4 }),
    redirect: 'manual',
    signal: AbortSignal.timeout(10_000),
  })
  return wordOf(r)
}

/**
 * A person's own notifications, sent somewhere besides their devices: an
 * ntfy topic, or a Discord channel by its webhook.
 *
 * Nothing here decides what is sent. The worker's push pass does
 * (`push.ts`), and what it would push it also owes to each service of the
 * person's; this takes what is owed, asks again who may still read it, says
 * it in the words a push says, and hands it to the service's adapter. One
 * more service is one more adapter.
 *
 * An address is a secret — whoever knows a topic's name reads it — so it is
 * never logged, answered or put in an error.
 */
import { open, seal } from './auth/seal.js'
import { asWorker } from './db.js'
import { escape, lookUp, post as postToDiscord, webhookOf } from './discord.js'
import { edition } from './edition.js'
import { env } from './env.js'
import { askHost, hostAddress, type HostAnswer, HostUnreachable, type Resolve } from './outbound.js'
import { publicUrl } from './publicUrl.js'
import { cutBytes } from './pushSize.js'
import { about, type Due } from './push.js'

export const SERVICES = ['ntfy', 'discord'] as const
export type Service = (typeof SERVICES)[number]

/** What is said: a push's title and line, and the address that opens the thing — null on a server that does not know its own. */
export type Note = { title: string; body: string; url: string | null }

/**
 * What a service answered. `dead`: this address is no good, however long it
 * is asked. `refused`: this note is one it will not have, and the next may
 * be. `retryAfter`: it said to wait, in seconds, which is no failure.
 */
export type Went = { ok: true } | { ok: false; error: string; dead?: true; refused?: true; retryAfter?: number }

/** An address as somebody typed it, read: what is kept and what Settings calls it — or why it cannot be. */
export type Refusal = 'shape' | 'private' | 'http' | 'port' | 'unknown' | 'silent'
export type Taken = { address: string; label: string } | { no: Refusal }

export type Adapter = {
  /** Read and checked as it is saved. Nothing is sent. */
  take(typed: string): Promise<Taken>
  /** Whether it can be given an access token. */
  token: boolean
  send(address: string, token: string | null, note: Note): Promise<Went>
}

/* ------------------------------------------------------------------ ntfy */

/** How an ntfy server is reached; a test puts its own in place. */
export const ntfyReach: { allowPrivate: () => boolean; resolve: Resolve | undefined; anyPort: () => boolean } = {
  allowPrivate: () => edition.instance && env.notifyAllowPrivate,
  resolve: undefined,
  /* On the service, https's own port and its usual second: with every port
     open, a test that says whether it arrived is a port scanner asking from
     Tuff's address (`forges/reach.ts`). */
  anyPort: () => edition.instance,
}

/**
 * A topic's address, `https://ntfy.sh/my-topic` or without the scheme, as
 * the server and the topic: one name after the host, by ntfy's own rule
 * for names, and nothing after it.
 */
export function topicOf(typed: string): { base: string; host: string; topic: string } | null {
  let raw = typed.trim()
  if (!raw || raw.length > 400 || /\s/.test(raw)) return null
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `https://${raw}`
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return null
  }
  if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.username || u.password || u.search || u.hash || !u.hostname) return null
  const m = /^\/([-_A-Za-z0-9]{1,64})\/?$/.exec(u.pathname)
  /* `ntfy.sh.` is `ntfy.sh`: one server, one name for it. */
  const name = u.hostname.replace(/\.+$/, '')
  const host = u.port ? `${name}:${u.port}` : name
  return m && name && host.length <= 255 ? { base: `${u.protocol}//${host}`, host, topic: m[1]! } : null
}

/**
 * How long a server asked to be left alone, in seconds: `Retry-After` as
 * seconds or as a date; a minute where it did not say, and never over an
 * hour, which is as long as a note waits.
 */
export function waitOf(header: string | undefined, now = Date.now()): number {
  const s = /^\s*\d+\s*$/.test(header ?? '') ? Number(header) : (Date.parse(header ?? '') - now) / 1000
  return Number.isFinite(s) ? Math.min(3600, Math.max(1, Math.ceil(s))) : 60
}

const PORTS = new Set(['', '443', '8443'])

const ntfy: Adapter = {
  token: true,
  async take(typed) {
    const t = topicOf(typed)
    if (!t) return { no: 'shape' }
    if (!ntfyReach.anyPort() && !PORTS.has(new URL(t.base).port)) return { no: 'port' }
    const at = await hostAddress(t.base, { allowPrivate: ntfyReach.allowPrivate(), resolve: ntfyReach.resolve })
    return at === 'ok' ? { address: `${t.base}/${t.topic}`, label: t.host } : { no: at }
  },
  /* As JSON at the server's root, where a title in any alphabet is a title:
     in a header it is not. `docs.ntfy.sh/publish`, "Publish as JSON". */
  async send(address, token, note) {
    const t = topicOf(address)
    if (!t) return { ok: false, error: 'unsealable', dead: true }
    const message = note.body || note.title
    let r: HostAnswer
    try {
      r = await askHost(
        `${t.base}/`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'user-agent': 'Tuff',
            ...(token ? { authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            topic: t.topic,
            title: note.title,
            message,
            tags: ['tuff'],
            ...(note.url ? { click: note.url } : {}),
          }),
        },
        { allowPrivate: ntfyReach.allowPrivate(), resolve: ntfyReach.resolve, timeoutMs: 10_000, maxBytes: 64 * 1024 },
      )
    } catch (e) {
      return { ok: false, error: e instanceof HostUnreachable && (e.why === 'private' || e.why === 'refused') ? 'private' : 'unreachable' }
    }
    let said: { code?: unknown; event?: unknown; topic?: unknown } | null = null
    try {
      const v: unknown = JSON.parse(r.body)
      if (v && typeof v === 'object') said = v
    } catch {
      /* Not ntfy's: something in front of it, or another kind of server. */
    }
    if (r.status >= 200 && r.status < 300) {
      /* Any website answers 200 to a POST; only ntfy says which topic it went to. */
      return said?.event === 'message' && said.topic === t.topic ? { ok: true } : { ok: false, error: 'not_ntfy' }
    }
    /* ntfy's own number, and not the status: a 403 with none is a proxy's,
       and says nothing about the topic. */
    const code = typeof said?.code === 'number' ? String(said.code) : ''
    if (code.startsWith('401') || code.startsWith('403')) return { ok: false, error: 'refused', dead: true }
    if (code.startsWith('400')) return { ok: false, error: 'message', refused: true }
    if (r.status === 429) return { ok: false, error: 'rate_limited', retryAfter: waitOf(r.retryAfter) }
    return { ok: false, error: r.status >= 300 && r.status < 500 ? 'not_ntfy' : 'unreachable' }
  },
}

/* --------------------------------------------------------------- Discord */

const discord: Adapter = {
  token: false,
  async take(typed) {
    const hook = webhookOf(typed)
    if (!hook) return { no: 'shape' }
    const found = await lookUp(hook).catch(() => 'silent' as const)
    if (found === 'silent') return { no: 'silent' }
    if (!found) return { no: 'unknown' }
    return { address: `https://discord.com/api/webhooks/${hook.id}/${hook.token}`, label: found.name }
  },
  async send(address, _token, note) {
    const hook = webhookOf(address)
    if (!hook) return { ok: false, error: 'unsealable', dead: true }
    const text = [`**${escape(note.title)}**`, ...(note.body ? [escape(note.body)] : []), ...(note.url ? [`<${note.url}>`] : [])].join('\n')
    const a = await postToDiscord(hook, text).catch(() => null)
    if (!a) return { ok: false, error: 'unreachable' }
    if (a.ok) return a
    if (a.dead) return { ok: false, error: 'gone', dead: true }
    if (a.refused) return { ok: false, error: 'message', refused: true }
    if (a.retryAfter) return { ok: false, error: 'rate_limited', retryAfter: a.retryAfter }
    return { ok: false, error: 'unreachable' }
  },
}

export const adapters: Record<Service, Adapter> = { ntfy, discord }

/** How long any service has, whatever its adapter does; each gives up at ten seconds by itself. */
export const patience = { ms: 20_000 }

/** One note handed to its service, answered in `patience` or not at all. */
export async function deliver(service: Service, address: string, token: string | null, note: Note): Promise<Went> {
  let clock: NodeJS.Timeout | undefined
  const late = new Promise<Went>((done) => {
    clock = setTimeout(() => done({ ok: false, error: 'unreachable' }), patience.ms)
  })
  try {
    return await Promise.race([adapters[service].send(address, token, note), late])
  } finally {
    clearTimeout(clock)
  }
}

/* --------------------------------------------------------------- the note */

/** Sealed as it is kept. */
export const sealAddress = (plain: string): string => seal('notify', plain)
export const openAddress = (sealed: string | null): string | null => open('notify', sealed)

/** Short enough for either service with every character escaped: ntfy cuts a message off at 4 096 bytes, Discord refuses one past 2 000 characters. */
export const noteOf = (title: string, body: string, url: string | null): Note => ({
  title: short(flat(title)),
  body: short(flat(body)),
  url,
})
/** 400 bytes, the mark that says it was cut among them. */
const short = (s: string) => (Buffer.byteLength(s) <= 400 ? s : `${cutBytes(s, 397).trimEnd()}…`)
const flat = (s: string) => s.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim()

/** Where a workspace's links open: its own domain when it has one, as its letters do. */
export async function linkBase(workspaceId: string): Promise<string> {
  const own = edition.hosts ? await asWorker((tx) => edition.hosts!.originOf(tx, workspaceId)).catch(() => null) : null
  return own ?? publicUrl()
}

/* --------------------------------------------------------------- the queue */

type Owed = Due & {
  service_id: string
  service: Service
  address_enc: string | null
  token_enc: string | null
  tries: number
  live: boolean
  gone: boolean
}

/** A minute, two, four, eight, then every ten; past an hour the claim lets a note go. */
const backoff = (tries: number) => `${Math.min(10, 2 ** Math.min(tries, 4))} minutes`

/** How many are sent at once. */
const SLOTS = 20
/** What is being sent now, each until there is nothing left for it to take. */
const running = new Set<Promise<void>>()
let went = 0

/**
 * As many notes taken as there are slots free, and sent without waiting for
 * them: a server that keeps a request open holds one slot and its own
 * person. A slot that is done takes the next note owed to anybody. Answers
 * how many have gone since it was last asked.
 */
export async function servicesTurn(more: () => boolean = () => true): Promise<number> {
  const free = SLOTS - running.size
  const rows = free > 0 ? await claim(free) : []
  for (const r of rows) {
    const slot: Promise<void> = work(r, more).finally(() => running.delete(slot))
    running.add(slot)
  }
  const n = went
  went = 0
  return n
}

/** Everything being sent now, finished: before the worker closes its database. */
export async function servicesSettled(): Promise<void> {
  while (running.size > 0) await Promise.all(running)
}

const claim = (n: number) => asWorker((tx) => tx<Owed[]>`select * from notify_service_claim(${n})`)

async function work(first: Owed, more: () => boolean): Promise<void> {
  let r: Owed | undefined = first
  while (r) {
    try {
      if (await send(r)) went++
      r = more() ? (await claim(1))[0] : undefined
    } catch (e) {
      /* A fault of ours, by its name alone; the claim lets go of it in five minutes. */
      console.error('worker: a notification to a service failed', r?.service, e instanceof Error ? e.name : 'unknown')
      return
    }
  }
}

async function send(r: Owed): Promise<boolean> {
  const done = (
    said: 'sent' | 'dropped' | 'refused' | 'hold' | 'later' | 'stopped',
    error: string | null = null,
    wait: string | null = null,
  ) => asWorker((tx) => tx`select notify_service_done(${r.service_id}, ${r.id}, ${said}, ${error}, ${wait}::interval)`)
  /* Read, taken back, or its person gone since it was owed. */
  if (!r.live || r.gone) {
    await done('dropped')
    return false
  }
  const address = openAddress(r.address_enc)
  const token = openAddress(r.token_enc)
  if (!address || (r.token_enc && !token)) {
    await done('stopped', 'unsealable')
    return false
  }
  /* What a push says, asked now as its reader: null when they can no longer open it. */
  const told = await about(r)
  if (!told) {
    await done('dropped')
    return false
  }
  const base = await linkBase(r.workspace_id)
  const said = await deliver(r.service, address, token, noteOf(told.title, told.body ?? '', base ? base + told.url : null))
  if (said.ok) {
    await done('sent')
    return true
  }
  if (said.dead) await done('stopped', said.error)
  else if (said.refused) await done('refused', said.error)
  else if (said.retryAfter) await done('hold', null, `${said.retryAfter} seconds`)
  else await done('later', said.error, backoff(r.tries))
  return false
}

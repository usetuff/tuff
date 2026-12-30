import { Hono, type Context } from 'hono'
import { v7 as uuidv7 } from 'uuid'
import { z } from 'zod'
import { allow, type AuthContext } from '../auth/context.js'
import { withActor, withActorEverywhere, type Tx } from '../db.js'
import {
  adapters,
  deliver,
  linkBase,
  noteOf,
  openAddress,
  sealAddress,
  SERVICES,
  type Refusal,
  type Service,
  type Went,
} from '../notifyServices.js'
import { edition } from '../edition.js'
import { publish } from '../realtime.js'
import { sentIn } from '../sent/index.js'
import { heard, languageFor, type Tongue } from '../words.js'
import { metaOf, spendOn } from './limits.js'
import { missing } from './objects.js'

/**
 * Where a person's own notifications go besides their devices.
 * Under `/push`, because it is one more
 * place a push goes, and refused where a push is on a workspace's own
 * domain (`ACCOUNT_ONLY`).
 */
type Vars = { ctx: AuthContext }
export const notifyServices = new Hono<{ Variables: Vars }>()

const NOT_HERE = {
  error: { code: 'forbidden', message: 'You can only change where your notifications go from Tuff itself, signed in.' },
} as const
const TOO_MANY = { error: { code: 'rate_limited', message: 'Too many attempts. Try again in a few minutes.' } } as const

/* A person, in a session of their own. `can()` decides; the ways in are
   named again so that one added later fails closed (`calendarFeed.ts`). */
function mayHere(ctx: AuthContext): boolean {
  if (ctx.viaMcp || ctx.viaGithub || ctx.viaImport || ctx.viaHook || ctx.tokenId || ctx.board || ctx.feedbackPage) return false
  return allow(ctx, 'notify.service')
}

const serviceOf = (c: Context): Service | null => SERVICES.find((s) => s === c.req.param('service')) ?? null

const listed = (tx: Tx, ctx: AuthContext) => tx`
  select service, label, with_token, created_at, last_sent_at, failed_at, error, stopped_at, stopped
  from notify_service where workspace_id = ${ctx.workspaceId} and actor_id = ${ctx.actorId}
  order by service`

/** How many services the person's notifications go to, in every workspace: signing the other devices out stops them all. */
export async function notifyServicesOf(actorId: string): Promise<number> {
  const [r] = await withActorEverywhere(
    actorId,
    (tx) => tx<{ n: number }[]>`select count(*)::int as n from notify_service where actor_id = ${actorId} and stopped_at is null`,
  )
  return r?.n ?? 0
}

/** For the audit log: which service, and never where. */
const logged = (tx: Tx, ctx: AuthContext, c: Context, kind: 'notify_service_on' | 'notify_service_off', service: Service) => {
  const m = metaOf(c)
  return tx`
    insert into security_event (id, workspace_id, actor_id, kind, ip, user_agent, meta)
    values (${uuidv7()}, ${ctx.workspaceId}, ${ctx.actorId}, ${kind}, ${m.ip}, ${m.userAgent}, ${tx.json({ service })})`
}

/**
 * Told to the person, as a calendar link made is (`calendarNotice.ts`): an
 * address somebody else set in their session would hear everything from now
 * on. In the bell, on their devices and in the service they had already;
 * not in the new one, which was set in the same moment, and never saying
 * where it goes.
 */
async function told(tx: Tx, ctx: AuthContext, service: Service, language: Tongue): Promise<void> {
  const reason = 'notify_service_on'
  const what = sentIn(language).notifyService.on(service === 'ntfy' ? 'ntfy' : 'Discord')
  await tx`
    insert into notification (id, workspace_id, actor_id, reason, object_type, object_id, what, kind, deliver_after)
    values (${uuidv7()}, ${ctx.workspaceId}, ${ctx.actorId}, ${reason}::notify_reason, 'actor'::object_kind, ${ctx.actorId},
            ${what}, ${service}, now())`
  await publish(
    `actor:${ctx.actorId}`,
    'notification',
    { reason, object_type: 'actor', object_id: ctx.actorId, workspace_id: ctx.workspaceId },
    tx,
  )
}

notifyServices.get('/push/services', async (c) => {
  const ctx = c.get('ctx')
  if (!mayHere(ctx)) return c.json(NOT_HERE, 403)
  return c.json({ services: await withActor(ctx.actorId, ctx.workspaceId, (tx) => listed(tx, ctx)) })
})

const Asked = z.object({
  address: z.string().min(1).max(500),
  /* What a header may carry and nothing that could end one. */
  token: z
    .string()
    .trim()
    .regex(/^[\x21-\x7e]{1,200}$/)
    .nullish(),
})

/** Why an address was not taken, in words that never repeat it. */
function refusal(service: Service, why: Refusal): string {
  if (service === 'discord') {
    if (why === 'unknown') return 'Discord doesn’t know that webhook. Copy its address again.'
    if (why === 'silent') return 'Discord didn’t answer. Try again in a moment.'
    return 'That isn’t a Discord webhook’s address.'
  }
  if (why === 'unknown') return 'Tuff can’t find that server. Check the address.'
  if (why === 'http') return 'That address has to start with https://.'
  if (why === 'port') return 'Tuff can send only to ports 443 and 8443.'
  /* Whoever runs their own server is told the way to allow it. */
  if (why === 'private' && edition.instance)
    return 'That server is on a private network. Tuff sends there only if NOTIFY_ALLOW_PRIVATE=1 is set on your server.'
  if (why === 'private') return 'Tuff can’t send to that address. It has to be public and start with https://.'
  return 'That isn’t an ntfy topic’s address. It looks like ntfy.sh/your-topic.'
}

/** Set, or replaced. The press is the consent, and it sends nothing itself. */
notifyServices.put('/push/services/:service', async (c) => {
  const ctx = c.get('ctx')
  if (!mayHere(ctx)) return c.json(NOT_HERE, 403)
  const service = serviceOf(c)
  if (!service) return c.json(missing, 404)
  const body = Asked.safeParse(await c.req.json().catch(() => ({})))
  if (!body.success) {
    if (body.error.issues.some((i) => i.path[0] === 'token'))
      return c.json({ error: { code: 'invalid', message: 'That isn’t an access token.' } }, 400)
    const message = refusal(service, 'shape')
    return c.json({ error: { code: 'invalid', message } }, 400)
  }
  /* Each asks a name server, or Discord, on somebody's word. */
  if (!(await spendOn(`notify-service:${ctx.actorId}`, 10, 900))) return c.json(TOO_MANY, 429)
  const adapter = adapters[service]
  const taken = await adapter.take(body.data.address)
  if ('no' in taken) {
    const silent = taken.no === 'silent'
    const message = refusal(service, taken.no)
    return c.json({ error: { code: silent ? 'unavailable' : 'invalid', message } }, silent ? 502 : 400)
  }
  const token = adapter.token && body.data.token ? sealAddress(body.data.token) : null
  const language = await languageFor(ctx.actorId)
  const services = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    await tx`select notify_service_set(${service}, ${sealAddress(taken.address)}, ${token}, ${taken.label}, ${ctx.sessionId ?? null}::uuid)`
    await logged(tx, ctx, c, 'notify_service_on', service)
    await told(tx, ctx, service, language)
    return listed(tx, ctx)
  })
  return c.json({ services })
})

notifyServices.delete('/push/services/:service', async (c) => {
  const ctx = c.get('ctx')
  if (!mayHere(ctx)) return c.json(NOT_HERE, 403)
  const service = serviceOf(c)
  if (!service) return c.json(missing, 404)
  const services = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    const gone = await tx<{ stopped_at: Date | null }[]>`
      delete from notify_service
      where workspace_id = ${ctx.workspaceId} and actor_id = ${ctx.actorId} and service = ${service}
      returning stopped_at`
    /* One that had stopped by itself was off already. */
    if (gone.some((g) => !g.stopped_at)) await logged(tx, ctx, c, 'notify_service_off', service)
    return listed(tx, ctx)
  })
  return c.json({ services })
})

/**
 * One notification, now, while its person watches — not from the queue and
 * not in the bell, as `POST /push/test` is not.
 */
notifyServices.post('/push/services/:service/test', async (c) => {
  const ctx = c.get('ctx')
  if (!mayHere(ctx)) return c.json(NOT_HERE, 403)
  const service = serviceOf(c)
  if (!service) return c.json(missing, 404)
  const [row] = await withActor(
    ctx.actorId,
    ctx.workspaceId,
    (tx) => tx<{ id: string; address_enc: string; token_enc: string | null }[]>`select * from notify_service_sealed(${service})`,
  )
  if (!row) return c.json(missing, 404)
  if (!(await spendOn(`notify-service-test:${ctx.actorId}`, 10, 900))) return c.json(TOO_MANY, 429)
  const address = openAddress(row.address_enc)
  const token = openAddress(row.token_enc)
  const { arrives } = sentIn(await languageFor(ctx.actorId, heard(c))).testPush
  const base = await linkBase(ctx.workspaceId)
  const went: Went =
    !address || (row.token_enc && !token)
      ? { ok: false, error: 'unsealable', dead: true }
      : await deliver(service, address, token, noteOf('Tuff', arrives, base || null))
  const services = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    if (went.ok) await tx`select notify_service_tried(${row.id}, null, null)`
    else if (went.dead) await tx`select notify_service_tried(${row.id}, ${went.error}, null)`
    else if (went.retryAfter) await tx`select notify_service_tried(${row.id}, null, ${`${went.retryAfter} seconds`}::interval)`
    return listed(tx, ctx)
  })
  return c.json({ ok: went.ok, error: went.ok ? null : went.error, services })
})

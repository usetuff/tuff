import { Hono } from 'hono'
import { z } from 'zod'
import { withActor, withoutActor } from '../db.js'
import { allow, type AuthContext } from '../auth/context.js'
import { CHANGED_MEANWHILE, moreToStop } from '../ceilings.js'
import { asksOf, byInbox, codeFromInbox, emailOf, itIsThem } from '../auth/address.js'
import { letter, send } from '../mail.js'
import { edition } from '../edition.js'
import { oneLine } from '../text.js'
import { origin } from './access.js'
import { record } from './activity.js'
import { reask } from './limits.js'
import { heard, languageFor, type Tongue } from '../words.js'
import { sentIn } from '../sent/index.js'

type Vars = { ctx: AuthContext }

/**
 * Handing the workspace to somebody in it.
 *
 * A workspace has one owner, and this is the one way that changes. It asks
 * what changing the account's address asks — the password, the code when
 * there is a second factor — because it gives away the plan, the people and
 * every project, and a session left open on somebody's desk should not be
 * enough. An account with neither is sent six digits to its inbox
 * (`POST /me/inbox-code`) and asked for those: it was asked nothing, on the
 * grounds that it had signed in through its provider a moment ago, which
 * nothing checked and a month-old session was not. Both people are told
 * by mail.
 */
export const ownership = new Hono<{ Variables: Vars }>()

const Hand = z.object({
  to: z.uuid(),
  password: z.string().max(1024).optional(),
  code: z.string().max(64).optional(),
})

ownership.post('/workspace/transfer', async (c) => {
  const ctx = c.get('ctx')
  if (ctx.viaMcp || !allow(ctx, 'workspace.transfer')) {
    return c.json({ error: { code: 'forbidden', message: 'Only the owner can hand the workspace over.' } }, 403)
  }
  const body = Hand.safeParse(await c.req.json().catch(() => ({})))
  if (!body.success) return c.json({ error: { code: 'invalid', message: 'Choose who to hand it to.' } }, 400)
  if (body.data.to === ctx.actorId) {
    return c.json({ error: { code: 'invalid', message: 'You’re the owner already.' } }, 400)
  }
  /* Not to an address nobody has proved, as a server is not handed to one
     (`/api/instance/owners`): an owner's role held by an unproved account
     counts for nothing, and its owner may not be whoever holds its session. */
  /* Nor to one proved only by a link handed over: proved enough to work,
     not to be handed a workspace — a review, M2. `transfer_workspace`
     refuses both whatever called it. */
  /* Nor to whoever has no account at all, a person an import brought or an
     agent: nobody signs in as them, so nobody would own it. */
  /* Asked only of somebody here: of any other id the answer would tell
     whether it is an account in somebody else's workspace. */
  const [here] = await withActor(
    ctx.actorId,
    ctx.workspaceId,
    (tx) => tx`
      select 1 from membership
      where workspace_id = ${ctx.workspaceId} and actor_id = ${body.data.to} and joined_at is not null and deleted_at is null`,
  )
  if (!here) return c.json({ error: { code: 'not_found', message: 'They aren’t in this workspace any more.' } }, 404)
  const [them] = await withoutActor(
    (tx) => tx<{ account: boolean; unproved: boolean }[]>`
      select auth_email_confirmed(${body.data.to}) is not null as account,
             auth_email_confirmed(${body.data.to}) is false
             or coalesce(auth_email_by_hand(${body.data.to}), false) as unproved`,
  )
  if (!them?.account) {
    return c.json({ error: { code: 'no_account', message: 'They don’t have an account, so they can’t be the owner.' } }, 409)
  }
  if (them.unproved) {
    return c.json({ error: { code: 'unconfirmed', message: 'They haven’t confirmed their email yet.' } }, 409)
  }

  const asks = await asksOf(ctx.actorId)
  const { email } = await emailOf(ctx.actorId)
  const tries = await reask(ctx.actorId)
  if (!tries.ok) {
    return c.json({ error: { code: 'rate_limited', message: 'Too many attempts. Try again in a few minutes.' } }, 429)
  }
  const yes = byInbox(asks) ? await codeFromInbox(ctx.actorId, body.data.code) : await itIsThem(ctx.actorId, email, asks, body.data)
  if (!yes) {
    /* 403, not 401: a 401 tells the page its session is over. */
    const which = asks.code && !body.data.code ? 'totp_required' : 'wrong_password'
    return c.json({ error: { code: which, message: 'That didn’t match. Try again.' } }, 403)
  }
  await tries.right()

  const done = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    const [r] = await tx<{ ok: boolean }[]>`select transfer_workspace(${ctx.workspaceId}, ${body.data.to}) as ok`
    if (!r?.ok) return null
    await record(tx, ctx, 'workspace.transfer', { meta: { to: body.data.to } })
    const [names] = await tx<{ workspace: string; to_name: string }[]>`
      select w.name as workspace, a.name as to_name
      from workspace w, actor a where w.id = ${ctx.workspaceId} and a.id = ${body.data.to}`
    return names ?? { workspace: null, to_name: null }
  }).catch((e: unknown) => {
    /* They left while this was asked — `transfer_workspace` found nobody
       to promote and took the step-down back. */
    if (String((e as Error).message).includes('nobody to hand it to')) return null
    throw e
  })
  if (!done) {
    return c.json({ error: { code: 'not_found', message: 'They aren’t in this workspace any more.' } }, 404)
  }

  const { email: theirs } = await emailOf(body.data.to)
  /* Each in their own language: the one handing over is at the screen
     that asked, the one handed to is not. */
  const words = (language: Tongue) => ({
    ...sentIn(language).handOver,
    /* With its plan, where the edition has plans. */
    ...(edition.planMail ? { took: edition.planMail(language).took } : {}),
  })
  const [askerReads, ownerReads] = await Promise.all([languageFor(ctx.actorId, heard(c)), languageFor(body.data.to)])
  const [toAsker, toOwner] = [words(askerReads), words(ownerReads)]
  const where = (w: typeof toAsker) => (done.workspace ? oneLine(done.workspace) : w.yours)
  await Promise.all([
    send({
      to: email,
      subject: toAsker.gaveSubject,
      ...letter(
        [toAsker.gave(done.to_name ? oneLine(done.to_name) : toAsker.them, where(toAsker)), toAsker.gaveThen],
        { label: toAsker.open, url: origin(c) },
        askerReads,
      ),
    }),
    theirs
      ? send({
          to: theirs,
          subject: toOwner.tookSubject,
          ...letter([toOwner.took(where(toOwner))], { label: toOwner.open, url: origin(c) }, ownerReads),
        })
      : Promise.resolve(false),
  ])
  return c.json({ ok: true })
})

/**
 * Deleting the workspace.
 *
 * The owner's, never through a token. A dry run says what goes and how the
 * proof will be asked; the real one wants the workspace's name typed and
 * the same proof handing over asks, in the one request. Whatever the
 * edition holds against it is settled first (`edition.cancelSubscriptions`),
 * and if that cannot be done nothing is deleted. Then everybody who was in
 * it is told.
 */
const Delete = z.object({
  dry: z.boolean().optional(),
  name: z.string().max(200).optional(),
  password: z.string().max(1024).optional(),
  code: z.string().max(64).optional(),
})

type Deletion = {
  ok: boolean
  why?: string
  name?: string
  projects?: number
  people?: number | string[]
  agents?: number
  subscriptions?: string[]
}

ownership.post('/workspace/delete', async (c) => {
  const ctx = c.get('ctx')
  /* Only a person at the screen: no MCP token, nothing GitHub or an import writes as. */
  if (ctx.viaMcp || ctx.viaGithub || ctx.viaImport || !allow(ctx, 'workspace.delete')) {
    return c.json({ error: { code: 'forbidden', message: 'Only the owner can delete the workspace.' } }, 403)
  }
  const body = Delete.safeParse(await c.req.json().catch(() => ({})))
  if (!body.success) return c.json({ error: { code: 'invalid' } }, 400)
  /* Deleting, with what was stopped first: in the same transaction the
     list is read again, and a plan not among them refuses the deletion. */
  const ask = async (dry: boolean, stopped: readonly string[] = []) =>
    withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
      if (!dry) {
        const [again] = await tx<{ d: Deletion }[]>`select delete_workspace(true) as d`
        if (
          moreToStop(
            (again?.d.subscriptions ?? []).map((id) => ({ id })),
            stopped,
          )
        )
          return { ok: false, why: 'changed' } as Deletion
      }
      const [r] = await tx<{ d: Deletion }[]>`select delete_workspace(${dry}) as d`
      return r?.d ?? null
    })
  /* The server's last owner who can sign in, left with nowhere to sign in
     to — your own server only. */
  const lastOwner = () =>
    c.json(
      {
        error: {
          code: 'last_instance_owner',
          message:
            'Deleting this workspace would leave this server with no owner who can sign in. Add another owner in Server settings first.',
        },
      },
      409,
    )

  const asks = await asksOf(ctx.actorId)
  if (body.data.dry) {
    const d = await ask(true)
    if (d?.why === 'last_instance_owner') return lastOwner()
    if (!d?.ok) return c.json({ error: { code: 'not_found' } }, 404)
    return c.json({
      name: d.name,
      projects: d.projects ?? 0,
      people: d.people ?? 0,
      agents: d.agents ?? 0,
      paid: (d.subscriptions ?? []).length > 0,
      asks: byInbox(asks) ? 'email' : !asks.password ? 'code' : asks.code ? 'password_and_code' : 'password',
    })
  }

  /* The name first, as it is written: a typo should not spend the code
     the inbox was sent. What somebody reading the window agrees to is this
     workspace, not whichever one the session is in. */
  const facts = await ask(true)
  if (facts?.why === 'last_instance_owner') return lastOwner()
  if (!facts?.ok || !facts.name) return c.json({ error: { code: 'not_found' } }, 404)
  if ((body.data.name ?? '').trim() !== facts.name.trim()) {
    return c.json({ error: { code: 'name', message: 'Type the workspace’s name as it’s written.' } }, 400)
  }

  const tries = await reask(ctx.actorId)
  if (!tries.ok) {
    return c.json({ error: { code: 'rate_limited', message: 'Too many attempts. Try again in a few minutes.' } }, 429)
  }
  const { email } = await emailOf(ctx.actorId)
  const yes = byInbox(asks) ? await codeFromInbox(ctx.actorId, body.data.code) : await itIsThem(ctx.actorId, email, asks, body.data)
  if (!yes) {
    /* 403, not 401: a 401 tells the page its session is over. */
    const which = asks.code && !body.data.code ? 'totp_required' : 'wrong_password'
    return c.json({ error: { code: which, message: 'That didn’t match. Try again.' } }, 403)
  }
  await tries.right()

  /* Not charged after it is gone: stopped first, or nothing happens. */
  if ((facts.subscriptions ?? []).length) {
    const stuck = await edition.cancelSubscriptions(facts.subscriptions ?? [], ctx.actorId)
    if (stuck) return c.json(stuck, 502)
  }

  /* Who deleted it, read while they are still in it to be read. */
  const [byName] = await withActor(
    ctx.actorId,
    ctx.workspaceId,
    (tx) => tx<{ name: string }[]>`select name from actor where id = ${ctx.actorId}`,
  ).catch(() => [])
  const who = byName?.name ? oneLine(byName.name) : null
  const done = await ask(false, facts.subscriptions ?? []).catch((e: unknown) => {
    console.error('workspace delete failed after its plan was revoked', ctx.workspaceId, e)
    return null
  })
  if (done?.why === 'last_instance_owner') return lastOwner()
  if (done?.why === 'changed') return c.json(CHANGED_MEANWHILE, 409)
  if (!done?.ok) {
    /* Its plan already stopped: said, so it is tried again rather than
       left paid for nothing and still there. */
    return c.json(
      { error: { code: 'invalid', message: 'The workspace wasn’t deleted. Try again.' } },
      (facts.subscriptions ?? []).length ? 500 : 404,
    )
  }
  const where = oneLine(done.name ?? facts.name)
  const people = Array.isArray(done.people) ? done.people : []

  const support = edition.vendor?.support ?? null
  const words = (language: Tongue) =>
    (() => {
      const said = sentIn(language).workspaceDeleted
      return {
        ...said,
        /* A plan only where there are plans — `edition.planMail`. */
        mine: edition.planMail ? edition.planMail(language).deletedMine : said.mine,
        back: support ? said.backSupport(support) : said.backOwner,
      }
    })()
  const ownerReads = await languageFor(ctx.actorId, heard(c))
  const tell = async (id: string) => {
    const { email: theirs } = await emailOf(id).catch(() => ({ email: null }))
    if (!theirs) return false
    const mineToo = id === ctx.actorId
    const reads = mineToo ? ownerReads : await languageFor(id)
    const w = words(reads)
    return send({
      to: theirs,
      subject: mineToo ? w.mineSubject : w.subject,
      ...letter(mineToo ? [w.mine(where), w.back] : [w.gone(where, who), w.yoursStay], { label: w.open, url: origin(c) }, reads),
    }).catch(() => false)
  }
  /* After the answer, ten at a time: a workspace of a thousand is not a
     thousand sends inside one request that has already done its work. */
  void (async () => {
    for (let i = 0; i < people.length; i += 10) await Promise.all(people.slice(i, i + 10).map(tell))
  })().catch((e: unknown) => console.error('workspace delete: telling its people failed', e))
  return c.json({ ok: true })
})

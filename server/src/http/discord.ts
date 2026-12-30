import { Hono } from 'hono'
import { v7 as uuidv7 } from 'uuid'
import { z } from 'zod'
import { allow, allowIn, type AuthContext } from '../auth/context.js'
import { withActor } from '../db.js'
import { lookUp, webhookOf } from '../discord.js'
import { sealSecret } from '../github.js'
import { record } from './activity.js'
import { spendOn } from './limits.js'
import { forbidden, missing } from './objects.js'

/**
 * A project's Discord channel. Slack's news and
 * Slack's queue; what differs is the way in, which is the channel's own
 * webhook and not a connection of the workspace's.
 */

type Vars = { ctx: AuthContext }
export const discordApi = new Hono<{ Vars: Vars; Variables: Vars }>()

const byHand = (ctx: AuthContext) => !ctx.viaMcp && !ctx.viaGithub && !ctx.viaImport
/* The owner's, as connecting Slack and the webhooks are: with Slack the
   owner has said this company's work may go there before a project names a
   channel, and here there is no such step to have said it in. */
const owns = (ctx: AuthContext) => byHand(ctx) && allow(ctx, 'audit.read')

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type LinkRow = { name: string; linked_by_name: string; stopped_at: string | null; stopped: string | null }

discordApi.get('/projects/:id/discord', async (c) => {
  const ctx = c.get('ctx')
  const projectId = c.req.param('id')
  if (!UUID.test(projectId)) return c.json(missing, 404)
  const [link] = await withActor(
    ctx.actorId,
    ctx.workspaceId,
    (tx) =>
      tx<LinkRow[]>`
      select l.channel_name as name, a.name as linked_by_name, l.stopped_at, l.stopped
      from slack_link l join actor a on a.id = l.linked_by
      where l.project_id = ${projectId} and l.service = 'discord' and l.deleted_at is null`,
  )
  return c.json({ link: link ?? null, can_link: owns(ctx) && allowIn(ctx, 'project.tools', projectId) })
})

/** The address is asked of Discord before it is kept: what it says the webhook is, is the fact. */
discordApi.put('/projects/:id/discord', async (c) => {
  const ctx = c.get('ctx')
  const projectId = c.req.param('id')
  if (!UUID.test(projectId)) return c.json(missing, 404)
  if (!owns(ctx) || !allowIn(ctx, 'project.tools', projectId)) return c.json(forbidden, 403)
  const body = z.object({ url: z.string().min(1).max(500) }).safeParse(await c.req.json().catch(() => ({})))
  const hook = body.success ? webhookOf(body.data.url) : null
  if (!hook) return c.json({ error: { code: 'invalid', message: 'That isn’t a Discord webhook’s address.' } }, 400)
  /* Ten in fifteen minutes a person: each is a question to Discord from this
     server's address, and Discord blocks an address that is wrong too often. */
  if (!(await spendOn(`discord-link:${ctx.actorId}`, 10, 900)))
    return c.json({ error: { code: 'rate_limited', message: 'Too many attempts. Try again in a few minutes.' } }, 429)
  const found = await lookUp(hook).catch(() => 'silent' as const)
  if (found === 'silent') return c.json({ error: { code: 'unavailable', message: 'Discord didn’t answer. Try again in a moment.' } }, 502)
  if (!found) return c.json({ error: { code: 'invalid', message: 'Discord doesn’t know that webhook. Copy its address again.' } }, 400)
  const kept = sealSecret(`https://discord.com/api/webhooks/${hook.id}/${hook.token}`)
  const done = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    const [p] = await tx`select 1 from project where id = ${projectId} and deleted_at is null`
    if (!p) return false
    /* Pressed twice: the second waits, and takes the first's place. */
    await tx`select pg_advisory_xact_lock(hashtextextended(${`discord:${projectId}`}, 0))`
    await tx`update slack_link set deleted_at = now() where project_id = ${projectId} and service = 'discord' and deleted_at is null`
    await tx`
      insert into slack_link (id, workspace_id, project_id, service, webhook_enc, channel_id, channel_name, private, linked_by)
      values (${uuidv7()}, ${ctx.workspaceId}, ${projectId}, 'discord', ${kept}, ${found.channelId}, ${found.name}, false, ${ctx.actorId})`
    await record(tx, ctx, 'project.discord', { projectId, objectType: 'project', objectId: projectId })
    return true
  })
  if (!done) return c.json(missing, 404)
  return c.json({ name: found.name })
})

/** Stopped by whoever may change the project's tools: sending less is not the owner's alone. */
discordApi.delete('/projects/:id/discord', async (c) => {
  const ctx = c.get('ctx')
  const projectId = c.req.param('id')
  if (!UUID.test(projectId)) return c.json(missing, 404)
  if (!byHand(ctx) || !allowIn(ctx, 'project.tools', projectId)) return c.json(forbidden, 403)
  await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    const gone = await tx`
      update slack_link set deleted_at = now()
      where project_id = ${projectId} and service = 'discord' and deleted_at is null returning 1`
    if (gone.length) await record(tx, ctx, 'project.discord.stop', { projectId, objectType: 'project', objectId: projectId })
  })
  return c.body(null, 204)
})

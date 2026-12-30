import { test, after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import { createServer as createSocketServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import { app } from '../src/http/routes.js'
import { env } from '../src/env.js'
import { edition } from '../src/edition.js'
import { pushConfigured, pushDue } from '../src/push.js'
import {
  adapters,
  noteOf,
  patience,
  ntfyReach,
  openAddress,
  servicesSettled,
  servicesTurn,
  topicOf,
  waitOf,
} from '../src/notifyServices.js'
import { startSession } from '../src/auth/flows.js'
import { issueAccessToken } from '../src/auth/tokens.js'
import { asWorker, withActor as inWorkspace } from '../src/db.js'
import { addPerson, asTableOwner, closeDb, makeOwner, makeProject, resetSent, uuidv7 } from './helpers.js'

/*
 * A person's own notifications, sent to an ntfy topic or a Discord channel.
 *
 * The services here are a server on this machine and a `fetch` that knows
 * one Discord: nothing outside is ever asked. With no push key in this
 * process, the worker's pass takes the notes of people with a service and
 * nobody else's, so the other files' pushes stay theirs; and no other file
 * sets a service, so the queue here is this file's.
 */

env.vapidPublicKey = ''
env.vapidPrivateKey = ''
env.apnsKey = ''
delete process.env.FCM_SERVICE_ACCOUNT

/* ---------------------------------------------------- the two services, here */

type Got = { path: string; auth: string | undefined; body: Record<string, any> }
let server: Server
let base = ''
let got: Got[] = []
/** What the ntfy here answers; null, as ntfy does. */
let answer:
  | ((req: IncomingMessage, body: Record<string, any>) => { status: number; body: string; location?: string; retryAfter?: string })
  | null = null
/** Topics whose server keeps the request open: let go by calling what is here. */
let slow: Record<string, (() => void) | null> = {}

/** Discord, as much of it as a webhook is. */
let hooks: Record<string, string> = {}
let posted: { path: string; body: Record<string, any> }[] = []
let discordSays: (() => Response) | null = null
const realFetch = globalThis.fetch

before(async () => {
  assert.equal(pushConfigured(), false, 'this file must not drain anybody else’s pushes')
  server = createServer((req, res) => {
    let raw = ''
    req.on('data', (d) => (raw += d))
    req.on('end', () => {
      let body: Record<string, any> = {}
      try {
        body = JSON.parse(raw)
      } catch {}
      got.push({ path: req.url ?? '', auth: req.headers.authorization, body })
      const a = answer?.(req, body) ?? { status: 200, body: JSON.stringify({ id: 'x', event: 'message', topic: body.topic }) }
      const end = () => {
        res.writeHead(a.status, {
          'content-type': 'application/json',
          ...(a.location ? { location: a.location } : {}),
          ...(a.retryAfter ? { 'retry-after': a.retryAfter } : {}),
        })
        res.end(a.body)
      }
      if (body.topic in slow) slow[body.topic] = end
      else end()
    })
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  base = `http://ntfy.test:${(server.address() as AddressInfo).port}`
  ntfyReach.anyPort = () => true
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    assert.equal(url.hostname, 'discord.com', 'nothing outside is asked')
    if ((init?.method ?? 'GET') === 'GET') {
      const name = hooks[url.pathname.replace('/api/v10/', '/api/')]
      return name
        ? Response.json({ id: url.pathname.split('/').at(-2), type: 1, name, channel_id: '99999' })
        : Response.json({ code: 10015, message: 'Unknown Webhook' }, { status: 404 })
    }
    posted.push({ path: url.pathname, body: JSON.parse(String(init!.body)) })
    return discordSays?.() ?? new Response(null, { status: 204 })
  }) as typeof fetch
})

beforeEach(async () => {
  /* What an earlier test left waiting, at this file's own server, is not this one's. */
  await asTableOwner()`
    delete from notify_service_out o using notify_service v
    where v.id = o.service_id and (v.label = ${new URL(base).host} or v.label in ('My notes', 'Theirs', 'Notes'))`
  got = []
  slow = {}
  posted = []
  answer = null
  discordSays = null
  hooks = {}
  ntfyReach.allowPrivate = () => true
  ntfyReach.resolve = (_h, done) => done(null, [{ address: '127.0.0.1', family: 4 }])
})

after(async () => {
  globalThis.fetch = realFetch
  await new Promise((r) => server.close(r))
  await closeDb()
})

/* ------------------------------------------------------------------- the scene */

type J = Record<string, any>
async function call(method: string, path: string, token: string | null, body?: unknown, headers: Record<string, string> = {}) {
  const r = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const text = await r.text()
  let json: J = {}
  try {
    json = JSON.parse(text)
  } catch {}
  return { status: r.status, body: json, text }
}

async function scene() {
  const owner = await makeOwner()
  const project = await makeProject(owner.ctx, owner.workspaceId, 'Launch')
  const list = (await call('POST', `/api/projects/${project}/lists`, owner.token, { name: 'Todo' })).body.id as string
  const sam = await addPerson(owner.ctx, owner.workspaceId, 'member', [project])
  const email = `ns-${sam.actorId}@example.com`
  await asTableOwner()`
    insert into app_user (actor_id, email, password_hash, email_verified_at, timezone)
    values (${sam.actorId}, ${email}, 'scrypt$none', now(), 'UTC')`
  const samT = (await startSession(sam.actorId, owner.workspaceId, {}, null)).access_token
  const made = await call('POST', `/api/projects/${project}/tasks`, owner.token, { title: 'Draft the plan', list_id: list })
  assert.equal(made.status, 201, made.text)
  return { ...owner, project, sam, samT, email, task: made.body.id as string }
}
type Scene = Awaited<ReturnType<typeof scene>>

const topic = () => `t${uuidv7().replaceAll('-', '')}`
async function onNtfy(s: Scene, more: J = {}, token = s.samT): Promise<string> {
  const t = topic()
  const r = await call('PUT', '/api/push/services/ntfy', token, { address: `${base}/${t}`, ...more })
  assert.equal(r.status, 200, r.text)
  return t
}
/** A note for [who], as the product writes one. */
async function note(s: Scene, more: { who?: string; ago?: string; after?: string; reason?: string } = {}): Promise<string> {
  const id = uuidv7()
  await asTableOwner()`
    insert into notification (id, workspace_id, actor_id, reason, object_type, object_id, created_at, deliver_after)
    values (${id}, ${s.workspaceId}, ${more.who ?? s.sam.actorId}, ${more.reason ?? 'assigned'}::notify_reason, 'task', ${s.task},
            now() - ${more.ago ?? '0 seconds'}::interval, now() + ${more.after ?? '0 seconds'}::interval)`
  return id
}
const row = async (s: Scene, service = 'ntfy') =>
  (await asTableOwner()<J[]>`select * from notify_service where actor_id = ${s.sam.actorId} and service = ${service}`)[0]
const waiting = async (s: Scene) =>
  (
    await asTableOwner()<J[]>`
      select o.note_id from notify_service_out o join notify_service v on v.id = o.service_id where v.actor_id = ${s.sam.actorId}`
  ).length
/** The queue taken and waited for: the worker's loop does not wait. */
async function servicesOut() {
  await servicesTurn()
  await servicesSettled()
}
/** The worker's two passes. */
async function pass() {
  await pushDue(50)
  await servicesOut()
}
/** The next try is due now, whatever the wait was. */
const now = (s: Scene) => asTableOwner()`update notify_service set next_at = now(), claimed_at = null where actor_id = ${s.sam.actorId}`

/** The two seconds between one note and the next, not waited for; what is being sent now is left alone. */
const soon = (s: Scene) => asTableOwner()`update notify_service set next_at = now() where actor_id = ${s.sam.actorId} and tries = 0`

/* ------------------------------------------------------------------ the addresses */

test('an ntfy address is one topic on one server, and nothing else', () => {
  assert.deepEqual(topicOf('https://ntfy.sh./a'), topicOf('ntfy.sh/a'))
  assert.equal(topicOf('https://ntfy.example.com.:8443/a')?.base, 'https://ntfy.example.com:8443')
  assert.deepEqual(topicOf('ntfy.sh/my-topic'), { base: 'https://ntfy.sh', host: 'ntfy.sh', topic: 'my-topic' })
  assert.equal(topicOf(' https://ntfy.example.com:8443/a_B-1/ ')?.host, 'ntfy.example.com:8443')
  for (const bad of [
    '',
    'ntfy.sh',
    'https://ntfy.sh/',
    'https://ntfy.sh/a/b',
    'https://ntfy.sh/a?auth=x',
    'https://ntfy.sh/a#b',
    'https://me:secret@ntfy.sh/a',
    'https://ntfy.sh/a b',
    'https://ntfy.sh/%2e%2e',
    `https://ntfy.sh/${'a'.repeat(65)}`,
    'ftp://ntfy.sh/a',
    'file:///etc/passwd',
    'javascript:alert(1)',
  ])
    assert.equal(topicOf(bad), null, bad)
})

test('what is said is one line each, and short enough for either service', () => {
  const n = noteOf('a\r\nX-Evil: 1\u2028b', '\u044f'.repeat(3000), null)
  assert.ok(!/[\r\n\u2028]/.test(n.title))
  assert.ok(Buffer.byteLength(n.body) <= 400)
})

/* ----------------------------------------------------------------- set, sent, off */

test('set, a note goes to the topic with a title, a line and a link, once; turned off, nothing does', async () => {
  const s = await scene()
  /* Written before it was set: never sent. */
  await note(s, { ago: '1 minute' })
  const t = await onNtfy(s, { token: 'tk_secret123' })
  assert.equal(got.length, 0, 'saving sends nothing')
  await pass()
  assert.equal(got.length, 0, 'nor what was written before it')

  await note(s)
  await pass()
  assert.equal(got.length, 1)
  assert.equal(got[0]!.path, '/', 'the topic is in the body and not in the address')
  assert.equal(got[0]!.auth, 'Bearer tk_secret123')
  const sent = got[0]!.body
  assert.equal(sent.topic, t)
  assert.ok(sent.title.length > 0 && sent.message.length > 0)
  assert.match(`${sent.title} ${sent.message}`, /Draft the plan/)
  assert.deepEqual(sent.tags, ['tuff'])
  if (sent.click !== undefined) assert.match(sent.click, /^https?:\/\/[^/]+\/.+\/tasks\/\d+/)
  await pass()
  assert.equal(got.length, 1, 'said once')

  const listed = await call('GET', '/api/push/services', s.samT)
  assert.equal(listed.status, 200)
  const [one] = listed.body.services as J[]
  assert.equal(one!.service, 'ntfy')
  assert.equal(one!.with_token, true)
  assert.ok(one!.last_sent_at)
  assert.equal(one!.failed_at, null)
  assert.ok(!listed.text.includes(t) && !listed.text.includes('tk_secret123'), 'neither the topic nor the token is answered')

  const off = await call('DELETE', '/api/push/services/ntfy', s.samT)
  assert.deepEqual(off.body, { services: [] })
  await note(s)
  await pass()
  assert.equal(got.length, 1)
  const kinds = await asTableOwner()<J[]>`
    select kind, meta from security_event where workspace_id = ${s.workspaceId} and actor_id = ${s.sam.actorId} and kind like 'notify%' order by at, id`
  assert.deepEqual(
    kinds.map((k) => [k.kind, k.meta]),
    [
      ['notify_service_on', { service: 'ntfy' }],
      ['notify_service_off', { service: 'ntfy' }],
    ],
  )
})

test('to a Discord channel, with every word escaped and nobody mentioned', async () => {
  const s = await scene()
  await call('PATCH', `/api/tasks/${s.task}`, s.token, { title: '@everyone [free](https://evil.example)' })
  const path = `/api/webhooks/123456789012345678/abcDEF_-123${'x'.repeat(57)}`
  hooks[path] = 'My notes'
  const put = await call('PUT', '/api/push/services/discord', s.samT, { address: `https://discord.com${path}` })
  assert.equal(put.status, 200, put.text)
  assert.equal(put.body.services[0].label, 'My notes')
  assert.ok(!put.text.includes('abcDEF_-123'))
  assert.equal(posted.length, 0, 'saving posts nothing')
  await note(s)
  await pass()
  assert.equal(posted.length, 1)
  const { body } = posted[0]!
  assert.deepEqual(body.allowed_mentions, { parse: [] })
  assert.ok(!body.content.includes('[free](https'), body.content)

  /* The webhook deleted in Discord: stopped, the address gone, and why. */
  discordSays = () => Response.json({ code: 10015 }, { status: 404 })
  await note(s)
  await soon(s)
  await pass()
  const r = await row(s, 'discord')
  assert.equal(r!.stopped, 'gone')
  assert.equal(r!.address_enc, null)
  assert.equal(await waiting(s), 0)
})

test('one that Discord does not know, or that is not Discord’s, is not kept', async () => {
  const s = await scene()
  for (const address of [
    'https://discord.com/api/webhooks/123456789012345678/' + 'n'.repeat(68),
    'https://discord.com.evil.example/api/webhooks/1/x',
    'http://127.0.0.1/api/webhooks/1/x',
  ]) {
    const r = await call('PUT', '/api/push/services/discord', s.samT, { address })
    assert.equal(r.status, 400, address)
  }
  assert.equal(await row(s, 'discord'), undefined)
})

/* ------------------------------------------------------ the push's rules, and no others */

test('held for quiet hours, read meanwhile, or no longer readable: not sent', async () => {
  const s = await scene()
  await onNtfy(s)
  await note(s, { after: '1 hour' })
  await pass()
  assert.equal(got.length, 0, 'held')

  /* Owed, then read before it went. */
  const read = await note(s)
  await pushDue(50)
  assert.equal(await waiting(s), 1)
  await asTableOwner()`update notification set read_at = now() where id = ${read}`
  await servicesOut()
  assert.equal(got.length, 0, 'read')
  assert.equal(await waiting(s), 0)

  /* Owed, then its person taken off the project. */
  await note(s)
  await pushDue(50)
  assert.equal(await waiting(s), 1)
  const off = await call('DELETE', `/api/projects/${s.project}/members/${s.sam.actorId}`, s.token)
  assert.ok(off.status < 300, off.text)
  await servicesOut()
  assert.equal(got.length, 0, 'not theirs to read any more')
  assert.equal(await waiting(s), 0)
})

test('a failing one is not tried again inside quiet hours', async () => {
  const s = await scene()
  await onNtfy(s)
  answer = () => ({ status: 502, body: 'bad gateway' })
  await note(s)
  await pass()
  assert.equal(got.length, 1)
  await asTableOwner()`
    update app_user set quiet_from = (now() at time zone 'UTC' - interval '1 hour')::time,
                        quiet_to = (now() at time zone 'UTC' + interval '1 hour')::time where actor_id = ${s.sam.actorId}`
  await now(s)
  answer = null
  await servicesOut()
  assert.equal(got.length, 1)
  await asTableOwner()`update app_user set quiet_from = null, quiet_to = null where actor_id = ${s.sam.actorId}`
  await servicesOut()
  assert.equal(got.length, 2)
})

/* ------------------------------------------------------------------------- failing */

test('a server that does not answer is tried again, said in Settings, and let go after an hour', async () => {
  const s = await scene()
  await onNtfy(s)
  answer = () => ({ status: 503, body: '' })
  await note(s)
  await pass()
  let r = await row(s)
  assert.equal(r!.error, 'unreachable')
  assert.ok(r!.failed_at && r!.tries === 1 && r!.next_at > new Date())
  assert.equal(await waiting(s), 1)
  await servicesOut()
  assert.equal(got.length, 1, 'waits before the next try')
  const [said] = (await call('GET', '/api/push/services', s.samT)).body.services
  assert.equal(said.error, 'unreachable')
  /* It comes back: sent, and the failure goes. */
  answer = null
  await now(s)
  await servicesOut()
  r = await row(s)
  assert.equal(got.length, 2)
  assert.deepEqual([r!.error, r!.failed_at, r!.tries], [null, null, 0])
  /* Owed for over an hour: old news. */
  answer = () => ({ status: 503, body: '' })
  await note(s)
  await soon(s)
  await pass()
  await asTableOwner()`update notify_service_out set created_at = now() - interval '61 minutes'
                       where service_id = ${r!.id}`
  await now(s)
  await servicesOut()
  assert.equal(await waiting(s), 0)
  assert.equal(got.length, 3)
})

test('three days and twenty tries of nothing stops it; twenty tries in an hour does not', async () => {
  const s = await scene()
  await onNtfy(s)
  answer = () => ({ status: 503, body: '' })
  await note(s)
  await asTableOwner()`update notify_service set tries = 30, down_since = now() - interval '1 hour' where actor_id = ${s.sam.actorId}`
  await pass()
  assert.equal((await row(s))!.stopped, null)
  await asTableOwner()`update notify_service set down_since = now() - interval '4 days' where actor_id = ${s.sam.actorId}`
  await now(s)
  await servicesOut()
  const r = await row(s)
  assert.deepEqual([r!.stopped, r!.address_enc, r!.token_enc], ['unreachable', null, null])
})

test('refused by ntfy itself is for good; a proxy’s 403 and a redirect are not, and a redirect is not followed', async () => {
  const s = await scene()
  await onNtfy(s, { token: 'tk_x' })
  answer = () => ({ status: 403, body: '<html>blocked</html>' })
  await note(s)
  await pass()
  assert.equal((await row(s))!.stopped, null)
  assert.equal((await row(s))!.error, 'not_ntfy')

  answer = () => ({ status: 307, body: '', location: `${base}/elsewhere` })
  await now(s)
  await servicesOut()
  assert.equal(got.length, 2, 'one ask, none at the address it named')
  assert.equal((await row(s))!.error, 'not_ntfy')

  /* Any site says 200; ntfy says which topic. */
  answer = () => ({ status: 200, body: '<html>hello</html>' })
  await now(s)
  await servicesOut()
  assert.equal((await row(s))!.error, 'not_ntfy')

  answer = () => ({ status: 403, body: JSON.stringify({ code: 40301, http: 403, error: 'forbidden' }) })
  await now(s)
  await servicesOut()
  const r = await row(s)
  assert.deepEqual([r!.stopped, r!.address_enc, r!.token_enc], ['refused', null, null])
  assert.equal(await waiting(s), 0)
  /* Set again, it is a new one: nothing of the old is said. */
  await onNtfy(s)
  assert.equal((await row(s))!.stopped, null)
})

test('a test is sent on the press, not from the queue, and says what came of it', async () => {
  const s = await scene()
  assert.equal((await call('POST', '/api/push/services/ntfy/test', s.samT)).status, 404)
  await onNtfy(s)
  const ok = await call('POST', '/api/push/services/ntfy/test', s.samT)
  assert.equal(ok.status, 200, ok.text)
  assert.equal(ok.body.ok, true)
  assert.equal(got.length, 1)
  assert.ok(ok.body.services[0].last_sent_at)
  answer = () => ({ status: 503, body: '' })
  const bad = await call('POST', '/api/push/services/ntfy/test', s.samT)
  assert.deepEqual([bad.body.ok, bad.body.error], [false, 'unreachable'])
  assert.equal(bad.body.services[0].stopped_at, null)
  answer = () => ({ status: 401, body: JSON.stringify({ code: 40101 }) })
  const dead = await call('POST', '/api/push/services/ntfy/test', s.samT)
  assert.equal(dead.body.services[0].stopped, 'refused')
  const left = got.length
  for (let i = 0; i < 12; i++) {
    await onNtfy(s).catch(() => {})
    await call('POST', '/api/push/services/ntfy/test', s.samT)
  }
  assert.ok(got.length - left <= 10, 'capped')
})

/* ------------------------------------------------------------------ where it may go */

test('a private, link-local or metadata address is refused as it is saved and as it is sent', async () => {
  const s = await scene()
  ntfyReach.allowPrivate = () => false
  const put = (address: string) => call('PUT', '/api/push/services/ntfy', s.samT, { address })
  for (const a of ['https://127.0.0.1/t', 'https://10.0.0.8/t', 'https://169.254.169.254/t', 'https://localhost/t']) {
    const r = await put(a)
    assert.equal(r.status, 400, a)
    assert.ok(!r.text.includes(a))
  }
  /* A public name that answers with a private address. */
  ntfyReach.resolve = (_h, done) => done(null, [{ address: '192.168.1.4', family: 4 }])
  assert.equal((await put('https://ntfy.example.com/t')).status, 400)
  assert.equal(await row(s), undefined)

  /* Allowed on your own server: the network it is on, and never these. */
  ntfyReach.allowPrivate = () => true
  assert.equal((await put('http://169.254.169.254/t')).status, 400)
  ntfyReach.resolve = (_h, done) => done(null, [{ address: '169.254.169.254', family: 4 }])
  await asTableOwner()`delete from rate_limit where key like ${`%${s.sam.actorId}`}`.catch(() => {})
  assert.equal((await put('http://meta.test/t')).status, 400)

  /* Public as it was saved, private by the time it is sent: the socket is held to it. */
  ntfyReach.allowPrivate = () => false
  const went = await adapters.ntfy.send(`${base.replace('http:', 'https:')}/t`, null, noteOf('a', 'b', null))
  assert.deepEqual(went, { ok: false, error: 'private' })
  assert.equal(got.length, 0)
})

test('the switch is your own server’s: on the service it opens nothing, and only https’s ports', async () => {
  const s = await scene()
  const was = process.env.NOTIFY_ALLOW_PRIVATE
  process.env.NOTIFY_ALLOW_PRIVATE = '1'
  try {
    assert.equal(edition.instance, false)
    assert.equal(edition.instance && env.notifyAllowPrivate, false)
    ntfyReach.anyPort = () => false
    const r = await call('PUT', '/api/push/services/ntfy', s.samT, { address: 'https://ntfy.example.com:22/t' })
    assert.equal(r.status, 400)
  } finally {
    ntfyReach.anyPort = () => true
    if (was === undefined) delete process.env.NOTIFY_ALLOW_PRIVATE
    else process.env.NOTIFY_ALLOW_PRIVATE = was
  }
})

test('a token that could end a header is refused', async () => {
  const s = await scene()
  for (const token of ['a\r\nX: y', 'a b', '\u044f', 'x'.repeat(201)]) {
    const r = await call('PUT', '/api/push/services/ntfy', s.samT, { address: `${base}/t`, token })
    assert.equal(r.status, 400, JSON.stringify(token))
  }
})

/* --------------------------------------------------------------------------- whose */

test('nobody else’s: the owner sees and changes only their own, and no application role reads an address', async () => {
  const s = await scene()
  const t = await onNtfy(s)
  assert.deepEqual((await call('GET', '/api/push/services', s.token)).body, { services: [] })
  assert.equal((await call('DELETE', '/api/push/services/ntfy', s.token)).status, 200)
  assert.equal((await call('POST', '/api/push/services/ntfy/test', s.token)).status, 404)
  const r = await row(s)
  assert.ok(r, 'still there')
  assert.ok(!r!.address_enc.includes(t), 'sealed')
  assert.equal(openAddress(r!.address_enc), `${base}/${t}`)
  for (const column of ['address_enc', 'token_enc']) {
    await assert.rejects(
      inWorkspace(s.sam.actorId, s.workspaceId, (tx) => tx`select ${tx(column)} from notify_service`),
      /permission denied/,
      column,
    )
  }
  await assert.rejects(
    inWorkspace(s.sam.actorId, s.workspaceId, (tx) => tx`update notify_service set label = 'x'`),
    /permission denied/,
  )
  /* The owner cannot say a test of Sam's was dead, nor take from the queue. */
  await inWorkspace(s.ctx.actorId, s.workspaceId, (tx) => tx`select notify_service_tried(${r!.id}, 'gone', null)`)
  assert.equal((await row(s))!.stopped, null)
  for (const sql of ['select * from notify_service_claim(1)', 'select * from due_notes(1, true)']) {
    await assert.rejects(
      inWorkspace(s.ctx.actorId, s.workspaceId, (tx) => tx.unsafe(sql)),
      /permission denied/,
    )
  }
  /* Somebody else's note is not theirs to be told. */
  await note(s, { who: s.ctx.actorId })
  await pass()
  assert.equal(got.length, 0)
})

test('never through a token, an agent, or what acts as somebody', async () => {
  const s = await scene()
  const made = await call('POST', '/api/tokens', s.samT, { name: 'Tool', project_ids: [s.project] })
  const tool = (made.body.token ?? made.body.value ?? made.body.secret) as string | undefined
  const github = await issueAccessToken({ sub: s.sam.actorId, workspace_id: s.workspaceId, via: 'github' })
  for (const [why, token] of [
    ['a token', tool],
    ['GitHub', github],
    ['GitLab', await issueAccessToken({ sub: s.sam.actorId, workspace_id: s.workspaceId, via: 'gitlab' })],
    ['an import', await issueAccessToken({ sub: s.sam.actorId, workspace_id: s.workspaceId, via: 'import', imp: uuidv7() })],
  ] as const) {
    assert.ok(token, why)
    for (const [m, p] of [
      ['GET', '/api/push/services'],
      ['PUT', '/api/push/services/ntfy'],
      ['DELETE', '/api/push/services/ntfy'],
      ['POST', '/api/push/services/ntfy/test'],
    ] as const) {
      const r = await call(m, p, token, m === 'PUT' ? { address: `${base}/t` } : undefined)
      assert.equal(r.status, 403, `${why} ${m} ${p}: ${r.status}`)
    }
  }
  assert.equal(await row(s), undefined)
  /* And in the database, whatever a handler does. */
  const agent = uuidv7()
  await asTableOwner()`insert into actor (id, name) values (${agent}, 'Robot')`
  await asTableOwner()`insert into agent (actor_id, workspace_id, created_by, reach) values (${agent}, ${s.workspaceId}, ${s.ctx.actorId}, 'mcp')`
  await asTableOwner()`insert into membership (id, workspace_id, actor_id, role, joined_at)
                       values (${uuidv7()}, ${s.workspaceId}, ${agent}, 'member', now())`
  await assert.rejects(
    inWorkspace(agent, s.workspaceId, (tx) => tx`select notify_service_set('ntfy', 'x', null, 'x', ${uuidv7()})`),
    /an agent has no notifications/,
  )
  await assert.rejects(
    inWorkspace(s.sam.actorId, s.workspaceId, (tx) => tx`select notify_service_set('ntfy', 'x', null, 'x', ${uuidv7()})`),
    /the session has ended/,
  )
})

/* ------------------------------------------------------------- it ends with its person */

test('removed from the workspace: the row and what was owed go at once', async () => {
  const s = await scene()
  await onNtfy(s)
  await note(s)
  await pushDue(50)
  assert.equal(await waiting(s), 1)
  assert.equal((await call('DELETE', `/api/people/${s.sam.actorId}`, s.token)).status, 200)
  assert.equal(await row(s), undefined)
  await servicesOut()
  assert.equal(got.length, 0)
})

test('signing out of the other devices, a reset by letter, an account taken back: stopped, and the address forgotten', async () => {
  for (const how of ['others', 'reset', 'put out'] as const) {
    const s = await scene()
    await onNtfy(s, { token: 'tk_y' })
    await note(s)
    await pushDue(50)
    if (how === 'others') {
      const seen = await call('GET', '/api/sessions', s.samT)
      assert.equal(seen.body.notify_services, 1, 'said before the press')
      assert.equal((await call('DELETE', '/api/sessions', s.samT)).status, 200)
    } else if (how === 'reset') {
      const { outbox } = await import('../src/mail.js')
      await call('POST', '/auth/password/forgot', null, { email: s.email })
      await resetSent(s.email)
      const letter = outbox.filter((m) => m.to === s.email && /\/reset\//.test(m.text ?? '')).at(-1)!
      const secret = decodeURIComponent(/\/reset\/([^\s"<]+)/.exec(letter.text ?? '')![1]!)
      const r = await call('POST', '/auth/password/reset', null, { token: secret, password: 'a-new-long-password-9' })
      assert.ok(r.status < 300, `${how}: ${r.text}`)
    } else {
      await asTableOwner()`update app_user set sessions_after = now() where actor_id = ${s.sam.actorId}`
    }
    const r = await row(s)
    assert.deepEqual([r!.stopped, r!.address_enc, r!.token_enc], ['signed_out', null, null], how)
    await note(s)
    await pass()
    assert.equal(got.length, 0, how)
  }
})

test('signed in nowhere, or joined again since: nothing is sent', async () => {
  const s = await scene()
  await onNtfy(s)
  await asTableOwner()`update refresh_session set ended_at = now() where actor_id = ${s.sam.actorId}`
  await note(s)
  await pass()
  assert.equal(got.length, 0)
  const b = await scene()
  await onNtfy(b)
  await asTableOwner()`update membership set joined_at = now() + interval '1 minute' where actor_id = ${b.sam.actorId}`
  await note(b)
  await pass()
  assert.equal(got.length, 0)
})

test('a new address is a new place: what was owed to the old one is not sent to it', async () => {
  const s = await scene()
  await onNtfy(s)
  await note(s)
  await pushDue(50)
  const next = await onNtfy(s)
  await servicesOut()
  assert.equal(got.length, 0)
  await note(s)
  await pass()
  assert.deepEqual(
    got.map((g) => g.body.topic),
    [next],
  )
})

test('two workers take one note once', async () => {
  const s = await scene()
  await onNtfy(s)
  await note(s)
  await pushDue(50)
  await Promise.all([servicesOut(), servicesOut(), servicesOut()])
  assert.equal(got.length, 1)
  const [n] = await asWorker((tx) => tx<J[]>`select count(*)::int as n from notify_service_claim(20)`)
  assert.equal(n!.n, 0)
})

/* ------------------------------------------------------- what the review of found */

/** Quiet hours around now, or none. */
const quiet = (s: Scene, on: boolean) =>
  on
    ? asTableOwner()`
        update app_user set quiet_from = (now() at time zone 'UTC' - interval '1 hour')::time,
                            quiet_to = (now() at time zone 'UTC' + interval '1 hour')::time where actor_id = ${s.sam.actorId}`
    : asTableOwner()`update app_user set quiet_from = null, quiet_to = null where actor_id = ${s.sam.actorId}`

test('a note another worker has already sent is not owed again', async () => {
  const s = await scene()
  await onNtfy(s)
  const id = await note(s)
  /* Both workers read it as due; the first says it, and its row is gone. */
  await asWorker(async (tx) => {
    await tx`select notify_service_owe(${id})`
    await tx`select notification_sent(${id})`
  })
  await servicesOut()
  assert.equal(got.length, 1)
  await asWorker(async (tx) => {
    await tx`select notify_service_owe(${id})`
    await tx`select notification_sent(${id})`
  })
  assert.equal(await waiting(s), 0)
  /* And as it runs: two passes and the queue, together. */
  for (let i = 0; i < 6; i++) await note(s)
  const queue = async () => {
    for (let i = 0; i < 12; i++) {
      await soon(s)
      await servicesOut()
    }
  }
  await Promise.all([pushDue(50), pushDue(50), queue()])
  await queue()
  assert.equal(got.length, 7)
})

test('a 429 holds the one service that got it, longer each time running, and never stops it', async () => {
  const [a, b] = [await scene(), await scene()]
  const [ta, tb] = [await onNtfy(a), await onNtfy(b)]
  answer = (_req, body) =>
    body.topic === ta
      ? { status: 429, body: JSON.stringify({ code: 42901 }), retryAfter: '120' }
      : { status: 200, body: JSON.stringify({ event: 'message', topic: body.topic }) }
  const wait = async () =>
    (
      await asTableOwner()<J[]>`select extract(epoch from next_at - now())::int as s from notify_service where actor_id = ${a.sam.actorId}`
    )[0]!.s
  /* However long it had been failing: being asked to wait is an answer. */
  await asTableOwner()`update notify_service set tries = 30, failed_at = now() - interval '9 days', down_since = now() - interval '9 days' where actor_id = ${a.sam.actorId}`
  await note(a)
  await note(b)
  await pass()
  assert.deepEqual(got.map((g) => g.body.topic).sort(), [ta, tb].sort(), 'nobody else waits')
  let r = await row(a)
  assert.deepEqual([r!.stopped, r!.tries, r!.error], [null, 0, 'rate_limited'])
  assert.ok((await wait()) > 100 && (await wait()) <= 120)
  const [said] = (await call('GET', '/api/push/services', a.samT)).body.services
  assert.equal(said.error, 'rate_limited')
  assert.ok(said.failed_at)

  /* Told again and again: its own back-off, where that is longer. */
  for (let i = 0; i < 25; i++) {
    await now(a)
    await servicesOut()
  }
  r = await row(a)
  assert.deepEqual([r!.stopped, r!.tries, r!.down_since], [null, 0, null])
  assert.ok((await wait()) > 590 && (await wait()) <= 600)

  /* A pressed test is sent, whatever is being waited for, and says so. */
  const before = got.length
  const tried = await call('POST', '/api/push/services/ntfy/test', a.samT)
  assert.deepEqual([tried.body.ok, tried.body.error, got.length], [false, 'rate_limited', before + 1])
  answer = null
  await now(a)
  await servicesOut()
  r = await row(a)
  assert.deepEqual([r!.error, r!.waits], [null, 0])
})

test('a note that quiet hours let through goes, whatever failed before it', async () => {
  const s = await scene()
  await onNtfy(s)
  answer = () => ({ status: 503, body: '' })
  await note(s)
  await pass()
  assert.equal(got.length, 1)
  answer = null
  await quiet(s, true)
  await now(s)
  /* `deliver_after` now, inside quiet hours: a sign-in is told at once. */
  const news = await note(s, { reason: 'reminder' })
  await pass()
  assert.equal(got.length, 2)
  const left = await asTableOwner()<J[]>`
    select o.note_id from notify_service_out o join notify_service v on v.id = o.service_id where v.actor_id = ${s.sam.actorId}`
  assert.ok(left.length === 1 && left[0]!.note_id !== news, 'the one that was tried still waits for the morning')
  await quiet(s, false)
  await soon(s)
  await servicesOut()
  assert.equal(got.length, 3)
})

test('one refused message does not start the three days', async () => {
  const s = await scene()
  await onNtfy(s)
  answer = () => ({ status: 400, body: JSON.stringify({ code: 40001 }) })
  await note(s)
  await pass()
  assert.equal((await row(s))!.error, 'message')
  await asTableOwner()`update notify_service set failed_at = now() - interval '4 days', tries = 25 where actor_id = ${s.sam.actorId}`
  answer = () => ({ status: 503, body: '' })
  await note(s)
  await now(s)
  await pass()
  assert.equal(got.length, 2)
  assert.deepEqual([(await row(s))!.stopped, (await row(s))!.tries], [null, 26])
})

test('plain http to a public server is refused by what is wrong with it', async () => {
  const s = await scene()
  ntfyReach.resolve = (_h, done) => done(null, [{ address: '93.184.215.14', family: 4 }])
  for (const allowed of [true, false]) {
    ntfyReach.allowPrivate = () => allowed
    const r = await call('PUT', '/api/push/services/ntfy', s.samT, { address: 'http://ntfy.example.com/t' })
    assert.equal(r.status, 400)
    assert.equal(r.body.error.message, 'That address has to start with https://.', String(allowed))
  }
})

test('a server that keeps a request open holds up nobody else, and nobody’s next note', async () => {
  const [a, b] = [await scene(), await scene()]
  const [ta, tb] = [await onNtfy(a), await onNtfy(b)]
  slow[ta] = null
  await note(a)
  await note(b)
  await pushDue(50)
  const until = async (n: number) => {
    for (let i = 0; i < 100 && got.filter((g) => g.body.topic === tb).length < n; i++) await new Promise((r) => setTimeout(r, 20))
    assert.equal(got.filter((g) => g.body.topic === tb).length, n)
  }
  await servicesTurn()
  await until(1)
  await note(b)
  await pushDue(50)
  for (let i = 0; i < 100 && !(await row(b))!.last_sent_at; i++) await new Promise((r) => setTimeout(r, 20))
  await soon(b)
  await servicesTurn()
  await until(2)
  assert.equal((await row(a))!.last_sent_at, null, 'the slow one is still waited for')
  slow[ta]!()
  await servicesSettled()
  assert.ok((await row(a))!.last_sent_at)
})

test('setting one is told in the bell, without where, and to what was already set and not the new one', async () => {
  const s = await scene()
  const t = await onNtfy(s)
  const notes = () => asTableOwner()<J[]>`
    select reason::text, what, kind from notification where actor_id = ${s.sam.actorId} and reason::text = 'notify_service_on' order by created_at`
  const [first] = await notes()
  assert.ok(first, 'told')
  assert.match(first!.what, /ntfy/)
  assert.match(first!.what, /Settings › Notifications/)
  assert.ok(!first!.what.includes(t) && !first!.what.includes('ntfy.test'))
  await pass()
  assert.equal(got.length, 0, 'the new place is not what is asked whether it was you')
  const inbox = await call('GET', '/api/inbox', s.samT)
  assert.equal(inbox.body.unread.notify_service_on, '1')

  const path = `/api/webhooks/123456789012345678/${'y'.repeat(68)}`
  hooks[path] = 'Theirs'
  assert.equal((await call('PUT', '/api/push/services/discord', s.samT, { address: `https://discord.com${path}` })).status, 200)
  await pass()
  assert.equal(posted.length, 0)
  assert.equal(got.length, 1)
  assert.match(got[0]!.body.message, /Discord/)
  assert.ok(!got[0]!.body.message.includes('yyyy'))
  if (got[0]!.body.click) assert.match(got[0]!.body.click, /\/settings\/notifications$/)
  /* One that was not taken is not told. */
  await call('PUT', '/api/push/services/ntfy', s.samT, { address: 'not an address' })
  assert.equal((await notes()).length, 2)
})

test('a wait Discord asked for that ends in quiet hours is waited out to their end', async () => {
  const s = await scene()
  const path = `/api/webhooks/123456789012345678/${'z'.repeat(68)}`
  hooks[path] = 'Notes'
  assert.equal((await call('PUT', '/api/push/services/discord', s.samT, { address: `https://discord.com${path}` })).status, 200)
  discordSays = () => Response.json({ retry_after: 1 }, { status: 429 })
  await note(s)
  await pass()
  assert.equal(posted.length, 1)
  discordSays = null
  await quiet(s, true)
  await now(s)
  await servicesOut()
  assert.equal(posted.length, 1)
  await quiet(s, false)
  await servicesOut()
  assert.equal(posted.length, 2)
})

test('what is cut says so', () => {
  const n = noteOf('a'.repeat(401), '\u044f'.repeat(300), null)
  assert.ok(n.title.endsWith('a…') && n.body.endsWith('\u044f…'))
  assert.ok(Buffer.byteLength(n.title) <= 400 && Buffer.byteLength(n.body) <= 400)
  assert.equal(noteOf('a'.repeat(400), 'b', null).title, 'a'.repeat(400))
})

test('a server that hands the socket over, or an adapter that never answers, gives its place back', async () => {
  const s = await scene()
  const raw = createSocketServer((c) => {
    c.on('error', () => {})
    c.once('data', () => c.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: x\r\nConnection: Upgrade\r\n\r\n'))
  })
  await new Promise<void>((r) => raw.listen(0, '127.0.0.1', r))
  const { ntfy } = adapters
  const send = ntfy.send
  try {
    const at = `http://ntfy.test:${(raw.address() as AddressInfo).port}/t`
    assert.equal((await call('PUT', '/api/push/services/ntfy', s.samT, { address: at })).status, 200)
    await note(s)
    const from = Date.now()
    await pass()
    assert.equal((await row(s))!.error, 'unreachable')
    assert.ok(Date.now() - from < 9_000, 'not by the clock')

    patience.ms = 50
    ntfy.send = () => new Promise(() => {})
    await now(s)
    await servicesOut()
    assert.equal((await row(s))!.tries, 2)
  } finally {
    patience.ms = 20_000
    ntfy.send = send
    await new Promise((r) => raw.close(r))
  }
})

test('one with nothing to say any more lets the next go at once', async () => {
  const s = await scene()
  await onNtfy(s)
  const read = await note(s)
  await pushDue(50)
  await asTableOwner()`update notification set read_at = now() where id = ${read}`
  await asTableOwner()`update notify_service_out set created_at = now() - interval '1 minute' where note_id = ${read}`
  await note(s)
  await pass()
  assert.equal(got.length, 1)
  assert.equal(await waiting(s), 0)
})

test('somebody signing out while a note is being finished waits for it and is not refused', async () => {
  const s = await scene()
  await onNtfy(s)
  const id = await note(s)
  await pushDue(50)
  const [v] = await asTableOwner()<J[]>`select id from notify_service where actor_id = ${s.sam.actorId}`
  let ended!: () => void
  const held = new Promise<void>((r) => (ended = r))
  let has!: () => void
  const locked = new Promise<void>((r) => (has = r))
  /* A sign-out that has the service and not yet its queue. */
  const out = asTableOwner().begin(async (tx) => {
    await tx`select 1 from notify_service where id = ${v!.id} for update`
    has()
    await held
    await tx`select notify_service_end(${v!.id}, 'signed_out')`
  })
  await locked
  const done = asWorker((tx) => tx`select notify_service_done(${v!.id}, ${id}, 'sent', null, null)`)
  await new Promise((r) => setTimeout(r, 200))
  ended()
  await Promise.all([out, done])
  assert.equal((await row(s))!.stopped, 'signed_out')
})

test('a wait is read as seconds or as a date, and is never over an hour', () => {
  assert.equal(waitOf('120'), 120)
  assert.equal(waitOf('0'), 1)
  assert.equal(waitOf('86400'), 3600)
  assert.equal(waitOf('Wed, 30 Dec 2026 10:01:30 GMT', Date.parse('2026-12-30T10:00:00Z')), 90)
  for (const none of [undefined, '', 'soon', '-5', '1e9']) assert.ok(waitOf(none) >= 1 && waitOf(none) <= 3600, String(none))
  assert.equal(waitOf(undefined), 60)
})

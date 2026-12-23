import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { v7 as uuidv7 } from 'uuid'
import postgres from 'postgres'
import { app } from '../src/http/routes.js'
import { closeRealtime } from '../src/realtime.js'
import { startSession } from '../src/auth/flows.js'
import { expireAgentConnections, tellAgentsGone } from '../src/agentGone.js'
import { about } from '../src/push.js'
import { asWorker, withActor } from '../src/db.js'
import { addPerson, alone, closeDb, makeOwner, makeProject } from './helpers.js'

/* As the tables' owner: time is moved, and rows nobody else reads are read. */
const db = postgres(process.env.DATABASE_URL!, { max: 4, onnotice: () => {} })

after(async () => {
  await db.end()
  await closeRealtime()
  await closeDb()
})

/*
 * An agent whose connection the server ended is told of once, to whoever
 * connected it.
 */
const back = 'https://routine.example/callback'

async function send(method: string, path: string, token: string, body?: unknown) {
  const r = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, unknown> }
}

const trade = (form: Record<string, string>) =>
  app.request('/oauth/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
  })

const refresh = (client: string, token: string) => trade({ grant_type: 'refresh_token', refresh_token: token, client_id: client })

type Pair = { access: string; refresh: string; client: string; grant: string }

/** Allowed as the agent, and traded: the pair the client holds, and its connection. */
async function connect(token: string, agent: string): Promise<Pair> {
  const reg = await app.request('/oauth/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client_name: 'Claude', redirect_uris: [back] }),
  })
  const client = ((await reg.json()) as { client_id: string }).client_id
  const verifier = randomBytes(32).toString('base64url')
  const allowed = await send('POST', '/api/oauth/authorize', token, {
    client_id: client,
    redirect_uri: back,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    agent_id: agent,
  })
  assert.equal(allowed.status, 200, JSON.stringify(allowed.body))
  const code = new URL(allowed.body.redirect as string).searchParams.get('code')!
  const got = await trade({ grant_type: 'authorization_code', code, redirect_uri: back, client_id: client, code_verifier: verifier })
  assert.equal(got.status, 200)
  const pair = (await got.json()) as { access_token: string; refresh_token: string }
  const [g] = await db<{ id: string }[]>`select id from oauth_agent_grant where agent_id = ${agent} and client_id = ${client}`
  return { access: pair.access_token, refresh: pair.refresh_token, client, grant: g!.id }
}

/** A person, an agent of theirs, and its connection. */
async function connected() {
  const boss = await makeOwner()
  const project = await makeProject(boss.ctx, boss.workspaceId, 'Work')
  const made = await send('POST', '/api/agents', boss.token, { name: 'Routine', project_ids: [project], reach: 'mcp' })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const agent = made.body.agent_id as string
  return { boss, project, agent, own: made.body.token as string, pair: await connect(boss.token, agent) }
}

/** Refreshed, and the spent one as old as a thief's: past the ten seconds. */
async function spent(p: Pair) {
  const r = await refresh(p.client, p.refresh)
  assert.equal(r.status, 200)
  await db`update oauth_refresh_spent set spent_at = now() - interval '5 minutes' where grant_id = ${p.grant}`
  return (await r.json()) as { access_token: string; refresh_token: string }
}

/** Every live token of a connection past its end, as ninety days leave it. */
const runOut = (grant: string, ago = '1 hour') =>
  db`update api_token set expires_at = now() - interval '80 days', refresh_expires_at = now() - ${ago}::interval
     where oauth_grant = ${grant} and revoked_at is null`

/** Watched since long ago: a connection made after the migration. */
const watched = (grant: string) => db`update oauth_agent_grant set watched_from = now() - interval '100 days' where id = ${grant}`

/** A connection nobody has used for that many days, its tokens as live as they were. */
async function idle(grant: string, days: number) {
  await db`update oauth_agent_grant set created_at = now() - make_interval(days => ${days}) where id = ${grant}`
  await db`update api_token set created_at = now() - make_interval(days => ${days}),
             last_used_at = case when last_used_at is null then null else now() - make_interval(days => ${days}) end
           where oauth_grant = ${grant}`
}

/** The agent's own token, last used that many days ago. */
const ownUsed = (agent: string, days: number) =>
  db`update api_token set last_used_at = now() - make_interval(days => ${days}) where actor_id = ${agent} and oauth_grant is null`

/** Ended by the server for a replay. */
async function replayed(p: Pair) {
  await spent(p)
  assert.equal((await refresh(p.client, p.refresh)).status, 400)
  assert.equal((await ended(p.grant)).why, 'reused')
}

/** The worker's passes, one file at a time over a queue every test shares. */
const tell = () => alone('agent-gone', tellAgentsGone)
const expire = () => alone('agent-gone', expireAgentConnections)

const notes = (agent: string) => db<{ actor_id: string; workspace_id: string; kind: string; what: string; object_type: string }[]>`
  select actor_id, workspace_id, kind, what, object_type from notification
  where reason = 'agent_disconnected' and object_id = ${agent}`

const ended = async (grant: string) => {
  const [g] = await db<{ why: string | null; told: boolean }[]>`
    select ended_why as why, told_at is not null as told from oauth_agent_grant where id = ${grant}`
  return g!
}

const onPage = async (token: string, agent: string) => {
  const rows = (await send('GET', '/api/agents', token)).body.agents as { actor_id: string; disconnected?: { why: string; at: string } }[]
  return rows.find((a) => a.actor_id === agent)?.disconnected
}

test('a spent refresh presented again: one note, the page says why, and nothing of the token', async () => {
  const { boss, agent, pair } = await connected()
  const two = await spent(pair)
  assert.equal((await refresh(pair.client, pair.refresh)).status, 400)
  await tell()
  const [note, ...more] = await notes(agent)
  assert.equal(more.length, 0)
  assert.equal(note?.actor_id, boss.ctx.actorId)
  assert.equal(note?.workspace_id, boss.workspaceId)
  assert.equal(note?.kind, 'reused')
  assert.equal(note?.what, 'Routine disconnected: its sign-in was used twice, so Tuff ended it to be safe. Connect it again.')

  const said = await onPage(boss.token, agent)
  assert.deepEqual(Object.keys(said!).sort(), ['at', 'why'])
  assert.equal(said!.why, 'reused')

  // In the bell, counted, about the agent; pushed, opening its page; no secret anywhere.
  const bell = await send('GET', '/api/inbox', boss.token)
  assert.equal((bell.body.unread as Record<string, string>).agent_disconnected, '1')
  const row = Object.values(bell.body)
    .filter(Array.isArray)
    .flat()
    .find((n: { reason?: string }) => n.reason === 'agent_disconnected') as { object_id: string } | undefined
  assert.equal(row?.object_id, agent)
  const push = await about({
    id: uuidv7(),
    workspace_id: boss.workspaceId,
    actor_id: boss.ctx.actorId,
    reason: 'agent_disconnected',
    object_type: 'actor',
    object_id: agent,
    what: note!.what,
  })
  assert.equal(push?.title, 'Agent disconnected')
  assert.equal(push?.body, note!.what)
  assert.ok(push?.url.endsWith(`/members/${agent}`))
  const told = JSON.stringify([row, note, said, push])
  for (const secret of [pair.grant, pair.client, pair.refresh, pair.access, two.refresh_token, two.access_token]) {
    assert.ok(!told.includes(secret))
  }
})

test('two replays at once, more after, and two workers at once: one note', async () => {
  const { agent, pair } = await connected()
  await spent(pair)
  const all = await Promise.all(Array.from({ length: 6 }, () => refresh(pair.client, pair.refresh)))
  assert.ok(all.every((r) => r.status === 400))
  await alone('agent-gone', () => Promise.all([tellAgentsGone(), tellAgentsGone(), tellAgentsGone()]))
  assert.equal((await notes(agent)).length, 1)
  for (let i = 0; i < 5; i++) await refresh(pair.client, pair.refresh)
  await tell()
  assert.equal((await notes(agent)).length, 1)
})

test('the database holds it to one: the same end told twice at once writes one', async () => {
  const { agent, pair } = await connected()
  await spent(pair)
  await refresh(pair.client, pair.refresh)
  const once = () =>
    asWorker(async (tx) => {
      const [r] = await tx<{ ok: boolean }[]>`select oauth_agent_ended_tell(${pair.grant}, ${uuidv7()}, 'Said') as ok`
      return r!.ok
    })
  const said = await alone('agent-gone', () => Promise.all([once(), once(), once(), once()]))
  assert.ok(said.filter(Boolean).length <= 1)
  assert.equal((await notes(agent)).length, 1)
})

test('an ordinary refresh, and a retry within ten seconds, are no disconnection', async () => {
  const { boss, agent, pair } = await connected()
  const next = (await (await refresh(pair.client, pair.refresh)).json()) as { access_token: string }
  assert.equal((await refresh(pair.client, pair.refresh)).status, 400)
  await expire()
  await tell()
  assert.deepEqual(await ended(pair.grant), { why: null, told: false })
  assert.equal((await notes(agent)).length, 0)
  assert.equal(await onPage(boss.token, agent), undefined)
  assert.equal((await send('GET', '/api/me', next.access_token)).status, 200)
})

test('ended by hand — the connection, a new token, the agent — says nothing, a replay after it included', async () => {
  const one = await connected()
  await spent(one.pair)
  assert.equal((await send('DELETE', `/api/agents/${one.agent}/connections/${one.pair.grant}`, one.boss.token)).status, 200)
  const two = await connected()
  await spent(two.pair)
  assert.equal((await send('POST', `/api/agents/${two.agent}/token`, two.boss.token)).status, 201)
  const three = await connected()
  await spent(three.pair)
  assert.equal((await send('DELETE', `/api/agents/${three.agent}`, three.boss.token)).status, 200)
  for (const x of [one, two, three]) {
    await refresh(x.pair.client, x.pair.refresh)
    await watched(x.pair.grant)
    await runOut(x.pair.grant)
  }
  await expire()
  await tell()
  for (const x of [one, two, three]) {
    assert.deepEqual(await ended(x.pair.grant), { why: null, told: false })
    assert.equal((await notes(x.agent)).length, 0)
    assert.equal(await onPage(x.boss.token, x.agent), undefined)
  }
})

test('the owner ending a member’s agent’s connection sends neither of them anything', async () => {
  const boss = await makeOwner()
  const project = await makeProject(boss.ctx, boss.workspaceId, 'Shared')
  const member = await addPerson(boss.ctx, boss.workspaceId, 'member', [project])
  await db`update membership set may_connect_agents = true where actor_id = ${member.actorId} and workspace_id = ${boss.workspaceId}`
  const token = (await startSession(member.actorId, boss.workspaceId, {}, null)).access_token
  const made = await send('POST', '/api/agents', token, { name: 'Theirs', project_ids: [project], reach: 'mcp' })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const agent = made.body.agent_id as string
  const first = await connect(token, agent)
  assert.equal((await send('DELETE', `/api/agents/${agent}/connections/${first.grant}`, boss.token)).status, 200)
  await tell()
  assert.equal((await notes(agent)).length, 0)

  // Ended by the server, it is the member's alone to hear, not the owner's.
  const second = await connect(token, agent)
  await spent(second)
  await refresh(second.client, second.refresh)
  await tell()
  assert.deepEqual(
    (await notes(agent)).map((n) => n.actor_id),
    [member.actorId],
  )
})

test('ninety days unused: noticed by the worker, told once', async () => {
  const { boss, agent, pair } = await connected()
  await watched(pair.grant)
  await runOut(pair.grant)
  await expire()
  await expire()
  await tell()
  await tell()
  assert.deepEqual(
    (await notes(agent)).map((n) => n.kind),
    ['expired'],
  )
  assert.equal((await onPage(boss.token, agent))?.why, 'expired')
})

test('one that ran out before this shipped is never news, replayed or not', async () => {
  const { boss, agent, pair } = await connected()
  await spent(pair)
  await runOut(pair.grant, '10 days') // before `watched_from`, which is now
  await expire()
  await refresh(pair.client, pair.refresh)
  await tell()
  assert.equal((await ended(pair.grant)).why, null)
  assert.equal((await notes(agent)).length, 0)
  assert.equal(await onPage(boss.token, agent), undefined)
})

test('one just past its end is left for a refresh taken in the last moment', async () => {
  const { pair } = await connected()
  await watched(pair.grant)
  await runOut(pair.grant, '1 minute')
  await expire()
  assert.equal((await ended(pair.grant)).why, null)
})

test('an agent with another connection, or its own token in use, is not disconnected', async () => {
  const one = await connected()
  const other = await connect(one.boss.token, one.agent)
  await spent(one.pair)
  await refresh(one.pair.client, one.pair.refresh)
  await tell()
  // Not settled: it waits while the other is a way in.
  assert.deepEqual(await ended(one.pair.grant), { why: 'reused', told: false })
  assert.equal((await notes(one.agent)).length, 0)
  assert.equal(await onPage(one.boss.token, one.agent), undefined)
  // The other ended by hand later does not bring the old end back.
  assert.equal((await send('DELETE', `/api/agents/${one.agent}/connections/${other.grant}`, one.boss.token)).status, 200)
  await tell()
  assert.deepEqual(await ended(one.pair.grant), { why: 'reused', told: true })
  assert.equal((await notes(one.agent)).length, 0)
  assert.equal(await onPage(one.boss.token, one.agent), undefined)

  const two = await connected()
  assert.equal((await send('GET', '/api/me', two.own)).status, 200)
  const [used] = await db<{ n: number }[]>`
    select count(*)::int as n from api_token where actor_id = ${two.agent} and oauth_grant is null and last_used_at is not null`
  assert.equal(used!.n, 1)
  await spent(two.pair)
  await refresh(two.pair.client, two.pair.refresh)
  await tell()
  assert.equal((await notes(two.agent)).length, 0)
  assert.equal(await onPage(two.boss.token, two.agent), undefined)
})

test('another connection between two tokens of a refresh is a way in', async () => {
  const { boss, agent, pair } = await connected()
  const other = await connect(boss.token, agent)
  await spent(pair)
  await refresh(pair.client, pair.refresh)
  // Spent, and its next pair not written yet.
  await db`update api_token set revoked_at = now(), refresh_hash = null where oauth_grant = ${other.grant}`
  await db`insert into oauth_refresh_spent (hash, grant_id) values (${randomBytes(16).toString('hex')}, ${other.grant})`
  assert.equal(await onPage(boss.token, agent), undefined)
  await tell()
  assert.equal((await notes(agent)).length, 0)
})

test('an old connection nobody uses, and an own token used once, do not hide a real end', async () => {
  const one = await connected()
  const next = await connect(one.boss.token, one.agent)
  await idle(one.pair.grant, 40)
  await ownUsed(one.agent, 40)
  await replayed(next)
  assert.equal((await onPage(one.boss.token, one.agent))?.why, 'reused')
  await tell()
  assert.deepEqual(
    (await notes(one.agent)).map((n) => n.kind),
    ['reused'],
  )
  // The old one running out afterwards is no news, and changes no reason.
  await watched(one.pair.grant)
  await runOut(one.pair.grant)
  await expire()
  await tell()
  assert.deepEqual(await ended(one.pair.grant), { why: 'expired', told: true })
  assert.equal((await notes(one.agent)).length, 1)
  assert.equal((await onPage(one.boss.token, one.agent))?.why, 'reused')
})

test('used within thirty days, another way in holds the note; idle past them, it is told with its own reason', async () => {
  for (const other of ['connection', 'own token'] as const) {
    const { boss, agent, pair } = await connected()
    const next = await connect(boss.token, agent)
    const last = async (days: number) => {
      await idle(pair.grant, other === 'connection' ? days : 60)
      if (other === 'own token') await ownUsed(agent, days)
    }
    await last(29)
    await replayed(next)
    await tell()
    assert.deepEqual(await ended(next.grant), { why: 'reused', told: false }, other)
    assert.equal((await notes(agent)).length, 0, other)
    assert.equal(await onPage(boss.token, agent), undefined, other)
    await last(31)
    assert.equal((await onPage(boss.token, agent))?.why, 'reused', other)
    await tell()
    await tell()
    assert.deepEqual(
      (await notes(agent)).map((n) => n.kind),
      ['reused'],
      other,
    )
  }
})

test('moved to its own token long before, the old connection’s end is not told, however quiet the agent goes', async () => {
  const { boss, agent, pair } = await connected()
  await idle(pair.grant, 125)
  await watched(pair.grant)
  await runOut(pair.grant, '35 days')
  await ownUsed(agent, 40) // before that end, and fifty days after the connection was last used
  await expire()
  assert.equal((await ended(pair.grant)).why, 'expired')
  assert.equal(await onPage(boss.token, agent), undefined)
  await tell()
  assert.deepEqual(await ended(pair.grant), { why: 'expired', told: true })
  assert.equal((await notes(agent)).length, 0)
})

test('used after the end, the other way in is the later word: never told, not even when it goes quiet', async () => {
  const { boss, agent, pair } = await connected()
  const next = await connect(boss.token, agent)
  await replayed(next)
  await db`update oauth_agent_grant set ended_at = now() - interval '50 days' where id = ${next.grant}`
  await idle(next.grant, 50)
  assert.equal((await send('GET', '/api/me', pair.access)).status, 200)
  await tell()
  assert.deepEqual(await ended(next.grant), { why: 'reused', told: true })
  await idle(pair.grant, 40)
  await tell()
  assert.equal((await notes(agent)).length, 0)
  assert.equal(await onPage(boss.token, agent), undefined)
})

test('an agent at work is never disconnected: a request, or a refresh alone, is use', async () => {
  const { boss, agent, pair } = await connected()
  const next = await connect(boss.token, agent)
  // Old, and used today by a request.
  await idle(pair.grant, 80)
  assert.equal((await send('GET', '/api/me', pair.access)).status, 200)
  await idle(next.grant, 85)
  await watched(next.grant)
  await runOut(next.grant)
  await expire()
  await tell()
  assert.equal((await notes(agent)).length, 0)
  assert.equal(await onPage(boss.token, agent), undefined)
  // Old again, and only refreshed.
  await idle(pair.grant, 80)
  assert.equal((await refresh(pair.client, pair.refresh)).status, 200)
  await db`update oauth_refresh_spent set spent_at = now() - interval '5 minutes' where grant_id = ${pair.grant}`
  await db`update oauth_agent_grant set told_at = null where id = ${next.grant}`
  await tell()
  assert.equal((await notes(agent)).length, 0)
  assert.equal(await onPage(boss.token, agent), undefined)
})

test('replaced by a newer connection, the old one running out unused is not told, in use or already ended', async () => {
  const { boss, agent, pair } = await connected()
  await idle(pair.grant, 89)
  const next = await connect(boss.token, agent)
  await watched(pair.grant)
  await runOut(pair.grant)
  await expire()
  await tell()
  assert.deepEqual(await ended(pair.grant), { why: 'expired', told: true })
  // The newer one goes quiet, still live: nothing yet, and never the old reason.
  await idle(next.grant, 60)
  await tell()
  assert.equal((await notes(agent)).length, 0)
  assert.equal(await onPage(boss.token, agent), undefined)
  // It runs out itself: that is the news, once.
  await watched(next.grant)
  await runOut(next.grant)
  await expire()
  await tell()
  assert.deepEqual(
    (await notes(agent)).map((n) => n.kind),
    ['expired'],
  )
  assert.ok(!(await notes(agent))[0]!.what.includes('for 90 days'))
})

test('a newer connection tried and left does not silence the one the agent worked through', async () => {
  const { boss, agent, pair } = await connected()
  const tried = await connect(boss.token, agent)
  await idle(tried.grant, 95)
  await idle(pair.grant, 90)
  for (const g of [tried.grant, pair.grant]) await watched(g)
  await runOut(tried.grant, '5 days')
  await runOut(pair.grant)
  await expire()
  await tell()
  assert.equal((await notes(agent)).length, 1)
  assert.equal((await onPage(boss.token, agent))?.why, 'expired')
})

test('two connections ended in one instant are one note', async () => {
  const { boss, agent, pair } = await connected()
  const next = await connect(boss.token, agent)
  await db`update oauth_agent_grant set ended_at = now(), ended_why = 'reused' where agent_id = ${agent}`
  await db`update api_token set revoked_at = now() where actor_id = ${agent} and oauth_grant is not null`
  await alone('agent-gone', () => Promise.all([tellAgentsGone(), tellAgentsGone()]))
  assert.equal((await notes(agent)).length, 1)
  assert.ok((await ended(pair.grant)).told && (await ended(next.grant)).told)
  assert.equal((await onPage(boss.token, agent))?.why, 'reused')
})

test('its own token, in use past that end and then run out, does not bring the old reason back', async () => {
  const { boss, agent, own, pair } = await connected()
  await spent(pair)
  await refresh(pair.client, pair.refresh)
  await db`update oauth_agent_grant set ended_at = now() - interval '200 days' where id = ${pair.grant}`
  assert.equal((await onPage(boss.token, agent))?.why, 'reused')
  assert.equal((await send('GET', '/api/me', own)).status, 200)
  assert.equal(await onPage(boss.token, agent), undefined)
  // Its year is up. What ended is the token, not the connection of spring.
  await db`update api_token set expires_at = now() - interval '1 day' where actor_id = ${agent} and oauth_grant is null`
  assert.equal(await onPage(boss.token, agent), undefined)
})

test('a token already over, revoked later with the others, does not hide the end', async () => {
  const { boss, project, agent, pair } = await connected()
  await watched(pair.grant)
  await runOut(pair.grant, '2 days')
  await expire()
  const later = await connect(boss.token, agent)
  await spent(later)
  await refresh(later.client, later.refresh)
  assert.equal((await onPage(boss.token, agent))?.why, 'reused')
  // Handed to somebody else, which revokes what is left of the first.
  const other = await addPerson(boss.ctx, boss.workspaceId, 'member', [project])
  await db`update agent set created_by = ${other.actorId} where actor_id = ${agent}`
  assert.equal((await onPage(boss.token, agent))?.why, 'reused')
})

test('two refreshes at once leave one live pair, and the first connection’s spent token does not touch the next', async () => {
  const { boss, agent, pair } = await connected()
  const both = await Promise.all([refresh(pair.client, pair.refresh), refresh(pair.client, pair.refresh)])
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 400])
  assert.deepEqual(await ended(pair.grant), { why: null, told: false })

  // Another client presenting the spent one ends nothing either.
  await db`update oauth_refresh_spent set spent_at = now() - interval '5 minutes' where grant_id = ${pair.grant}`
  const again = await connect(boss.token, agent)
  assert.equal((await refresh(again.client, pair.refresh)).status, 400)
  assert.equal((await ended(pair.grant)).why, null)
  // Its own does, once; and as often as it is presented, never the next.
  for (let i = 0; i < 3; i++) assert.equal((await refresh(pair.client, pair.refresh)).status, 400)
  assert.equal((await ended(pair.grant)).why, 'reused')
  assert.equal((await ended(again.grant)).why, null)
  assert.equal((await send('GET', '/api/me', again.access)).status, 200)
  await tell()
  assert.equal((await notes(agent)).length, 0)
})

test('connected again, the line goes; ended again, there is one note more', async () => {
  const { boss, agent, pair } = await connected()
  await spent(pair)
  await refresh(pair.client, pair.refresh)
  await tell()
  assert.ok(await onPage(boss.token, agent))
  const again = await connect(boss.token, agent)
  assert.equal(await onPage(boss.token, agent), undefined)
  await spent(again)
  await refresh(again.client, again.refresh)
  await tell()
  assert.equal((await notes(agent)).length, 2)
  assert.equal((await onPage(boss.token, agent))?.why, 'reused')
})

test('whoever connected it is out of the workspace: nobody is told', async () => {
  const boss = await makeOwner()
  const project = await makeProject(boss.ctx, boss.workspaceId, 'Shared')
  const member = await addPerson(boss.ctx, boss.workspaceId, 'member', [project])
  await db`update membership set may_connect_agents = true where actor_id = ${member.actorId} and workspace_id = ${boss.workspaceId}`
  const token = (await startSession(member.actorId, boss.workspaceId, {}, null)).access_token
  const made = await send('POST', '/api/agents', token, { name: 'Left', project_ids: [project], reach: 'mcp' })
  const agent = made.body.agent_id as string
  const pair = await connect(token, agent)
  await spent(pair)
  await refresh(pair.client, pair.refresh)
  // Ended, and gone before the worker came.
  await db`update membership set deleted_at = now() where actor_id = ${member.actorId} and workspace_id = ${boss.workspaceId}`
  await tell()
  assert.deepEqual(await ended(pair.grant), { why: 'reused', told: true })
  assert.equal((await notes(agent)).length, 0)

  // And the function itself says no, whatever its caller thought.
  await db`update oauth_agent_grant set told_at = null where id = ${pair.grant}`
  const wrote = await alone('agent-gone', () =>
    asWorker(async (tx) => {
      const [r] = await tx<{ ok: boolean }[]>`select oauth_agent_ended_tell(${pair.grant}, ${uuidv7()}, 'Said') as ok`
      return r!.ok
    }),
  )
  assert.equal(wrote, false)
  assert.equal((await notes(agent)).length, 0)
})

test('the linker’s rights gone: the connection ends as unlinked, and nobody is told', async () => {
  const { boss, project, agent, pair } = await connected()
  const other = await addPerson(boss.ctx, boss.workspaceId, 'member', [project])
  await db`update agent set created_by = ${other.actorId} where actor_id = ${agent}`
  assert.equal((await ended(pair.grant)).why, 'unlinked')
  await tell()
  assert.equal((await notes(agent)).length, 0)
  assert.equal((await onPage(boss.token, agent))?.why, 'unlinked')
})

test('a refresh spent and then refused, its linker no longer let in, ends the connection', async () => {
  const { boss, agent, pair } = await connected()
  await db`update membership set joined_at = null where actor_id = ${boss.ctx.actorId} and workspace_id = ${boss.workspaceId}`
  assert.equal((await refresh(pair.client, pair.refresh)).status, 400)
  assert.equal((await ended(pair.grant)).why, 'unlinked')
  await tell()
  assert.equal((await notes(agent)).length, 0)
})

test('another workspace sees nothing, on its page or through the function', async () => {
  const { boss, agent, pair } = await connected()
  await spent(pair)
  await refresh(pair.client, pair.refresh)
  const stranger = await makeOwner()
  assert.equal(await onPage(stranger.token, agent), undefined)
  const read = (actor: string, ws: string) =>
    withActor(actor, ws, (tx) => tx<{ agent_id: string }[]>`select agent_id from agents_disconnected()`)
  assert.equal((await read(boss.ctx.actorId, boss.workspaceId)).length, 1)
  assert.equal((await read(stranger.ctx.actorId, stranger.workspaceId)).length, 0)
  // Naming a workspace one is not in is no way in.
  assert.equal((await read(stranger.ctx.actorId, boss.workspaceId)).length, 0)
})

test('who may run what, and that the columns are nobody’s to read', async () => {
  const may = async (role: string, fn: string) => {
    const [r] = await db<{ ok: boolean }[]>`select has_function_privilege(${role}, ${fn}, 'execute') as ok`
    return r!.ok
  }
  const want: Record<string, string[]> = {
    'oauth_agent_grant_end(uuid,timestamptz,text)': [],
    'agent_way_in(uuid,uuid)': [],
    'agent_ended_connection(uuid,uuid)': [],
    'oauth_agent_grant_lost(uuid)': ['tracker_auth'],
    'oauth_agent_grants_expire()': ['tracker_worker'],
    'oauth_agent_ended_due(int)': ['tracker_worker'],
    'oauth_agent_ended_tell(uuid,uuid,text)': ['tracker_worker'],
    'agents_disconnected()': ['tracker_app'],
    'oauth_refresh_take(text,uuid)': ['tracker_auth'],
  }
  for (const [fn, roles] of Object.entries(want)) {
    for (const role of ['tracker_app', 'tracker_worker', 'tracker_auth']) {
      // The sign-in role is a member of the application's, and has what it has.
      const expected = roles.includes(role) || (role === 'tracker_auth' && roles.includes('tracker_app'))
      assert.equal(await may(role, fn), expected, `${role} ${fn}`)
    }
  }
  for (const role of ['tracker_app', 'tracker_worker', 'tracker_auth']) {
    const [r] = await db<{ ok: boolean }[]>`select has_table_privilege(${role}, 'oauth_agent_grant', 'select') as ok`
    assert.equal(r!.ok, false, role)
  }
})

test('a connection with a live token cannot be called lost', async () => {
  const { pair } = await connected()
  await db`select oauth_agent_grant_lost(${pair.grant})`
  assert.equal((await ended(pair.grant)).why, null)
  await db`update api_token set revoked_at = now() where oauth_grant = ${pair.grant}`
  await db`select oauth_agent_grant_lost(${pair.grant})`
  assert.equal((await ended(pair.grant)).why, 'unlinked')
})

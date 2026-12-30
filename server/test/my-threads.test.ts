import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { closeDb, withActor, uuidv7, makeOwner, addPerson, makeProject, bearerFor, asTableOwner, inWorkspace } from './helpers.js'
import { app } from '../src/http/routes.js'
import { closeRealtime, subscribe, type Event } from '../src/realtime.js'
import { issueApiToken } from '../src/auth/flows.js'

/*
 * My threads in one list: whose
 * thread is whose, what is unread, unfollowing, and what somebody who may
 * not see a room is told about its threads, which is nothing.
 */

after(async () => {
  await closeRealtime()
  await closeDb()
})

/** A moment after everything. */
const LATER = '2199-01-01T00:00:00Z'

const doc = (t: string, ...named: string[]) => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [{ type: 'text', text: t }, ...named.map((id) => ({ type: 'mention', attrs: { id, label: 'Somebody' } }))],
    },
  ],
})

async function call<T = Record<string, unknown>>(
  token: string,
  path: string,
  method = 'GET',
  body?: unknown,
): Promise<{ status: number; body: T }> {
  const r = await app.request(`/api${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as T }
}

type Thread = {
  id: string
  last_reply_at: string
  conversation_id: string
  unread: number
  head: { body: unknown; replies: unknown }
  latest: { id: string }[]
}
type Page = { threads: Thread[]; next_cursor: string | null; unread: number }
const list = async (token: string, q = '') => {
  const r = await call<Page>(token, `/threads${q}`)
  assert.equal(r.status, 200)
  return r.body
}
const ids = (p: Page) => p.threads.map((t) => t.id)

async function say(token: string, room: string, body: unknown, parent?: string): Promise<string> {
  const id = uuidv7()
  const r = await call(token, `/conversations/${room}/messages`, 'POST', { id, body, ...(parent ? { parent_id: parent } : {}) })
  assert.equal(r.status, 201)
  return id
}

async function setUp() {
  const { ctx, workspaceId, token } = await makeOwner()
  const p = await makeProject(ctx, workspaceId, 'Acme')
  const room = uuidv7()
  await withActor(
    ctx.actorId,
    (tx) => tx`insert into conversation (id, workspace_id, project_id, name) values (${room}, ${workspaceId}, ${p}, 'general')`,
  )
  const lee = await addPerson(ctx, workspaceId, 'member', [p])
  const kim = await addPerson(ctx, workspaceId, 'member', [p])
  return {
    ctx,
    workspaceId,
    token,
    p,
    room,
    lee,
    kim,
    asLee: await bearerFor(lee.actorId, workspaceId),
    asKim: await bearerFor(kim.actorId, workspaceId),
  }
}

test('a thread is in the list of who started it, who wrote in it and who was named in it, and of nobody else', async () => {
  const s = await setUp()
  const dana = await addPerson(s.ctx, s.workspaceId, 'member', [s.p])
  const asDana = await bearerFor(dana.actorId, s.workspaceId)
  const root = await say(s.token, s.room, doc('Friday?'))
  assert.deepEqual(ids(await list(s.token)), [], 'nobody has answered it: not a thread yet')

  const first = await say(s.asLee, s.room, doc('yes', s.kim.actorId), root)
  const mine = await list(s.token)
  assert.deepEqual(ids(mine), [root])
  assert.equal(mine.threads[0]!.unread, 1)
  assert.equal(mine.unread, 1)
  assert.deepEqual(
    mine.threads[0]!.latest.map((m) => m.id),
    [first],
  )
  assert.equal(Number(mine.threads[0]!.head.replies), 1)
  assert.equal(mine.threads[0]!.conversation_id, s.room)

  const lees = await list(s.asLee)
  assert.deepEqual(ids(lees), [root])
  assert.equal(lees.unread, 0, 'their own answer is read')
  assert.equal((await list(s.asKim)).unread, 1, 'named in it')
  assert.deepEqual(ids(await list(asDana)), [], 'on the project, and not in the thread')
})

test('the newest answer is first, pages do not repeat, and the last three answers come with it', async () => {
  const s = await setUp()
  const roots: string[] = []
  for (let i = 0; i < 5; i++) {
    const root = await say(s.token, s.room, doc(`root ${i}`))
    await say(s.asLee, s.room, doc('a'), root)
    roots.push(root)
  }
  for (let i = 0; i < 4; i++) await say(s.asLee, s.room, doc(`more ${i}`), roots[1]!)
  const order = [roots[1]!, roots[4]!, roots[3]!, roots[2]!, roots[0]!]
  const whole = await list(s.token)
  assert.deepEqual(ids(whole), order)
  assert.equal(whole.next_cursor, null)
  assert.equal(whole.threads[0]!.latest.length, 3)
  assert.equal(whole.threads[0]!.unread, 5)

  const got: string[] = []
  let cursor: string | null = null
  do {
    const page: Page = await list(s.token, `?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)
    got.push(...ids(page))
    cursor = page.next_cursor
  } while (cursor)
  assert.deepEqual(got, order)
  assert.equal((await call(s.token, '/threads?cursor=nonsense')).status, 400)
})

test('read, and read all; a token reads and marks nothing', async () => {
  const s = await setUp()
  const a = await say(s.token, s.room, doc('a'))
  const b = await say(s.token, s.room, doc('b'))
  await say(s.asLee, s.room, doc('one'), a)
  await say(s.asLee, s.room, doc('two'), b)
  assert.equal((await list(s.token)).unread, 2)

  const tool = await issueApiToken(s.ctx.actorId, s.workspaceId, 'tool')
  assert.equal((await list(tool)).unread, 2)
  assert.equal((await call(tool, '/threads/read', 'POST', { all: true, up_to: LATER })).status, 200)
  assert.equal((await call<{ unread: number }>(s.token, '/threads/unread')).body.unread, 2)

  assert.equal(
    (
      await call(s.token, '/threads/read', 'POST', {
        threads: [
          { id: a, last_reply_at: (await list(s.token)).threads.find((t) => t.id === a)!.last_reply_at },
          { id: uuidv7(), last_reply_at: LATER },
        ],
      })
    ).status,
    200,
  )
  assert.equal((await list(s.token)).unread, 1)
  /* One's own answer reads the rest of the thread. */
  await say(s.token, s.room, doc('mine'), b)
  assert.equal((await list(s.token)).unread, 0)
  await say(s.asLee, s.room, doc('again'), a)
  await say(s.asLee, s.room, doc('again'), b)
  assert.equal(
    (await call(s.token, '/threads/read', 'POST', { all: true, up_to: (await list(s.token)).threads[0]!.last_reply_at })).status,
    200,
  )
  assert.equal((await list(s.token)).unread, 0)
  for (const no of [{ threads: [] }, { all: true }, { ids: [a] }, { threads: [{ id: a }] }, { all: true, up_to: 'yesterday' }])
    assert.equal((await call(s.token, '/threads/read', 'POST', no)).status, 400, JSON.stringify(no))
})

test('what is read is what was shown: an answer that came since is still new', async () => {
  const s = await setUp()
  const a = await say(s.token, s.room, doc('a'))
  const b = await say(s.token, s.room, doc('b'))
  await say(s.asLee, s.room, doc('one'), a)
  await say(s.asLee, s.room, doc('one'), b)
  const shown = await list(s.token)
  await say(s.asLee, s.room, doc('two'), a)
  await say(s.asLee, s.room, doc('two'), b)

  const at = (id: string) => shown.threads.find((t) => t.id === id)!.last_reply_at
  await call(s.token, '/threads/read', 'POST', { threads: [{ id: a, last_reply_at: at(a) }] })
  assert.equal((await list(s.token)).threads.find((t) => t.id === a)!.unread, 1, 'the second is not read by the first')
  await call(s.token, '/threads/read', 'POST', { all: true, up_to: shown.threads[0]!.last_reply_at })
  assert.deepEqual(
    (await list(s.token)).threads.map((t) => t.unread),
    [1, 1],
  )

  /* From its room, whose messages say the moment to the millisecond. */
  const said = await call<{ messages: { created_at: string }[] }>(s.token, `/conversations/${s.room}/messages?thread=${a}`)
  const last = said.body.messages.at(-1)!.created_at
  await call(s.token, '/threads/read', 'POST', { threads: [{ id: a, last_reply_at: last }] })
  assert.equal((await list(s.token)).threads.find((t) => t.id === a)!.unread, 0)
  /* And never back again, nor past what is there. */
  await call(s.token, '/threads/read', 'POST', { threads: [{ id: a, last_reply_at: at(a) }] })
  assert.equal((await list(s.token)).threads.find((t) => t.id === a)!.unread, 0)
  await call(s.token, '/threads/read', 'POST', { threads: [{ id: a, last_reply_at: LATER }] })
  await say(s.asLee, s.room, doc('three'), a)
  assert.equal((await list(s.token)).threads.find((t) => t.id === a)!.unread, 1, 'a moment ahead reads nothing ahead')
})

test('two answers at once leave one last answer on everybody’s row, whichever is written second', async () => {
  const s = await setUp()
  /* Its head is a webhook's, so the two who answer have no follower in common. */
  const head = uuidv7()
  await asTableOwner()`insert into message (id, workspace_id, conversation_id, author_id, body, said_as)
    values (${head}, ${s.workspaceId}, ${s.room}, ${s.ctx.actorId}, ${asTableOwner().json(doc('deployed') as never)}, 'Build')`
  const one = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} })
  const two = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} })
  const says = (sql: postgres.Sql, who: string, at: string) => sql`
    insert into message (id, workspace_id, conversation_id, author_id, parent_id, body, created_at)
    values (${uuidv7()}, ${s.workspaceId}, ${s.room}, ${who}, ${head}, ${sql.json(doc('answer') as never)}, ${at}::text::timestamptz)`
  try {
    const early = '2026-05-01T10:00:00.000001Z'
    const late = '2026-05-01T10:00:00.000002Z'
    /* The later answer first, and not committed when the earlier one is written. */
    await one`begin`
    await says(one, s.lee.actorId, late)
    await two`begin`
    const waits = says(two, s.kim.actorId, early).then(() => two`commit`)
    let through = false
    void waits.then(() => (through = true))
    await new Promise((r) => setTimeout(r, 200))
    assert.equal(through, false, 'one answer to a thread at a time')
    await one`commit`
    await waits
    const rows = await asTableOwner()<{ actor_id: string; at: string; unread: boolean }[]>`
      select actor_id, to_char(last_reply_at at time zone 'UTC', 'US') as at, last_reply_at > read_at as unread
      from thread_follow where head_id = ${head}`
    assert.deepEqual(new Set(rows.map((r) => r.actor_id)), new Set([s.lee.actorId, s.kim.actorId]))
    assert.deepEqual(new Set(rows.map((r) => r.at)), new Set(['000002']), 'the last answer, on both')
    /* Lee's answer was the last and Kim has not read it. */
    assert.equal(rows.find((r) => r.actor_id === s.lee.actorId)!.unread, false)
    assert.equal(rows.find((r) => r.actor_id === s.kim.actorId)!.unread, true)
    await call(s.asKim, '/threads/read', 'POST', { all: true, up_to: LATER })
    assert.equal((await list(s.asKim)).unread, 0)
  } finally {
    await one.end()
    await two.end()
  }
})

test('an unfollowed thread leaves the list and the inbox, stays out, and comes back when followed, written in or named in', async () => {
  const s = await setUp()
  const root = await say(s.token, s.room, doc('Friday?'))
  await say(s.asLee, s.room, doc('one'), root)
  const notes = () =>
    withActor(
      s.ctx.actorId,
      (tx) =>
        tx`select reason from notification where actor_id = ${s.ctx.actorId} and object_id = ${s.room} and deleted_at is null and read_at is null`,
    )
  assert.equal((await notes()).filter((n) => n.reason === 'replied').length, 1)
  await withActor(s.ctx.actorId, (tx) => tx`update notification set read_at = now() where actor_id = ${s.ctx.actorId}`)

  assert.equal((await call(s.token, `/messages/${root}/subscription`, 'DELETE')).status, 200)
  assert.equal((await call(s.token, `/messages/${root}/subscription`, 'DELETE')).status, 200, 'twice is once')
  await say(s.asLee, s.room, doc('two'), root)
  assert.deepEqual(ids(await list(s.token)), [])
  assert.equal((await list(s.token)).unread, 0)
  assert.equal((await notes()).length, 0, 'nobody told them')

  assert.equal((await call(s.token, `/messages/${root}/subscription`, 'POST')).status, 200)
  assert.deepEqual(ids(await list(s.token)), [root])

  await call(s.token, `/messages/${root}/subscription`, 'DELETE')
  await say(s.asLee, s.room, doc('look', s.ctx.actorId), root)
  const back = await list(s.token)
  assert.deepEqual(ids(back), [root], 'named in it')
  assert.equal(back.threads[0]!.unread, 1, 'and only what called them is new')

  await call(s.token, `/messages/${root}/subscription`, 'DELETE')
  await say(s.token, s.room, doc('done'), root)
  assert.deepEqual(ids(await list(s.token)), [root], 'wrote in it')
})

test('a deleted answer is not a thread’s last, and a thread with none left is not in the list', async () => {
  const s = await setUp()
  const a = await say(s.token, s.room, doc('a'))
  const b = await say(s.token, s.room, doc('b'))
  await say(s.asLee, s.room, doc('one'), a)
  await say(s.asLee, s.room, doc('two'), b)
  const late = await say(s.asLee, s.room, doc('three'), a)
  assert.deepEqual(ids(await list(s.token)), [a, b])
  assert.equal((await call(s.asLee, `/messages/${late}`, 'DELETE')).status, 200)
  assert.deepEqual(ids(await list(s.token)), [b, a])
  const only = (await list(s.token)).threads.find((t) => t.id === b)!.latest[0]!.id
  assert.equal((await call(s.asLee, `/messages/${only}`, 'DELETE')).status, 200)
  const left = await list(s.token)
  assert.deepEqual(ids(left), [a])
  assert.equal(left.unread, 1)
})

test('a room somebody was taken out of gives no threads, no count and no word on their socket', async () => {
  const s = await setUp()
  const room = uuidv7()
  await withActor(s.ctx.actorId, async (tx) => {
    await tx`insert into conversation (id, workspace_id, project_id, name) values (${room}, ${s.workspaceId}, ${s.p}, 'secret')`
    for (const a of [s.ctx.actorId, s.lee.actorId])
      await tx`insert into conversation_member (id, workspace_id, conversation_id, actor_id, joined_at) values (${uuidv7()}, ${s.workspaceId}, ${room}, ${a}, now())`
  })
  const root = await say(s.asLee, room, doc('the price'))
  await say(s.token, room, doc('agreed', s.kim.actorId), root)
  assert.deepEqual(ids(await list(s.asLee)), [root])
  assert.deepEqual(ids(await list(s.asKim)), [], 'named in a room they are not in')
  assert.equal((await call(s.asKim, `/messages/${root}/subscription`, 'POST')).status, 404)

  assert.equal((await call(s.token, `/conversations/${room}/members`, 'PUT', { member_ids: [s.ctx.actorId] })).status, 200)
  const heard: Event[] = []
  const stop = await subscribe(`actor:${s.lee.actorId}`, (e) => heard.push(e))
  await say(s.token, room, doc('and lower'), root)
  await new Promise((r) => setTimeout(r, 300))
  await stop()
  assert.deepEqual(
    heard.filter((e) => e.kind === 'thread'),
    [],
  )
  const lees = await list(s.asLee)
  assert.deepEqual(ids(lees), [])
  assert.equal(lees.unread, 0)
  assert.equal((await call<{ unread: number }>(s.asLee, '/threads/unread')).body.unread, 0)
})

test('somebody removed from the workspace, and another workspace, get nothing — and nobody writes a row for somebody else', async () => {
  const s = await setUp()
  const other = await makeOwner()
  const root = await say(s.asLee, s.room, doc('hello'))
  await say(s.token, s.room, doc('hi', other.ctx.actorId), root)
  assert.deepEqual(ids(await list(other.token)), [], 'an id from another company named in it')
  assert.equal((await call(other.token, `/messages/${root}/subscription`, 'POST')).status, 404)
  const rows = await asTableOwner()`select actor_id from thread_follow where head_id = ${root}`
  assert.ok(!rows.some((r) => r.actor_id === other.ctx.actorId), 'and no row of theirs')

  await inWorkspace(s.ctx.actorId, s.workspaceId, async (tx) => {
    await assert.rejects(
      tx.savepoint(
        (sp) => sp`
        insert into thread_follow (workspace_id, head_id, actor_id, conversation_id) values (${s.workspaceId}, ${root}, ${s.kim.actorId}, ${s.room})`,
      ),
      /row-level security/,
    )
    await assert.rejects(
      tx.savepoint((sp) => sp`update thread_follow set last_reply_at = now() where head_id = ${root}`),
      /permission denied/,
    )
    const others = await tx`select 1 from thread_follow where actor_id <> ${s.ctx.actorId}`
    assert.equal(others.length, 0, 'whose threads somebody follows is theirs alone')
  })

  await asTableOwner()`update membership set deleted_at = now() where workspace_id = ${s.workspaceId} and actor_id = ${s.lee.actorId}`
  const gone = await call<Page>(s.asLee, '/threads')
  assert.ok(gone.status !== 200 || gone.body.threads.length === 0)
  const seen = await inWorkspace(s.lee.actorId, s.workspaceId, (tx) => tx`select 1 from thread_follow`)
  assert.equal(seen.length, 0)
})

test('everybody whose thread it is hears of an answer, the writer’s other windows too', async () => {
  const s = await setUp()
  const root = await say(s.token, s.room, doc('hello'))
  const heard: string[] = []
  const stops = await Promise.all(
    [s.ctx.actorId, s.lee.actorId, s.kim.actorId].map((a) =>
      subscribe(`actor:${a}`, (e) => {
        if (e.kind === 'thread') heard.push(a)
      }),
    ),
  )
  await say(s.asLee, s.room, doc('hi'), root)
  for (let i = 0; i < 40 && heard.length < 2; i++) await new Promise((r) => setTimeout(r, 50))
  for (const stop of stops) await stop()
  assert.deepEqual(new Set(heard), new Set([s.ctx.actorId, s.lee.actorId]))
})

/** A task, an announcement and a comment kept at the head, migration 551. */
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { PostPage, TaskRead } from '@tracker/shared-schema'
import { issueApiToken, startSession } from '../src/auth/flows.js'
import { withActor } from '../src/db.js'
import { app } from '../src/http/routes.js'
import { closeRealtime } from '../src/realtime.js'
import { addPerson, asTableOwner, closeDb, makeOwner } from './helpers.js'

after(async () => {
  await closeRealtime()
  await closeDb()
})

type Body = Record<string, any>
async function send(method: string, path: string, token: string, body?: unknown) {
  const r = await app.request(path, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Body }
}
const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })

async function board() {
  const boss = await makeOwner()
  const site = (await send('POST', '/api/projects', boss.token, { name: 'Site' })).body.id as string
  const lists = (await send('GET', `/api/projects/${site}/lists`, boss.token)).body.lists as {
    id: string
    name: string
    finishes: boolean
  }[]
  const todo = lists.find((l) => l.name === 'Todo') ?? lists.find((l) => !l.finishes)!
  const doing = lists.find((l) => l.name === 'In Progress') ?? lists.filter((l) => !l.finishes)[1]!
  const make = async (title: string, more: Body = {}) => {
    const r = await send('POST', `/api/projects/${site}/tasks`, boss.token, { title, list_id: todo.id, ...more })
    assert.equal(r.status, 201, JSON.stringify(r.body))
    return r.body.id as string
  }
  const order = async (list = todo.id) =>
    ((await send('GET', `/api/projects/${site}/tasks?list=${list}`, boss.token)).body.tasks as Body[]).map(
      (t) => `${t.title}${t.pinned_at ? '*' : ''}`,
    )
  const pin = async (id: string, pinned = true, token = boss.token) => (await send('PUT', `/api/tasks/${id}/pin`, token, { pinned })).status
  const change = (id: string, d: Body) => send('PATCH', `/api/tasks/${id}`, boss.token, d)
  return { boss, site, todo, doing, make, order, pin, change }
}

test('a pinned task heads its list whatever is made, moved or copied there after it', async () => {
  const { boss, site, todo, make, order, pin, change } = await board()
  const [a, b, c] = [await make('A'), await make('B'), await make('C')]
  assert.deepEqual(await order(), ['C', 'B', 'A'])
  assert.equal(await pin(a!), 200)
  assert.equal(await pin(a!), 200)
  assert.deepEqual(await order(), ['A*', 'C', 'B'])
  assert.equal(await pin(b!), 200)
  assert.deepEqual(await order(), ['B*', 'A*', 'C'], 'the newest pin first')

  await make('D')
  assert.deepEqual(await order(), ['B*', 'A*', 'D', 'C'])
  /* Dropped at the very top, and between the pinned: under them. */
  await change(c!, { after: null })
  assert.deepEqual(await order(), ['B*', 'A*', 'C', 'D'])
  const d = ((await send('GET', `/api/projects/${site}/tasks?list=${todo.id}`, boss.token)).body.tasks as Body[])[3]!.id as string
  await change(d, { after: b })
  assert.deepEqual(await order(), ['B*', 'A*', 'D', 'C'])
  /* A pinned one is carried among the pinned, and no further. */
  await change(b!, { after: a })
  assert.deepEqual(await order(), ['A*', 'B*', 'D', 'C'])
  await change(a!, { after: c })
  assert.deepEqual(await order(), ['B*', 'A*', 'D', 'C'])
  await change(a!, { after: null })
  assert.deepEqual(await order(), ['A*', 'B*', 'D', 'C'])

  assert.equal((await send('POST', `/api/tasks/${a}/duplicate`, boss.token, {})).status, 201)
  const now = await order()
  assert.deepEqual(now.slice(0, 2), ['A*', 'B*'])
  assert.ok(!now[2]!.endsWith('*'))
  /* Let go, it stands at the top of the rest. */
  assert.equal(await pin(a!, false), 200)
  assert.deepEqual((await order()).slice(0, 2), ['B*', 'A'])
})

test('finished or moved it lets go; the finish taken back pins it again where it was', async () => {
  const { doing, make, order, pin, change } = await board()
  const [a, b] = [await make('A'), await make('B')]
  await make('C')
  await pin(a!)
  await pin(b!)
  const done = await change(a!, { completed: true })
  assert.equal(done.body.undo.pinned, true)
  assert.deepEqual(await order(), ['B*', 'C'])
  assert.equal((await change(a!, { completed: false, undo: done.body.undo })).status, 200)
  assert.deepEqual(await order(), ['B*', 'A*', 'C'])
  /* Reopened without the undo it is a task like any other. */
  await change(a!, { completed: true })
  await change(a!, { completed: false })
  assert.ok((await order()).includes('A'))

  const d = await make('D', { list_id: doing.id })
  await pin(d)
  await change(b!, { list_id: doing.id })
  assert.deepEqual(await order(doing.id), ['D*', 'B'])
})

test('a pin keeps the clock, is on no part, and is asked of whoever may change the task', async () => {
  const { boss, make, pin } = await board()
  const a = await make('A')
  const at = async () => (await send('GET', `/api/tasks/${a}`, boss.token)).body.task.updated_at as string
  const was = await at()
  await pin(a)
  assert.equal(await at(), was)
  const part = await make('Part', { parent_id: a, list_id: undefined })
  assert.equal(await pin(part), 400)

  const out = await addPerson(boss.ctx, boss.workspaceId, 'member', [])
  const outT = (await startSession(out.actorId, boss.workspaceId, {}, null)).access_token
  const other = await board()
  for (const t of [outT, other.boss.token]) assert.equal(await pin(a, false, t), 404)
  assert.equal((await send('GET', `/api/tasks/${a}`, boss.token)).body.task.pinned_at !== null, true)
  assert.equal('pinned_by' in (await send('GET', `/api/tasks/${a}`, boss.token)).body.task, false)
  assert.equal(await pin(a, false, await issueApiToken(boss.ctx.actorId, boss.workspaceId, 'tool')), 200)
})

test('pinned announcements head the first page and are on no other', async () => {
  const { boss, site } = await board()
  const ids: string[] = []
  for (const title of ['One', 'Two', 'Three', 'Four'])
    ids.push((await send('POST', `/api/projects/${site}/posts`, boss.token, { title, body: doc(title) })).body.id as string)
  assert.equal((await send('PUT', `/api/posts/${ids[0]}/pin`, boss.token, { pinned: true })).status, 200)
  const page = async (q: string) => PostPage.parse((await send('GET', `/api/projects/${site}/posts?${q}`, boss.token)).body)
  const first = await page('limit=2')
  assert.deepEqual(
    first.posts.map((p) => p.title),
    ['One', 'Four', 'Three'],
  )
  const second = await page(`limit=2&cursor=${encodeURIComponent(first.next_cursor!)}`)
  assert.deepEqual(
    second.posts.map((p) => p.title),
    ['Two'],
  )
  assert.equal((await send('PUT', `/api/posts/${ids[0]}/pin`, (await board()).boss.token, { pinned: false })).status, 404)
  const draft = (await send('POST', `/api/projects/${site}/posts`, boss.token, { title: 'Draft', body: doc('x'), audience: 'author' })).body
    .id
  assert.equal((await send('PUT', `/api/posts/${draft}/pin`, boss.token, { pinned: true })).status, 404)
})

test('a pinned comment is read whole with its task, and pinning changes nothing of what was said', async () => {
  const { boss, site, make } = await board()
  const a = await make('A')
  const mate = await addPerson(boss.ctx, boss.workspaceId, 'member', [site])
  const mateT = (await startSession(mate.actorId, boss.workspaceId, {}, null)).access_token
  const said = (await send('POST', `/api/tasks/${a}/comments`, boss.token, { body: doc('We ship on Friday') })).body.id as string
  await send('POST', `/api/tasks/${a}/comments`, boss.token, { body: doc('ok') })
  assert.equal((await send('PUT', `/api/comments/${said}/pin`, mateT, { pinned: true })).status, 200)
  const read = async () => TaskRead.parse((await send('GET', `/api/tasks/${a}`, boss.token)).body)
  const got = await read()
  assert.deepEqual(
    got.pinned_comments?.map((c) => c.id),
    [said],
  )
  assert.equal(got.pinned_comments![0]!.edited_at ?? null, null)
  assert.equal(got.comments!.length, 2, 'and it is where it was said too')

  const out = await addPerson(boss.ctx, boss.workspaceId, 'member', [])
  const outT = (await startSession(out.actorId, boss.workspaceId, {}, null)).access_token
  assert.equal((await send('PUT', `/api/comments/${said}/pin`, outT, { pinned: false })).status, 404)
  /* The function itself, called as somebody who is not on the project. */
  const [r] = await withActor(out.actorId, boss.workspaceId, (tx) => tx<{ ok: boolean }[]>`select pin_comment(${said}, false) as ok`)
  assert.equal(r!.ok, false)
  await send('DELETE', `/api/comments/${said}`, boss.token)
  assert.deepEqual((await read()).pinned_comments, [])
  const [left] = await asTableOwner()<{ by: string }[]>`select pinned_by as by from comment where id = ${said}`
  assert.equal(left!.by, mate.actorId)
})

test('a message is pinned at the head of its room, by whoever is in it and nobody else', async () => {
  const boss = await makeOwner()
  const site = (await send('POST', '/api/projects', boss.token, { name: 'Site' })).body.id as string
  const mate = await addPerson(boss.ctx, boss.workspaceId, 'member', [site])
  const outsider = await addPerson(boss.ctx, boss.workspaceId, 'member', [])
  const elsewhere = await makeOwner()
  const token = async (who: { actorId: string }) => startSession(who.actorId, boss.workspaceId, {}, null).then((s) => s.access_token)
  const [mateToken, outToken] = [await token(mate), await token(outsider)]
  const room = ((await send('GET', '/api/conversations', boss.token)).body.conversations as Body[]).find((c) => c.project_id === site)!.id
  const say = async (text: string, more: Body = {}) =>
    (await send('POST', `/api/conversations/${room}/messages`, boss.token, { body: doc(text), ...more })).body.id as string
  const pins = async (q = '') => (await send('GET', `/api/conversations/${room}/messages${q}`, boss.token)).body
  const pin = async (id: string, pinned: boolean, t: string) => (await send('PUT', `/api/messages/${id}/pin`, t, { pinned })).status

  const a = await say('Deploys are on Thursdays')
  const b = await say('And never on Fridays', { parent_id: a })
  assert.deepEqual((await pins()).pinned, [])
  assert.equal(await pin(a, true, mateToken), 200, 'somebody else’s message too')
  assert.equal(await pin(b, true, boss.token), 200)
  assert.equal(await pin(a, true, boss.token), 200, 'a second press changes nothing')
  assert.deepEqual(
    ((await pins()).pinned as Body[]).map((p) => [p.said, p.parent_id]),
    [
      ['And never on Fridays', a],
      ['Deploys are on Thursdays', null],
    ],
  )
  assert.equal('pinned' in (await pins(`?thread=${a}`)), false)
  assert.equal('pinned' in (await pins(`?at=${a}`)), false)

  /* Not on the project, and another workspace: it is not there for them. */
  assert.equal(await pin(a, false, outToken), 404)
  assert.equal(await pin(a, false, elsewhere.token), 404)
  assert.equal(await pin('nothing', true, boss.token), 404)
  assert.equal((await send('PUT', `/api/messages/${a}/pin`, boss.token, {})).status, 400)
  assert.equal(((await pins()).pinned as Body[]).length, 2)

  assert.equal((await send('DELETE', `/api/messages/${b}`, boss.token)).status, 200)
  assert.deepEqual(
    ((await pins()).pinned as Body[]).map((p) => p.id),
    [a],
  )
  assert.equal(await pin(b, true, boss.token), 404, 'a deleted one is not pinned')
  assert.equal(await pin(a, false, mateToken), 200)
  assert.deepEqual((await pins()).pinned, [])
})

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { TaskCard, TaskChanged } from '@tracker/shared-schema'
import { app } from '../src/http/routes.js'
import { closeRealtime } from '../src/realtime.js'
import { closeDb, makeOwner, makeProject } from './helpers.js'

/*
 * A task finished where it is only named, and taken back.
 * Finishing answers what takes it back;
 * sent with `completed: false` it puts the task where it was and reopens
 * exactly the subtasks that finish took along.
 */

after(async () => {
  await closeRealtime()
  await closeDb()
})

async function send(method: string, path: string, token: string, body?: unknown) {
  const r = await app.request(`/api${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, any> }
}

async function setUp() {
  const boss = await makeOwner()
  const project = await makeProject(boss.ctx, boss.workspaceId, 'Taken back')
  const list = async (name: string, finishes = false) =>
    (await send('POST', `/projects/${project}/lists`, boss.token, { name, finishes })).body.id as string
  const todo = await list('Todo')
  const doing = await list('Doing')
  const done = await list('Done', true)
  const task = async (title: string, more: Record<string, unknown> = {}) =>
    (await send('POST', `/projects/${project}/tasks`, boss.token, { title, list_id: doing, ...more })).body.id as string
  const part = async (of: string, title: string) => (await send('POST', `/tasks/${of}/steps`, boss.token, { title })).body.id as string
  const read = async (id: string) => (await send('GET', `/tasks/${id}`, boss.token)).body.task as Record<string, any>
  const card = async (id: string) => {
    const r = await send('GET', `/tasks/${id}/card`, boss.token)
    assert.ok(TaskCard.safeParse(r.body).success, 'the card is the schema’s')
    return r.body.card as Record<string, any>
  }
  const patch = (id: string, body: unknown) => send('PATCH', `/tasks/${id}`, boss.token, body)
  /* The column, top to bottom. */
  const column = async (id: string) =>
    ((await send('GET', `/projects/${project}/tasks`, boss.token)).body.tasks as Record<string, any>[])
      .filter((t) => t.list_id === id && !t.parent_id)
      .sort((a, b) => (a.sort_key < b.sort_key ? -1 : 1))
      .map((t) => t.id as string)
  return { ...boss, project, todo, doing, done, task, part, read, card, patch, column }
}

test('undo reopens the task where it was and only the subtasks its finish took along', async () => {
  const s = await setUp()
  const ids = [await s.task('One'), await s.task('Two'), await s.task('Three')]
  const before = await s.column(s.doing)
  assert.equal(before.length, 3)
  const id = before[1]!
  assert.ok(ids.includes(id))
  const early = await s.part(id, 'Done long ago')
  const a = await s.part(id, 'Open a')
  const b = await s.part(id, 'Open b')
  await send('PATCH', `/steps/${early}`, s.token, { done: true })
  const at = (await s.read(early)).completed_at
  assert.ok(at)
  assert.equal((await s.card(id)).finishes_parts, 2, 'the card says how many go with it')

  const finished = await s.patch(id, { completed: true })
  assert.equal(finished.status, 200)
  assert.ok(TaskChanged.safeParse(finished.body).success, 'the answer is the schema’s')
  assert.deepEqual(
    { ...finished.body.undo, parts: [...finished.body.undo.parts].sort() },
    {
      list_id: s.doing,
      after: before[0],
      parts: [a, b].sort(),
    },
  )
  for (const p of [a, b]) assert.ok((await s.read(p)).completed_at, 'finished with it')
  assert.equal((await s.card(id)).finishes_parts, 0)

  const back = await s.patch(id, { completed: false, undo: finished.body.undo })
  assert.equal(back.status, 200)
  assert.equal(back.body.undo, undefined, 'only a finish answers one')
  assert.equal(back.body.task.completed_at, null)
  assert.deepEqual(await s.column(s.doing), before, 'the same list, the same place')
  for (const p of [a, b]) assert.equal((await s.read(p)).completed_at, null)
  assert.equal((await s.read(early)).completed_at, at, 'still done, since when it was')
  const parts = back.body.parts as { id: string; completed_at: string | null }[]
  assert.deepEqual(
    parts.filter((p) => p.completed_at).map((p) => p.id),
    [early],
    'and the answer says so',
  )

  /* Sent again it finds nothing to take back and moves nothing. */
  await s.patch(id, { list_id: s.todo })
  const again = await s.patch(id, { completed: false, undo: finished.body.undo })
  assert.equal(again.status, 200)
  assert.equal((await s.read(id)).list_id, s.todo)
})

test('a subtask, and a project with no list that finishes, take nothing along', async () => {
  const s = await setUp()
  const id = await s.task('Parent')
  const part = await s.part(id, 'Part')
  assert.equal((await s.card(part)).finishes_parts, 0)
  const ticked = await s.patch(part, { completed: true })
  assert.deepEqual(ticked.body.undo, { list_id: null, after: null, parts: [] })
  const back = await s.patch(part, { completed: false, undo: ticked.body.undo })
  assert.equal(back.body.task.completed_at, null)
  assert.equal(back.body.task.list_id, s.doing)

  await send('PATCH', `/lists/${s.done}`, s.token, { finishes: false })
  assert.equal((await s.card(id)).finishes_parts, 0, 'no list to go to, so nothing goes with it')
  const stamped = await s.patch(id, { completed: true })
  assert.deepEqual(stamped.body.undo.parts, [])
  assert.equal((await s.read(part)).completed_at, null)
  await s.patch(id, { completed: false, undo: stamped.body.undo })
  assert.equal((await s.read(id)).completed_at, null)
})

test('a repeating task taken back leaves one open copy, its subtasks as they were', async () => {
  const s = await setUp()
  const id = await s.task('Weekly review', { due_on: '2030-01-07', repeat: { every: 'week' } })
  const part = await s.part(id, 'Read the list')
  const finished = await s.patch(id, { completed: true })
  const next = finished.body.next.id as string
  assert.deepEqual(finished.body.undo.parts, [part])

  const back = await s.patch(id, { completed: false, undo: finished.body.undo })
  assert.equal(back.body.withdrawn, next)
  assert.equal((await send('GET', `/tasks/${next}`, s.token)).status, 404)
  assert.deepEqual(await s.column(s.doing), [id])
  assert.equal((await s.read(id)).repeat.every, 'week')
  assert.equal((await s.read(part)).completed_at, null)
})

test('undo goes to the first open list when its own is gone, and to the top when the one above has left', async () => {
  const s = await setUp()
  await s.task('One')
  await s.task('Two')
  const [above, id] = (await s.column(s.doing)) as [string, string]
  const first = await s.patch(id, { completed: true })
  assert.equal(first.body.undo.after, above)
  await s.patch(above, { list_id: s.todo })
  await s.patch(id, { completed: false, undo: first.body.undo })
  assert.deepEqual(await s.column(s.doing), [id])

  const second = await s.patch(id, { completed: true })
  assert.equal((await send('DELETE', `/lists/${s.doing}`, s.token)).status, 200)
  const back = await s.patch(id, { completed: false, undo: second.body.undo })
  assert.equal(back.status, 200)
  assert.equal(back.body.task.list_id, s.todo)
})

test('undo is only a finish taken back, and only by whoever may change the task', async () => {
  const s = await setUp()
  const id = await s.task('Mine')
  const undo = { list_id: s.doing, after: null, parts: [] }
  assert.equal((await s.patch(id, { undo })).status, 400)
  assert.equal((await s.patch(id, { completed: true, undo })).status, 400)
  assert.equal((await s.patch(id, { completed: false, list_id: s.todo, undo })).status, 400)
  await s.patch(id, { completed: true })
  const stranger = await makeOwner()
  assert.equal((await send('PATCH', `/tasks/${id}`, stranger.token, { completed: false, undo })).status, 404)
  assert.ok((await s.read(id)).completed_at)
})

/*
 * A subtask's tick is its own.
 */
test('moving a task between open lists leaves its subtasks as they were, and since when', async () => {
  const s = await setUp()
  const id = await s.task('Parent')
  const early = await s.part(id, 'Done')
  const open = await s.part(id, 'Open')
  await send('PATCH', `/steps/${early}`, s.token, { done: true })
  const at = (await s.read(early)).completed_at
  assert.ok(at)

  assert.equal((await s.patch(id, { list_id: s.todo })).status, 200)
  assert.equal((await s.read(early)).list_id, s.todo, 'it went along')
  assert.equal((await s.read(early)).completed_at, at)
  assert.equal((await s.read(open)).completed_at, null)
})

test('reopening a task reopens the subtasks finished with it, and no others', async () => {
  for (const reopen of ['tick', 'move', 'list deleted', 'list no longer finishes'] as const) {
    const s = await setUp()
    const id = await s.task('Parent')
    const early = await s.part(id, 'Done before')
    const along = await s.part(id, 'Open until then')
    await send('PATCH', `/steps/${early}`, s.token, { done: true })
    const at = (await s.read(early)).completed_at
    assert.equal((await s.patch(id, { list_id: s.done })).status, 200)
    assert.ok((await s.read(along)).completed_at, 'finished with it')
    assert.equal((await s.read(early)).completed_at, at)
    /* Written under a finished task it is drawn done, though nobody ticked it. */
    const late = await s.part(id, 'Written after')
    assert.ok((await s.read(late)).completed_at)

    const r =
      reopen === 'tick'
        ? await s.patch(id, { completed: false })
        : reopen === 'move'
          ? await s.patch(id, { list_id: s.doing })
          : reopen === 'list deleted'
            ? await send('DELETE', `/lists/${s.done}?into=${s.doing}`, s.token)
            : await send('PATCH', `/lists/${s.done}`, s.token, { finishes: false })
    assert.equal(r.status, 200, reopen)
    assert.equal((await s.read(id)).completed_at, null, reopen)
    assert.equal((await s.read(along)).completed_at, null, `${reopen}: finished with it, open with it`)
    assert.equal((await s.read(late)).completed_at, null, `${reopen}: never ticked`)
    assert.equal((await s.read(early)).completed_at, at, `${reopen}: done before, still done`)
  }
})

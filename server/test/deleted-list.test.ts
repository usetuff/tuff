import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { app } from '../src/http/routes.js'
import { closeRealtime } from '../src/realtime.js'
import { closeDb, makeOwner, makeProject } from './helpers.js'

/*
 * No task goes into a deleted list.
 */

const owner = postgres(process.env.DATABASE_URL!, { max: 2, onnotice: () => {} })

after(async () => {
  await owner.end()
  await closeRealtime()
  await closeDb()
})

async function send(method: string, path: string, token: string, body?: unknown) {
  const r = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, any> }
}
const listOf = async (task: string) => (await owner<{ l: string | null }[]>`select list_id as l from task where id = ${task}`)[0]!.l

async function setUp() {
  const boss = await makeOwner()
  const project = await makeProject(boss.ctx, boss.workspaceId, 'Lists')
  const add = async (name: string) => (await send('POST', `/api/projects/${project}/lists`, boss.token, { name })).body.id as string
  const first = await add('First')
  const gone = await add('Gone')
  const make = (body: object) => send('POST', `/api/projects/${project}/tasks`, boss.token, body)
  const drop = (into: string) => send('DELETE', `/api/lists/${gone}?into=${into}`, boss.token)
  return { boss, project, gone, add, make, first, drop }
}

test('a task made in a list deleted since goes to the project’s first list; another project’s list is still refused', async () => {
  const { boss, gone, make, add, drop } = await setUp()
  const kept = await add('Kept')
  assert.equal((await drop(kept)).status, 200)
  const made = await make({ title: 'Late', list_id: gone })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const at = await listOf(made.body.id)
  assert.notEqual(at, gone)
  assert.equal((await owner`select 1 from task_list where id = ${at} and deleted_at is null`).length, 1)
  const other = await makeProject(boss.ctx, boss.workspaceId, 'Other')
  const theirs = (await send('POST', `/api/projects/${other}/lists`, boss.token, { name: 'Theirs' })).body.id as string
  assert.equal((await make({ title: 'Stray', list_id: theirs })).status, 400)
})

test('a move into a deleted list is refused in words, and the task stays where it was', async () => {
  const { boss, gone, make, first, drop } = await setUp()
  const task = (await make({ title: 'Card', list_id: first })).body.id as string
  assert.equal((await drop(first)).status, 200)
  const moved = await send('PATCH', `/api/tasks/${task}`, boss.token, { list_id: gone, title: 'Renamed' })
  assert.equal(moved.status, 400)
  assert.equal(moved.body.error.message, 'That list was deleted. Choose another.')
  assert.equal(await listOf(task), first)
  const [row] = await owner<{ title: string }[]>`select title from task where id = ${task}`
  assert.equal(row!.title, 'Card')
})

test('a task lost in a deleted list before this can be edited and moved out, and a subtask leaving one lands in a list that is there', async () => {
  const { boss, gone, make, first, drop } = await setUp()
  const task = (await make({ title: 'Lost', list_id: first })).body.id as string
  const part = (await make({ title: 'Part', parent_id: task })).body.id as string
  assert.ok(part)
  assert.equal((await drop(first)).status, 200)
  await owner.begin(async (sql) => {
    await sql`set local session_replication_role = replica`
    await sql`update task set list_id = ${gone} where id in (${task}, ${part})`
  })
  assert.equal((await send('PATCH', `/api/tasks/${task}`, boss.token, { title: 'Found' })).status, 200)
  assert.equal((await send('PATCH', `/api/tasks/${part}`, boss.token, { parent_id: null })).status, 200)
  assert.notEqual(await listOf(part), gone)
  assert.equal((await send('PATCH', `/api/tasks/${task}`, boss.token, { list_id: first })).status, 200)
  assert.equal(await listOf(task), first)
})

test('a list deleted while a task is on its way into it takes that task along', async () => {
  const { boss, project, gone, first, drop } = await setUp()
  const task = crypto.randomUUID()
  let dropping: ReturnType<typeof drop> | undefined
  await owner.begin(async (sql) => {
    await sql`insert into task (id, workspace_id, project_id, author_id, list_id, title, sort_key)
              values (${task}, ${boss.workspaceId}, ${project}, ${boss.ctx.actorId}, ${gone}, 'On its way', 'a0')`
    dropping = drop(first)
    /* Until the deletion waits for this one, or has gone past it. */
    for (let i = 0; i < 100; i++) {
      const [w] = await owner<{ n: number }[]>`
        select count(*)::int as n from pg_locks l join pg_stat_activity a on a.pid = l.pid
        where not l.granted and a.query like '%task_list%' and a.datname = current_database()`
      if (w!.n > 0) break
      await new Promise((r) => setTimeout(r, 20))
    }
  })
  assert.equal((await dropping!).status, 200)
  assert.equal(await listOf(task), first)
})

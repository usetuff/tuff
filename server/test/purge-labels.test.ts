import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import postgres from 'postgres'
import { addDays } from '@tracker/shared-schema'

/*
 * A deleted task that carries a label goes for good after its days.
 *
 * On a database of its own, as `push-key.test.ts` is: the clear-out takes
 * whatever is past its days wherever it is, and what is asserted here is
 * how it goes through the whole `task` table — in one statement — which
 * another test's rows in the shared one would change.
 */
const { migrate } = await import('../src/db/migrate.js')
const shared = process.env.DATABASE_URL!
const admin = postgres(shared, { max: 1, onnotice: () => {} })
const DB = `tracker_purgelabels_${randomUUID().replace(/-/g, '').slice(0, 12)}`
const at = (url: string) => {
  const u = new URL(url)
  u.pathname = `/${DB}`
  return u.href
}
const ends: (() => Promise<unknown>)[] = []
after(async () => {
  for (const end of ends.reverse()) await end().catch((e: unknown) => console.error('[purge-labels.test] cleanup', e))
  await admin.unsafe(`drop database if exists ${DB} with (force)`)
  await admin.end()
})
await admin.unsafe(`create database ${DB}`)
await migrate(at(shared))
process.env.DATABASE_URL = at(shared)
process.env.DATABASE_URL_APP = at(process.env.DATABASE_URL_APP ?? shared)
if (process.env.DATABASE_URL_WORKER) process.env.DATABASE_URL_WORKER = at(process.env.DATABASE_URL_WORKER)
if (process.env.DATABASE_URL_AUTH) process.env.DATABASE_URL_AUTH = at(process.env.DATABASE_URL_AUTH)

const { app } = await import('../src/http/routes.js')
const { closeRealtime } = await import('../src/realtime.js')
const { openBeforeClearing } = await import('../src/repeat.js')
const { asWorker, closeDb, makeOwner, makeProject, withActor } = await import('./helpers.js')
const owner = postgres(at(shared), { max: 1, onnotice: () => {} })
ends.push(
  () => closeDb(),
  () => closeRealtime(),
  () => owner.end(),
)

/* How many rows each statement took out of `task`: in bulk, one line. */
await owner.unsafe(`
  create table went (n int not null);
  create function count_went() returns trigger language plpgsql security definer as
    $$ begin insert into public.went select count(*) from gone having count(*) > 0; return null; end $$;
  create trigger task_went after delete on task referencing old table as gone
    for each statement execute function count_went();`)
const clearOut = async () => {
  await owner`delete from went`
  await asWorker((tx) => tx`select purge_deleted(30)`)
  return (await owner<{ n: number }[]>`select n from went`).map((r) => r.n)
}

type Row = Record<string, any>
async function send(method: string, path: string, token: string, body?: unknown) {
  const r = await app.request(`/api${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  assert.ok(r.status < 300, `${method} ${path}: ${r.status}`)
  return (await r.json().catch(() => ({}))) as Row
}
const today = () => new Date().toISOString().slice(0, 10)

/** A workspace with a project, two lists and a label. */
async function world() {
  const boss = await makeOwner()
  const project = await makeProject(boss.ctx, boss.workspaceId, 'Routine')
  const todo = (await send('POST', `/projects/${project}/lists`, boss.token, { name: 'Todo' })).id as string
  await send('POST', `/projects/${project}/lists`, boss.token, { name: 'Done', finishes: true })
  const label = (await send('POST', `/projects/${project}/labels`, boss.token, { name: 'routine' })).id as string
  await withActor(boss.ctx.actorId, (tx) => tx`update app_user set timezone = 'UTC' where actor_id = ${boss.ctx.actorId}`)
  return { ...boss, project, todo, label }
}
type World = Awaited<ReturnType<typeof world>>
const labelled = async (w: World, title: string, more: Row = {}) =>
  (await send('POST', `/projects/${w.project}/tasks`, w.token, { title, list_id: w.todo, labels: [w.label], ...more })).id as string
const deletedAgo = async (w: World, id: string, days: number) => {
  await send('DELETE', `/tasks/${id}`, w.token)
  await owner`update task set deleted_at = now() - ${`${days} days`}::interval where id = ${id} or parent_id = ${id}`
}
const there = async (id: string) => (await owner`select 1 from task where id = ${id}`).length === 1
const linked = async (id: string, label: string) =>
  (await owner`select 1 from task_label where task_id = ${id} and label_id = ${label}`).length === 1
const labelThere = async (id: string) => (await owner`select 1 from label where id = ${id} and deleted_at is null`).length === 1

test('a deleted task with a label is cleared after its days, in bulk; one inside them, a live one and the label stay', async () => {
  const w = await world()
  const other = await world()
  const old = await labelled(w, 'Old')
  await send('POST', `/projects/${w.project}/tasks`, w.token, { title: 'A step', parent_id: old })
  const older = await labelled(w, 'Older')
  const recent = await labelled(w, 'Recent')
  const live = await labelled(w, 'Live')
  const theirs = await labelled(other, 'Theirs, recent')
  const theirsOld = await labelled(other, 'Theirs, old')
  const theirsLive = await labelled(other, 'Theirs, live')
  await deletedAgo(w, old, 31)
  await deletedAgo(w, older, 300)
  await deletedAgo(w, recent, 29)
  await deletedAgo(other, theirs, 29)
  await deletedAgo(other, theirsOld, 31)

  assert.deepEqual(await clearOut(), [4], 'one statement took the three and the step')

  for (const id of [old, older]) {
    assert.equal(await there(id), false)
    assert.equal(await linked(id, w.label), false, 'its place under the label went with it')
  }
  assert.equal(await there(theirsOld), false, 'another workspace’s goes by its own days')
  assert.equal(await linked(theirsOld, other.label), false)
  for (const [id, label] of [
    [recent, w.label],
    [live, w.label],
    [theirs, other.label],
    [theirsLive, other.label],
  ] as const) {
    assert.equal(await there(id), true)
    assert.equal(await linked(id, label), true)
  }
  assert.equal(await labelThere(w.label), true, 'the label is never taken, only the link')
  assert.equal(await labelThere(other.label), true)

  assert.deepEqual(await clearOut(), [], 'nothing is left over for the next pass')

  /* Still inside its days, it comes back with its label. */
  await send('POST', `/tasks/${recent}/restore`, w.token)
  const back = (await send('GET', `/tasks/${recent}`, w.token)).task as { labels: { id: string }[] }
  assert.deepEqual(
    back.labels.map((l) => l.id),
    [w.label],
  )
})

/** A labelled task past its days with a step that is live: the row by row path, for as long as it stands. */
const held = async (w: World) => {
  const parent = await labelled(w, 'Held')
  const step = (await send('POST', `/projects/${w.project}/tasks`, w.token, { title: 'A live step', parent_id: parent })).id as string
  await deletedAgo(w, parent, 31)
  await owner`update task set deleted_at = null where id = ${step}`
  const letGo = async () => {
    await owner`update task set deleted_at = now() - interval '31 days' where id = ${step}`
    assert.deepEqual(await clearOut(), [2], 'in bulk again')
    assert.equal(await there(parent), false)
    assert.equal(await linked(parent, w.label), false)
  }
  return { parent, step, letGo }
}

test('a labelled task past its days with a live step stays, its label on it, and what is beside it still goes', async () => {
  const w = await world()
  const { parent, step, letGo } = await held(w)
  const beside = await labelled(w, 'Beside it')
  await deletedAgo(w, beside, 31)

  assert.deepEqual(await clearOut(), [1])
  assert.equal(await there(beside), false)
  assert.equal(await linked(beside, w.label), false)
  assert.equal(await there(parent), true)
  assert.equal(await linked(parent, w.label), true, 'kept with its label, not stripped of it')
  assert.equal(await there(step), true)
  await letGo()
})

/*
 * A task put back while the clear-out goes row by row. The clear-out is
 * stopped at the first of two rows, by a lock this test holds, once it is
 * on that path; the second is put back and not yet committed; the
 * clear-out goes on, waits for it, and must find it live. Since Postgres
 * 17.7 a delete by `ctid` alone finds that too, so what this holds on a
 * newer one is the outcome; before it, the conditions 520 repeats.
 */
test('a task put back while the clear-out is on its row stays, with its label', async () => {
  const w = await world()
  const { parent, letGo } = await held(w)
  for (const title of ['One', 'Two']) await deletedAgo(w, await labelled(w, title), 31)
  const [first, second] = (
    await owner<{ id: string }[]>`
      select id from task where project_id = ${w.project} and title in ('One', 'Two') order by ctid`
  ).map((r) => r.id)
  const KEY = 520_642
  await owner.unsafe(`
    create function stop_at_the_first() returns trigger language plpgsql as $$
    declare stack text;
    begin
      get diagnostics stack = pg_context;
      if old.id = '${first}' and stack like '%where ctid = $1%' then perform pg_advisory_xact_lock(${KEY}); end if;
      return old;
    end $$;
    create trigger stop_at_the_first before delete on task for each row execute function stop_at_the_first();`)
  const waitsOn = async (type: string) => {
    for (let i = 0; i < 400; i++) {
      const [r] = await owner`
        select 1 from pg_locks where not granted and locktype = ${type}
          and pid in (select pid from pg_stat_activity where datname = current_database())`
      if (r) return
      await new Promise((done) => setTimeout(done, 25))
    }
    assert.fail(`the clear-out never waited on ${type}`)
  }
  const gate = postgres(at(shared), { max: 1, onnotice: () => {} })
  const restoring = postgres(at(shared), { max: 1, onnotice: () => {} })
  try {
    await gate`select pg_advisory_lock(${KEY})`
    const clearing = clearOut()
    clearing.catch(() => {})
    await waitsOn('advisory')
    await restoring`begin`
    await restoring`update task set deleted_at = null where id = ${second!}`
    await gate`select pg_advisory_unlock(${KEY})`
    await waitsOn('transactionid')
    await restoring`commit`
    assert.deepEqual(await clearing, [1], 'the first alone')
  } finally {
    await Promise.all([gate.end(), restoring.end()])
    await owner.unsafe('drop trigger stop_at_the_first on task; drop function stop_at_the_first()')
  }
  assert.equal(await there(first!), false)
  assert.equal(await there(second!), true, 'put back is put back')
  assert.equal(await linked(second!, w.label), true)
  assert.equal(await there(parent), true)
  await letGo()
})

/** Finished before its date with the switch on, deleted while it waits, its days up. */
const waitingDeleted = async (w: World, title: string, days: number) => {
  const id = await labelled(w, title, { due_on: today(), repeat: { every: 'day' }, repeat_on_date: true })
  const done = await send('PATCH', `/tasks/${id}`, w.token, { completed: true })
  assert.equal(done.next ?? null, null, 'it waits')
  await deletedAgo(w, id, days)
  return id
}

test('a waiting repeating task with a label is kept, its label on it, and cleared once its next one is made', async () => {
  const w = await world()
  const waits = await waitingDeleted(w, 'Parcel check', 31)
  const plain = await labelled(w, 'Plain')
  await deletedAgo(w, plain, 31)

  assert.deepEqual(await clearOut(), [1], 'the ordinary one, in bulk, beside one that waits')
  assert.equal(await there(plain), false)
  assert.equal(await there(waits), true)
  assert.equal(await linked(waits, w.label), true, 'kept whole: the next one takes its labels')

  assert.equal(await openBeforeClearing(30), 1)
  assert.deepEqual(await clearOut(), [1])
  assert.equal(await there(waits), false)
  assert.equal(await linked(waits, w.label), false)
  const [next] = await owner<{ id: string; due_on: string }[]>`
    select id, due_on::text from task where project_id = ${w.project} and title = 'Parcel check' and deleted_at is null`
  assert.equal(next?.due_on, addDays(today(), 1))
  assert.equal(await linked(next!.id, w.label), true, 'the next one carries the label')
  assert.equal(await labelThere(w.label), true)
})

test('one that still waits seven days past its own goes with its label, and the worker is warned as before', async () => {
  const w = await world()
  const inside = await waitingDeleted(w, 'Inside the margin', 36)
  const past = await waitingDeleted(w, 'Past the margin', 38)
  const said: string[] = []
  const heard = postgres(at(shared), { max: 1, onnotice: (n) => said.push(`${n.severity}: ${n.message}`) })
  await heard`select purge_deleted(30)`
  await heard.end()
  assert.equal(await there(inside), true)
  assert.equal(await linked(inside, w.label), true)
  assert.equal(await there(past), false)
  assert.equal(await linked(past, w.label), false)
  assert.deepEqual(said, [
    'WARNING: purge: 1 repeating tasks still waiting for their date are cleared without their next one, seven days past their own',
  ])
})

/*
 * A plain key into `task` from a table nothing clears a task's rows out of
 * is this fault again: the task is never cleared, and the table goes row
 * by row. Its own parent is the one that is meant: a part goes with its
 * task, in one statement.
 */
test('every key into task goes with the task, but a part’s to its own', async () => {
  const plain = await owner<{ name: string }[]>`
    select conname as name from pg_constraint
    where contype = 'f' and confrelid = 'task'::regclass and confdeltype not in ('c', 'n')`
  assert.deepEqual(
    plain.map((r) => r.name),
    ['task_parent_id_fkey'],
    'make a new key into task `on delete cascade` or `set null`',
  )
})

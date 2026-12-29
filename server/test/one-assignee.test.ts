import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { app } from '../src/http/routes.js'
import { issueApiToken } from '../src/auth/flows.js'
import { addManager, addPerson, asTableOwner, bearerFor, closeDb, makeOwner, makeProject, severalOn, uuidv7, withActor } from './helpers.js'

after(async () => {
  await closeDb()
})

/**
 * One person on a task, unless its project says several.
 *
 * Off by default; a write that would leave several is refused unless it
 * only takes people off; on, several are taken; a copy into a project that
 * is off keeps the first and names the rest; the migration turned on the
 * projects that already had a task of several; and only whoever runs the
 * project may flip it.
 */
type J = Record<string, any>
const db = asTableOwner()

async function call(token: string, method: string, path: string, body?: unknown) {
  const r = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as J }
}

let n = 0
async function tool(token: string, name: string, args: J) {
  const r = await app.request('/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } }),
  })
  const out = (await r.json()) as { result?: { content: { text: string }[]; isError?: boolean }; error?: { message: string } }
  return { isError: out.result?.isError === true || !out.result, text: out.result?.content[0]?.text ?? out.error?.message ?? '' }
}

/** An owner, a project, and two more people on it. */
async function scene() {
  const owner = await makeOwner()
  const project = await makeProject(owner.ctx, owner.workspaceId, 'Website')
  const ann = await addPerson(owner.ctx, owner.workspaceId, 'member', [project])
  const ben = await addPerson(owner.ctx, owner.workspaceId, 'member', [project])
  return { ...owner, project, me: owner.ctx.actorId, ann: ann.actorId, ben: ben.actorId }
}

const assigneesOf = async (id: string) =>
  ((await db<{ ids: string[] }[]>`select assignee_ids as ids from task where id = ${id}`)[0]?.ids ?? null) as string[] | null

test('a new project keeps a task to one person: two on create, on a change or on a subtask are 422 one_assignee, and nothing is written', async () => {
  const s = await scene()
  const read = await call(s.token, 'GET', `/api/projects/${s.project}`)
  assert.equal(read.body.several_assignees, false)
  const listed = await call(s.token, 'GET', '/api/projects')
  assert.equal((listed.body.projects as J[]).find((p) => p.id === s.project)?.several_assignees, false)

  const two = await call(s.token, 'POST', `/api/projects/${s.project}/tasks`, { title: 'Two at once', assignee_ids: [s.me, s.ann] })
  assert.equal(two.status, 422)
  assert.equal(two.body.error.code, 'one_assignee')
  assert.match(two.body.error.message, /Several people on a task/)
  const [none] = await db`select 1 from task where project_id = ${s.project} and title = 'Two at once'`
  assert.equal(none, undefined, 'a refused create writes nothing')

  const one = await call(s.token, 'POST', `/api/projects/${s.project}/tasks`, { title: 'One', assignee_ids: [s.ann] })
  assert.equal(one.status, 201)
  const added = await call(s.token, 'PATCH', `/api/tasks/${one.body.id}`, { assignee_ids: [s.ann, s.ben], title: 'Renamed' })
  assert.equal(added.status, 422)
  assert.equal(added.body.error.code, 'one_assignee')
  assert.deepEqual(await assigneesOf(one.body.id), [s.ann])
  const [kept] = await db<{ title: string }[]>`select title from task where id = ${one.body.id}`
  assert.equal(kept?.title, 'One', 'nothing of the refused change is written')

  /* Replacing the one person with another is one person. */
  const swapped = await call(s.token, 'PATCH', `/api/tasks/${one.body.id}`, { assignee_ids: [s.ben] })
  assert.equal(swapped.status, 200)
  assert.deepEqual(await assigneesOf(one.body.id), [s.ben])

  const part = await call(s.token, 'POST', `/api/tasks/${one.body.id}/steps`, { title: 'A part', assignee_ids: [s.ann, s.ben] })
  assert.equal(part.status, 422)
  assert.equal(part.body.error.code, 'one_assignee')
})

test('a task that already has several can be brought down: a list that only takes people off is never refused', async () => {
  const s = await scene()
  await severalOn(s.project)
  const made = await call(s.token, 'POST', `/api/projects/${s.project}/tasks`, { title: 'Three', assignee_ids: [s.me, s.ann, s.ben] })
  assert.equal(made.status, 201)
  await severalOn(s.project, false)
  /* Turning it off rewrote nothing. */
  assert.deepEqual(await assigneesOf(made.body.id), [s.me, s.ann, s.ben])

  /* In another order, the same people: still only what it had. */
  const reordered = await call(s.token, 'PATCH', `/api/tasks/${made.body.id}`, { assignee_ids: [s.ben, s.ann] })
  assert.equal(reordered.status, 200)
  assert.deepEqual(await assigneesOf(made.body.id), [s.ben, s.ann])
  /* Somebody new beside one who stays is not taking off. */
  const swapped = await call(s.token, 'PATCH', `/api/tasks/${made.body.id}`, { assignee_ids: [s.ben, s.me] })
  assert.equal(swapped.status, 422)
  const down = await call(s.token, 'PATCH', `/api/tasks/${made.body.id}`, { assignee_ids: [s.ann] })
  assert.equal(down.status, 200)
  assert.deepEqual(await assigneesOf(made.body.id), [s.ann])
  /* Changing something else leaves the list as it is, and is not refused. */
  await severalOn(s.project)
  await call(s.token, 'PATCH', `/api/tasks/${made.body.id}`, { assignee_ids: [s.ann, s.ben] })
  await severalOn(s.project, false)
  const renamed = await call(s.token, 'PATCH', `/api/tasks/${made.body.id}`, { title: 'Renamed' })
  assert.equal(renamed.status, 200)
})

test('turned on, a task takes several people, from REST and from the database alike', async () => {
  const s = await scene()
  const flipped = await call(s.token, 'PATCH', `/api/projects/${s.project}`, { several_assignees: true })
  assert.equal(flipped.status, 200)
  assert.equal((await call(s.token, 'GET', `/api/projects/${s.project}`)).body.several_assignees, true)
  const [line] = await db<{ meta: J }[]>`
    select meta from activity_event where project_id = ${s.project} and action = 'project.update' order by at desc limit 1`
  assert.deepEqual(line?.meta, { several_assignees: true })

  const made = await call(s.token, 'POST', `/api/projects/${s.project}/tasks`, { title: 'Pair', assignee_ids: [s.ann, s.ben] })
  assert.equal(made.status, 201)
  assert.deepEqual(await assigneesOf(made.body.id), [s.ann, s.ben])
  const more = await call(s.token, 'PATCH', `/api/tasks/${made.body.id}`, { assignee_ids: [s.ann, s.ben, s.me] })
  assert.equal(more.status, 200)
  /* Ids in capitals are the same ids: the project's, and the people's. */
  const loud = await call(s.token, 'POST', `/api/projects/${s.project.toUpperCase()}/tasks`, {
    title: 'Loud',
    assignee_ids: [s.ann.toUpperCase(), s.ben.toUpperCase()],
  })
  assert.equal(loud.status, 201, JSON.stringify(loud.body))
  assert.equal((await call(s.token, 'PATCH', `/api/tasks/${loud.body.id}`, { assignee_ids: [s.me.toUpperCase()] })).status, 200)
  assert.deepEqual(await assigneesOf(loud.body.id), [s.me])

  /* Pressed again with the same value: no second line. */
  await call(s.token, 'PATCH', `/api/projects/${s.project}`, { several_assignees: true })
  const [counted] = await db<{ lines: number }[]>`
    select count(*)::int as lines from activity_event where project_id = ${s.project} and action = 'project.update'`
  assert.equal(counted?.lines, 1)
})

test('the database says it again: a row of two in a project that is off is refused, and answered as the same 422', async () => {
  const s = await scene()
  await assert.rejects(
    withActor(
      s.me,
      (tx) => tx`
      insert into task (id, workspace_id, project_id, author_id, title, sort_key, assignee_ids)
      values (${uuidv7()}, ${s.workspaceId}, ${s.project}, ${s.me}, 'Behind the back', 'a0', ${[s.ann, s.ben]}::uuid[])`,
    ),
    (e: Error & { code?: string }) => e.code === 'P0001' && e.message === 'one_assignee',
  )
  await severalOn(s.project)
  const id = uuidv7()
  await withActor(
    s.me,
    (tx) => tx`
    insert into task (id, workspace_id, project_id, author_id, title, sort_key, assignee_ids)
    values (${id}, ${s.workspaceId}, ${s.project}, ${s.me}, 'On', 'a0', ${[s.ann, s.ben]}::uuid[])`,
  )
  await severalOn(s.project, false)
  /* Taking one off, by the row, is let through. */
  await withActor(s.me, (tx) => tx`update task set assignee_ids = ${[s.ben]}::uuid[] where id = ${id}`)
  assert.deepEqual(await assigneesOf(id), [s.ben])
})

test('through MCP: create_task and update_task with two people are refused on a project that is off, and taken on one that is on', async () => {
  const s = await scene()
  const token = await issueApiToken(s.me, s.workspaceId, 'Agent', [], 30)
  const made = await tool(token, 'create_task', { project_id: s.project, title: 'From a tool', assignee_ids: [s.ann, s.ben] })
  assert.equal(made.isError, true, made.text)
  assert.match(made.text, /one assignee/)

  const one = await tool(token, 'create_task', { project_id: s.project, title: 'One from a tool', assignee_ids: [s.ann] })
  assert.equal(one.isError, false, one.text)
  const { id } = JSON.parse(one.text) as { id: string }
  const updated = await tool(token, 'update_task', { task_id: id, assignee_ids: [s.ann, s.ben] })
  assert.equal(updated.isError, true, updated.text)
  assert.deepEqual(await assigneesOf(id), [s.ann])

  /* read_project says which it is, for the tool to know before it asks. */
  const read = await tool(token, 'read_project', { project_id: s.project })
  assert.match(read.text, /"several_assignees":\s*false/)

  await severalOn(s.project)
  const pair = await tool(token, 'update_task', { task_id: id, assignee_ids: [s.ann, s.ben] })
  assert.equal(pair.isError, false, pair.text)
  assert.deepEqual(await assigneesOf(id), [s.ann, s.ben])
})

test('a copy into a project that is off keeps the first person of each task and names the rest in assignees_dropped', async () => {
  const s = await scene()
  const to = await makeProject(s.ctx, s.workspaceId, 'Mobile')
  await withActor(
    s.me,
    (tx) => tx`
    insert into project_member (id, workspace_id, project_id, actor_id, added_by)
    values (${uuidv7()}, ${s.workspaceId}, ${to}, ${s.ann}, ${s.me}), (${uuidv7()}, ${s.workspaceId}, ${to}, ${s.ben}, ${s.me})`,
  )
  await severalOn(s.project)
  const made = await call(s.token, 'POST', `/api/projects/${s.project}/tasks`, { title: 'Pair', assignee_ids: [s.ann, s.ben] })
  assert.equal(made.status, 201)

  const dry = await call(s.token, 'POST', `/api/tasks/${made.body.id}/copy`, { project_id: to, dry: true })
  assert.equal(dry.status, 200)
  assert.deepEqual(
    (dry.body.assignees_dropped as J[]).map((a) => a.actor_id),
    [s.ben],
    'the window says it before the press',
  )
  const copied = await call(s.token, 'POST', `/api/tasks/${made.body.id}/copy`, { project_id: to })
  assert.equal(copied.status, 201, JSON.stringify(copied.body))
  assert.deepEqual(await assigneesOf(copied.body.id), [s.ann])
  assert.deepEqual(
    (copied.body.assignees_dropped as J[]).map((a) => a.actor_id),
    [s.ben],
  )
  /* Into a project that is on, both go. */
  await severalOn(to)
  const both = await call(s.token, 'POST', `/api/tasks/${made.body.id}/copy`, { project_id: to })
  assert.deepEqual(await assigneesOf(both.body.id), [s.ann, s.ben])
  assert.deepEqual(both.body.assignees_dropped, [])

  /* A duplicate beside a task of several, in a project since turned off. */
  await severalOn(s.project, false)
  const dup = await call(s.token, 'POST', `/api/tasks/${made.body.id}/duplicate`)
  assert.equal(dup.status, 201)
  assert.deepEqual(await assigneesOf(dup.body.id), [s.ann])
})

test('the next of a repeating task keeps the first of the finished one, in a project that is off', async () => {
  const s = await scene()
  await severalOn(s.project)
  const made = await call(s.token, 'POST', `/api/projects/${s.project}/tasks`, {
    title: 'Weekly',
    assignee_ids: [s.ann, s.ben],
    due_on: '2026-12-07',
    repeat: { every: 'week' },
  })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  await severalOn(s.project, false)
  const done = await call(s.token, 'PATCH', `/api/tasks/${made.body.id}`, { completed: true })
  assert.equal(done.status, 200, JSON.stringify(done.body))
  assert.ok(done.body.next?.id, 'the next one was made')
  assert.deepEqual(await assigneesOf(done.body.next.id), [s.ann])
})

test('who may flip it: whoever runs the project and the owner; a member who does not, and an agent, are refused', async () => {
  const s = await scene()
  const member = await addPerson(s.ctx, s.workspaceId, 'member', [s.project])
  const refused = await call(await bearerFor(member.actorId, s.workspaceId), 'PATCH', `/api/projects/${s.project}`, {
    several_assignees: true,
  })
  assert.equal(refused.status, 403)
  assert.equal((await call(s.token, 'GET', `/api/projects/${s.project}`)).body.several_assignees, false)

  const runner = await addManager(s.ctx, s.workspaceId, [s.project])
  const ran = await call(await bearerFor(runner.actorId, s.workspaceId), 'PATCH', `/api/projects/${s.project}`, { several_assignees: true })
  assert.equal(ran.status, 200)
  const owned = await call(s.token, 'PATCH', `/api/projects/${s.project}`, { several_assignees: false })
  assert.equal(owned.status, 200)
  assert.equal((await call(s.token, 'GET', `/api/projects/${s.project}`)).body.several_assignees, false)

  const agent = await call(s.token, 'POST', '/api/agents', { name: 'Helper', project_ids: [s.project], reach: 'mcp' })
  assert.equal(agent.status, 201, JSON.stringify(agent.body))
  const agentToken = agent.body.token as string
  const byAgent = await call(agentToken, 'PATCH', `/api/projects/${s.project}`, { several_assignees: true })
  assert.equal(byAgent.status, 403)
})

test('the migration turned on exactly the projects that had a task of several, in the bin or not', async () => {
  const sql = readFileSync(new URL('../migrations/356_a_task_is_one_persons_unless_its_project_says_several.sql', import.meta.url), 'utf8')
  const backfill = /(update project p set several_assignees = true\s+where exists \([^;]*\));/.exec(sql)?.[1]
  assert.ok(backfill, 'the backfill is in the migration')

  const s = await scene()
  const live = s.project
  const binned = await makeProject(s.ctx, s.workspaceId, 'Binned')
  const single = await makeProject(s.ctx, s.workspaceId, 'Single')
  for (const p of [binned, single]) {
    await withActor(
      s.me,
      (tx) => tx`
      insert into project_member (id, workspace_id, project_id, actor_id, added_by)
      values (${uuidv7()}, ${s.workspaceId}, ${p}, ${s.ann}, ${s.me}), (${uuidv7()}, ${s.workspaceId}, ${p}, ${s.ben}, ${s.me})`,
    )
  }
  /* Written while on, as they were before the switch existed. */
  for (const p of [live, binned]) await severalOn(p)
  const a = await call(s.token, 'POST', `/api/projects/${live}/tasks`, { title: 'Pair', assignee_ids: [s.ann, s.ben] })
  const b = await call(s.token, 'POST', `/api/projects/${binned}/tasks`, { title: 'Pair', assignee_ids: [s.ann, s.ben] })
  await call(s.token, 'DELETE', `/api/tasks/${b.body.id}`)
  await call(s.token, 'POST', `/api/projects/${single}/tasks`, { title: 'Alone', assignee_ids: [s.ann] })
  assert.equal(a.status, 201)
  for (const p of [live, binned, single]) await severalOn(p, false)

  await db.unsafe(`${backfill} and p.id = any($1::uuid[])`, [[live, binned, single]])
  const rows = await db<{ id: string; several_assignees: boolean }[]>`
    select id, several_assignees from project where id = any(${[live, binned, single]}::uuid[])`
  const on = Object.fromEntries(rows.map((r) => [r.id, r.several_assignees]))
  assert.equal(on[live], true)
  assert.equal(on[binned], true)
  assert.equal(on[single], false)
})

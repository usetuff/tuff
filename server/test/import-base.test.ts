import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { app } from '../src/http/routes.js'
import { kitOf, type Claimed } from '../src/importKit.js'
import { issueAccessToken } from '../src/auth/tokens.js'
import { issueApiToken, startSession } from '../src/auth/flows.js'
import { addPerson, bearerFor, closeDb, makeOwner, makeProject } from './helpers.js'

/*
 * What every import shares:
 * an import read from a file and written through the doors with the
 * starter's own session, Who's who, several people on a task, the report,
 * going on after a pause, Stop, and the audit lines.
 */
const owner = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} })
after(async () => {
  await owner.end()
  await closeDb()
})

const FINGER = 'a'.repeat(64)
const OTHER = 'b'.repeat(64)

const call = (path: string, token: string, body?: unknown) =>
  app.request(`/api${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })

const issue = (origin: string, more: Record<string, unknown> = {}) => ({
  origin,
  title: `Card ${origin}`,
  body: '',
  priority: 0,
  dueDate: null,
  createdAt: '2026-10-01T10:00:00Z',
  completedAt: null,
  state: 'To do',
  assignee: null,
  creator: null,
  labels: [],
  cycle: null,
  parent: null,
  comments: [],
  ...more,
})

async function member(me: Awaited<ReturnType<typeof makeOwner>>, name: string) {
  const p = await addPerson(me.ctx, me.workspaceId, 'member')
  await owner`update actor set name = ${name} where id = ${p.actorId}`
  return p.actorId
}

async function start(me: Awaited<ReturnType<typeof makeOwner>>, more: Record<string, unknown> = {}) {
  return call('/import/file', me.token, {
    source: 'trello',
    teams: [{ id: 'board1', name: 'Launch board', issues: 3 }],
    people: {},
    options: {},
    fingerprint: FINGER,
    ...more,
  })
}

test('a file import is the owner’s, by hand, and never a token’s', async () => {
  const me = await makeOwner()
  const someone = await addPerson(me.ctx, me.workspaceId, 'member')
  // A member, even in a session of their own, is not the owner.
  const body = { source: 'trello', teams: [{ id: 'b', name: 'B', issues: 0 }], fingerprint: FINGER }
  assert.equal((await call('/import/file', await bearerFor(someone.actorId, me.workspaceId), body)).status, 403)
  // The owner through an agent's token, a bearer without a session, or an import's own token: no.
  assert.equal((await call('/import/file', await issueApiToken(me.ctx.actorId, me.workspaceId, 'agent'), body)).status, 403)
  assert.equal((await call('/import/file', await bearerFor(me.ctx.actorId, me.workspaceId), body)).status, 403)
  const imp = await issueAccessToken({ sub: me.ctx.actorId, workspace_id: me.workspaceId, via: 'import', imp: crypto.randomUUID() })
  assert.equal((await call('/import/file', imp, body)).status, 403)
  // Only a source read from a file, and no key of any kind.
  assert.equal((await call('/import/file', me.token, { ...body, source: 'linear' })).status, 400)
  assert.equal((await call('/import/file', me.token, { ...body, key: 'x' })).status, 400)
  // A board's id becomes where the project came from and nothing else.
  assert.equal((await call('/import/file', me.token, { ...body, teams: [{ id: '../x', name: 'B', issues: 0 }] })).status, 400)
  const ok = await call('/import/file', me.token, body)
  assert.equal(ok.status, 202)
  // One at a time in a workspace.
  assert.equal((await call('/import/file', me.token, body)).status, 409)
  const { id } = (await ok.json()) as { id: string }
  // Started, said in the audit log by name and id — never a file's words.
  const [line] = await owner<{ meta: { source: string; chosen: { id: string; name: string }[] } }[]>`
    select meta from activity_event where action = 'import.start' and meta->>'import_id' = ${id}`
  assert.equal(line!.meta.source, 'trello')
  assert.deepEqual(line!.meta.chosen, [{ id: 'b', name: 'B' }])
  assert.equal((await call(`/import/linear/${id}/stop`, me.token, {})).status, 200)
})

test('Who’s who names only people who have joined here, never an agent', async () => {
  const me = await makeOwner()
  const elsewhere = await makeOwner()
  const agent = await member(me, 'Robot')
  await owner`insert into agent (actor_id, workspace_id, created_by, reach) values (${agent}, ${me.workspaceId}, ${me.ctx.actorId}, 'mcp')`
  const gone = await member(me, 'Gone')
  await owner`update membership set deleted_at = now() where actor_id = ${gone} and workspace_id = ${me.workspaceId}`
  for (const who of [elsewhere.ctx.actorId, agent, gone]) {
    const r = await start(me, { people: { m1: who } })
    assert.equal(r.status, 400, who)
  }
  assert.equal((await start(me, { people: { 'bad key/../': me.ctx.actorId } })).status, 400)
})

test('the browser writes a file’s pages through the doors with its own session, and only its own', async () => {
  const me = await makeOwner()
  const ana = await member(me, 'Ana Ruiz')
  const ben = await member(me, 'Ben Okafor')
  const started = await start(me, { people: { mAna: ana, mBen: ben } })
  assert.equal(started.status, 202)
  const { id } = (await started.json()) as { id: string }

  // Not through a token: the worker's kind, an agent's, or a bearer with no session.
  const imp = await issueAccessToken({ sub: me.ctx.actorId, workspace_id: me.workspaceId, via: 'import', imp: id })
  const team = { team: { id: 'board1', key: '', name: 'Launch board' }, states: [], cycles: [] }
  assert.equal((await call('/import/linear/project', imp, team)).status, 403)
  assert.equal((await call('/import/linear/project', await bearerFor(me.ctx.actorId, me.workspaceId), team)).status, 403)
  // Nor another member's session.
  assert.equal((await call('/import/linear/project', await bearerFor(ana, me.workspaceId), team)).status, 403)

  const made = await call('/import/linear/project', me.token, {
    ...team,
    states: [
      { id: 'l1', name: 'To do', type: 'unstarted', position: 0 },
      { id: 'l2', name: 'Done', type: 'completed', position: 1 },
    ],
    several: true,
    reserve: 40,
  })
  assert.equal(made.status, 200)
  const { project_id } = (await made.json()) as { project_id: string }
  const [p] = await owner<
    { several_assignees: boolean; task_seq: number }[]
  >`select several_assignees, task_seq from project where id = ${project_id}`
  assert.equal(p!.several_assignees, true)
  assert.equal(p!.task_seq, 40)

  // A number only on a project the import made.
  const theirs = await makeProject(me.ctx, me.workspaceId, 'Not imported')
  assert.equal((await call('/import/linear/issues', me.token, { project_id: theirs, issues: [issue('x', { number: 1 })] })).status, 403)

  const page = [
    issue('c17', {
      number: 17,
      // Paired by key; a colleague's name in the source is never matched by it.
      assignee: { key: 'mAna', name: 'Ana', email: null },
      assignees: [
        { key: 'mBen', name: 'Ben', email: null },
        { key: 'mNobody', name: 'Ben Okafor', email: null },
      ],
      startDate: '2026-11-01T09:00:00Z',
      dueDate: '2026-11-03T09:00:00Z',
      comments: [{ body: 'Said in Trello', createdAt: '2026-10-02T10:00:00Z', user: { key: 'mAna', name: 'Ana', email: null } }],
    }),
    // A checklist's item: numbered here, after the board's own numbers.
    issue('item1', { parentOrigin: 'c17', title: 'Write the brief', completedAt: '2026-10-03T00:00:00Z' }),
  ]
  const wrote = await call('/import/linear/issues', me.token, { project_id, issues: page })
  assert.equal(wrote.status, 200)
  assert.equal(((await wrote.json()) as { written: number }).written, 2)
  const tasks = await owner<
    { number: number; assignee_ids: string[]; parent_id: string | null; starts_on: string | null; body: unknown; id: string }[]
  >`
    select number, assignee_ids, parent_id, starts_on::text, body, id from task where project_id = ${project_id} order by number`
  assert.deepEqual(
    tasks.map((t) => t.number),
    [17, 41],
  )
  assert.deepEqual(tasks[0]!.assignee_ids.sort(), [ana, ben].sort())
  assert.equal(tasks[0]!.starts_on, '2026-11-01')
  // The one nobody was paired with is named, not given it — whatever their name says.
  assert.match(JSON.stringify(tasks[0]!.body), /Also assigned in Trello to Ben Okafor/)
  assert.equal(tasks[1]!.parent_id, tasks[0]!.id)
  // Paired people are put on the project; the comment stays the importer's row.
  const on = await owner<
    { actor_id: string }[]
  >`select actor_id from project_member where project_id = ${project_id} and deleted_at is null`
  assert.ok(on.some((m) => m.actor_id === ana) && on.some((m) => m.actor_id === ben))
  const [cm] = await owner<{ author_id: string; said_as: string; origin: string }[]>`
    select author_id, said_as, origin::text from comment where object_id = ${tasks[0]!.id}`
  assert.deepEqual(cm, { author_id: me.ctx.actorId, said_as: 'Ana', origin: 'import' })

  // Sent again — a paused import chosen again — nothing comes twice.
  const have = await call('/import/linear/have', me.token, { project_id, numbers: [], origins: ['c17', 'item1', 'c18'] })
  assert.deepEqual(((await have.json()) as { origins: string[] }).origins.sort(), ['c17', 'item1'])
  const twice = await call('/import/linear/issues', me.token, { project_id, issues: page })
  assert.equal(((await twice.json()) as { written: number }).written, 0)

  // How far, and what only the browser knows, for the report.
  assert.equal((await call('/import/linear/progress', me.token, { progress: { board1: { project_id, issues: 2 } } })).status, 200)
  assert.equal((await call('/import/linear/report', me.token, { add: { comments_older: 1, files_withheld: 2 } })).status, 200)
  assert.equal((await call('/import/linear/report', me.token, { add: { anything: 3 } })).status, 400)
  assert.equal((await call('/import/linear/end', me.token, {})).status, 200)

  const listed = (await (await call('/import', me.token)).json()) as {
    imports: { id: string; state: string; report: Record<string, number>; progress: Record<string, { issues: number }> }[]
  }
  const mine = listed.imports.find((i) => i.id === id)!
  assert.equal(mine.state, 'done')
  assert.equal(mine.progress.board1!.issues, 2)
  assert.deepEqual(mine.report, { projects: 1, several: 1, tasks: 2, comments: 1, named: 1, comments_older: 1, files_withheld: 2 })
  // Ended, its doors are shut and the hand-made task is the project's again.
  assert.equal((await call('/import/linear/issues', me.token, { project_id, issues: [issue('c99')] })).status, 403)
  assert.equal((await call(`/projects/${project_id}/tasks`, me.token, { title: 'By hand' })).status, 201)
  // And said in the audit log, with what came.
  const audit = (await (await call('/audit?type=integrations', me.token)).json()) as {
    events: { kind: string; meta: { report?: { tasks: number } } }[]
  }
  const ended = audit.events.find((e) => e.kind === 'import.end')
  assert.equal(ended?.meta.report?.tasks, 2)
  assert.ok(audit.events.some((e) => e.kind === 'import.start'))
})

test('one person on a task unless the import’s project says several: the rest are named', async () => {
  const me = await makeOwner()
  const ana = await member(me, 'Ana')
  const ben = await member(me, 'Ben')
  const { id } = (await (await start(me, { people: { a: ana, b: ben } })).json()) as { id: string }
  const { project_id } = (await (
    await call('/import/linear/project', me.token, {
      team: { id: 'board1', key: '', name: 'Board' },
      states: [{ id: 'l', name: 'To do', type: 'unstarted', position: 0 }],
      cycles: [],
    })
  ).json()) as { project_id: string }
  const both = [
    { key: 'a', name: 'Ana', email: null },
    { key: 'b', name: 'Ben', email: null },
  ]
  await call('/import/linear/issues', me.token, { project_id, issues: [issue('c1', { assignees: both })] })
  const [t] = await owner<{ assignee_ids: string[]; body: unknown }[]>`select assignee_ids, body from task where project_id = ${project_id}`
  assert.deepEqual(t!.assignee_ids, [ana])
  assert.match(JSON.stringify(t!.body), /Also assigned in Trello to Ben\./)
  await call(`/import/linear/${id}/stop`, me.token, {})
})

test('the worker never claims a file import, and an API import never takes a session’s pages', async () => {
  const me = await makeOwner()
  const { id } = (await (await start(me)).json()) as { id: string }
  const claimed = await owner<{ id: string }[]>`select id from linear_import_claim() where id = ${id}`
  assert.equal(claimed.length, 0)
  await call(`/import/linear/${id}/stop`, me.token, {})
  // An API import running: the session's pages are not its.
  const [made] = await owner<{ id: string }[]>`
    insert into linear_import (id, workspace_id, actor_id, teams, source)
    values (gen_random_uuid(), ${me.workspaceId}, ${me.ctx.actorId}, '[]', 'linear') returning id`
  assert.equal(
    (await call('/import/linear/project', me.token, { team: { id: 'x', key: '', name: 'X' }, states: [], cycles: [] })).status,
    403,
  )
  await owner`update linear_import set state = 'failed' where id = ${made!.id}`
})

test('Bring attachments off is nothing fetched', () => {
  const job = (options: Claimed['options']) =>
    ({
      id: crypto.randomUUID(),
      workspace_id: '',
      actor_id: '',
      key_enc: null,
      source: 'linear',
      teams: [],
      progress: {},
      options,
    }) as Claimed
  assert.equal(kitOf(job({ attachments: false })).files, false)
  assert.equal(kitOf(job({})).files, true)
  assert.equal(kitOf(job(null)).files, true)
})

/* --------------------------------------------- what the review found */

const team = (id = 'board1') => ({
  team: { id, key: '', name: 'Board' },
  states: [{ id: 'l', name: 'To do', type: 'unstarted', position: 0 }],
  cycles: [],
})
const madeProject = async (token: string, id = 'board1') =>
  ((await (await call('/import/linear/project', token, team(id))).json()) as { project_id: string }).project_id

test('the apps’ door answers only the three sources they decode; every source is /import’s', async () => {
  const me = await makeOwner()
  const { id } = (await (await start(me)).json()) as { id: string }
  await owner`insert into linear_import (id, workspace_id, actor_id, teams, source, state)
              values (gen_random_uuid(), ${me.workspaceId}, ${me.ctx.actorId}, '[]', 'jira', 'done')`
  const old = (await (await call('/import/linear', me.token)).json()) as { imports: Record<string, unknown>[] }
  assert.ok(old.imports.length >= 1)
  for (const i of old.imports) {
    assert.ok(['linear', 'jira', 'asana'].includes(i.source as string), String(i.source))
    // And no field the apps did not ship with.
    assert.deepEqual(Object.keys(i).sort(), ['created_at', 'error', 'finished_at', 'id', 'progress', 'source', 'state', 'teams'])
  }
  const every = (await (await call('/import', me.token)).json()) as { imports: { id: string; source: string; mine: boolean }[] }
  assert.ok(every.imports.some((i) => i.id === id && i.source === 'trello' && i.mine))
  await call(`/import/linear/${id}/stop`, me.token, {})
})

test('a paused file import takes no page until Go on with the same file, holds its project only while pages come, and lapses', async () => {
  const me = await makeOwner()
  const { id } = (await (await start(me)).json()) as { id: string }
  const project_id = await madeProject(me.token)
  // While pages come, nobody numbers a task by hand in it.
  assert.equal((await call(`/projects/${project_id}/tasks`, me.token, { title: 'By hand' })).status, 409)
  // A board not chosen on the start is not this import's to take up.
  assert.equal((await call('/import/linear/project', me.token, team('board2'))).status, 403)

  // Ten minutes with no page: paused.
  await owner`update linear_import set last_turn_at = now() - interval '11 minutes', created_at = now() - interval '11 minutes' where id = ${id}`
  const read = async () =>
    (
      (await (await call('/import', me.token)).json()) as {
        imports: { id: string; paused: boolean; state: string; error: string | null }[]
      }
    ).imports.find((i) => i.id === id)!
  assert.equal((await read()).paused, true)
  // Its project is the team's again meanwhile — the import's numbers are reserved above the counter.
  assert.equal((await call(`/projects/${project_id}/tasks`, me.token, { title: 'Meanwhile' })).status, 201)
  // A page from a tab left open is not a choice to go on.
  assert.equal((await call('/import/linear/issues', me.token, { project_id, issues: [issue('late')] })).status, 403)
  const other = await call(`/import/linear/${id}/resume`, me.token, { fingerprint: OTHER })
  assert.equal(other.status, 409)
  assert.equal(((await other.json()) as { error: { message: string } }).error.message, 'That isn’t the file this import started with.')
  const imp = await issueAccessToken({ sub: me.ctx.actorId, workspace_id: me.workspaceId, via: 'import', imp: id })
  assert.equal((await call(`/import/linear/${id}/resume`, imp, { fingerprint: FINGER })).status, 403)
  assert.equal((await call(`/import/linear/${id}/resume`, me.token, { fingerprint: FINGER })).status, 200)
  assert.equal((await read()).paused, false)
  assert.equal((await call('/import/linear/issues', me.token, { project_id, issues: [issue('late')] })).status, 200)

  // Half an hour without a page, it has ended: the workspace may start another.
  await owner`update linear_import set last_turn_at = now() - interval '31 minutes' where id = ${id}`
  const ended = await read()
  assert.equal(ended.state, 'failed')
  assert.match(ended.error ?? '', /Paused for half an hour/)
  const [line] = await owner`select 1 from activity_event where action = 'import.end' and meta->>'import_id' = ${id}`
  assert.ok(line)
  assert.equal((await start(me)).status, 202)
})

test('the workspace’s owner may stop a file import its starter can no longer, once handed over; a member may not', async () => {
  const me = await makeOwner()
  const { id } = (await (await start(me)).json()) as { id: string }
  const member = await addPerson(me.ctx, me.workspaceId, 'member')
  assert.equal((await call(`/import/linear/${id}/stop`, await inTheirSession(member.actorId, me.workspaceId), {})).status, 404)
  const second = await member2Owner(me)
  // The new owner sees it, to stop it.
  const seen = (await (await call('/import', second)).json()) as { imports: { id: string; mine: boolean }[] }
  assert.ok(seen.imports.some((i) => i.id === id && !i.mine))
  assert.equal((await call(`/import/linear/${id}/stop`, second, {})).status, 200)
  const [row] = await owner<{ state: string }[]>`select state from linear_import where id = ${id}`
  assert.equal(row!.state, 'failed')
})

/* The workspace handed to somebody else: its starter is a member now, and the new owner signed in. */
async function member2Owner(me: Awaited<ReturnType<typeof makeOwner>>): Promise<string> {
  const other = await makeOwner()
  await owner`update membership set role = 'member' where workspace_id = ${me.workspaceId} and actor_id = ${me.ctx.actorId}`
  await owner`insert into membership (id, workspace_id, actor_id, role, joined_at)
              values (gen_random_uuid(), ${me.workspaceId}, ${other.ctx.actorId}, 'owner', now())`
  return inTheirSession(other.ctx.actorId, me.workspaceId)
}

/* Signed in: an import is stopped by a person in a session of their own. */
const inTheirSession = async (actorId: string, workspaceId: string) => (await startSession(actorId, workspaceId, {}, null)).access_token

test('an email in a file’s page assigns nobody: only Who’s who does', async () => {
  const me = await makeOwner()
  const colleague = await makeOwner()
  const email = (await owner<{ email: string }[]>`select email::text from app_user where actor_id = ${colleague.ctx.actorId}`)[0]!.email
  await owner`insert into membership (id, workspace_id, actor_id, role, joined_at) values (gen_random_uuid(), ${me.workspaceId}, ${colleague.ctx.actorId}, 'member', now())`
  const { id } = (await (await start(me)).json()) as { id: string }
  const project_id = await madeProject(me.token)
  await call('/import/linear/issues', me.token, { project_id, issues: [issue('c1', { assignee: { email, name: 'Colleague' } })] })
  const [t] = await owner<{ assignee_ids: string[]; body: unknown }[]>`select assignee_ids, body from task where project_id = ${project_id}`
  assert.deepEqual(t!.assignee_ids, [])
  assert.match(JSON.stringify(t!.body), /Assigned in Trello to Colleague/)
  const on = await owner`select 1 from project_member where project_id = ${project_id} and actor_id = ${colleague.ctx.actorId}`
  assert.equal(on.length, 0)
  await call(`/import/linear/${id}/stop`, me.token, {})
})

test('a number somebody took in a project taken up again is said, and its parts stay behind with it', async () => {
  const me = await makeOwner()
  const { id } = (await (await start(me)).json()) as { id: string }
  const project_id = await madeProject(me.token)
  // A task somebody made with number 17, between two imports of the board.
  await owner`insert into task (id, workspace_id, project_id, author_id, title, sort_key, number)
              values (gen_random_uuid(), ${me.workspaceId}, ${project_id}, ${me.ctx.actorId}, 'Somebody’s own', 'a0', 17)`
  const wrote = await call('/import/linear/issues', me.token, {
    project_id,
    issues: [
      issue('c17', { number: 17 }),
      issue('item', { parentOrigin: 'c17', title: 'An item of card 17' }),
      issue('c18', { number: 18 }),
    ],
  })
  assert.equal(((await wrote.json()) as { written: number }).written, 1)
  const titles = (await owner<{ title: string }[]>`select title from task where project_id = ${project_id} order by number`).map(
    (t) => t.title,
  )
  assert.deepEqual(titles, ['Somebody’s own', 'Card c18'])
  const [row] = await owner<{ report: Record<string, number>; taken: number[] }[]>`select report, taken from linear_import where id = ${id}`
  assert.equal(row!.report.numbers_taken, 1)
  assert.equal(row!.report.parts_left, 1)
  assert.deepEqual(row!.taken, [17])
  await call(`/import/linear/${id}/stop`, me.token, {})
})

test('a source with no reader built is not started', async () => {
  const me = await makeOwner()
  assert.equal((await start(me, { source: 'notion' })).status, 400)
})

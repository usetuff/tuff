import './storageOfItsOwn.js'
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { TaskPage } from '@tracker/shared-schema'

process.env.GITHUB_WEBHOOK_SECRET = 'test-secret'

const { app } = await import('../src/http/routes.js')
const { addPerson, alone, aloneFrom, asTableOwner, bearerFor, closeDb, makeOwner, makeProject, uuidv7 } = await import('./helpers.js')
const { withActor } = await import('../src/db.js')
const { githubWork } = await import('../src/githubWork.js')
const { tellMarks } = await import('../src/pullMarks.js')
const { closeRealtime, subscribe } = await import('../src/realtime.js')
const { buildExport } = await import('../src/workspaceExport.js')

/*
 * The pull request a task's row and card say:
 * which one, to whom, where it must never
 * go, and that open lists hear it change.
 */
/* As in `github.test.ts`: one queue, and a stand-in for GitHub of this file's own. */
const letGo = await aloneFrom('github-out')
after(async () => {
  await letGo()
  await rm(process.env.STORAGE_DIR!, { recursive: true, force: true })
  await closeRealtime()
  await closeDb()
})

type Mark = { host: string; number: number; url: string; state: string; draft: boolean; count: number }
type Row = { id: string; pull?: Mark | null }

const call = async (token: string | null, method: string, path: string, body?: unknown) => {
  const r = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, any> }
}

const some = () => Math.floor(Math.random() * 1e9) + 1

/** A project linked to a GitHub repository, with three lists and two tasks. */
async function scene() {
  const owner = await makeOwner()
  const { ctx, workspaceId, token } = owner
  const project = await makeProject(ctx, workspaceId, 'Web')
  const [todo, review, done] = [uuidv7(), uuidv7(), uuidv7()]
  const [task, other] = [uuidv7(), uuidv7()]
  const installation = some()
  const repo = some()
  const link = uuidv7()
  const key = await withActor(ctx.actorId, workspaceId, async (tx) => {
    for (const [id, name, icon, k, finishes] of [
      [todo, 'Todo', 'open', 'a0', false],
      [review, 'In review', 'review', 'a1', false],
      [done, 'Done', 'done', 'a2', true],
    ] as const) {
      await tx`insert into task_list (id, workspace_id, project_id, author_id, name, icon, sort_key, finishes)
               values (${id}, ${workspaceId}, ${project}, ${ctx.actorId}, ${name}, ${icon}, ${k}, ${finishes})`
    }
    await tx`insert into task (id, workspace_id, project_id, author_id, title, sort_key, list_id, due_on)
             values (${task}, ${workspaceId}, ${project}, ${ctx.actorId}, 'Sign in', 'a0', ${todo}, '2026-12-20')`
    await tx`insert into task (id, workspace_id, project_id, author_id, title, sort_key, list_id)
             values (${other}, ${workspaceId}, ${project}, ${ctx.actorId}, 'Sign out', 'a1', ${todo})`
    const [p] = await tx<{ key: string }[]>`select key from project where id = ${project}`
    return p!.key
  })
  const install = uuidv7()
  await asTableOwner()`
    insert into github_install (id, workspace_id, installation_id, account_login, account_type, installed_by)
    values (${install}, ${workspaceId}, ${installation}, 'acme', 'Organization', ${ctx.actorId})`
  await asTableOwner()`
    insert into github_link (id, workspace_id, project_id, install_id, repo_id, repo_name, private, linked_by)
    values (${link}, ${workspaceId}, ${project}, ${install}, ${repo}, 'acme/web', true, ${ctx.actorId})`
  const numbers = await asTableOwner()<{ id: string; number: number }[]>`select id, number from task where project_id = ${project}`
  const handle = (id: string) => `${key}-${numbers.find((n) => n.id === id)!.number}`

  /* Straight into the tables, as the webhook leaves them. */
  const pull = async (on: string, number: number, state: string, draft = false, minutesAgo = 0) => {
    const id = uuidv7()
    await asTableOwner()`
      insert into github_pull (id, workspace_id, project_id, link_id, number, title, url, author_login, head_ref, state, draft, updated_at)
      values (${id}, ${workspaceId}, ${project}, ${link}, ${number}, 'SECRET TITLE', ${`https://github.com/acme/web/pull/${number}`},
              'secret-author', 'secret-branch', ${state}, ${draft}, now() - make_interval(mins => ${minutesAgo}))`
    await asTableOwner()`
      insert into github_pull_task (workspace_id, project_id, pull_id, task_id, closes)
      values (${workspaceId}, ${project}, ${id}, ${on}, false)`
    return id
  }
  const list = async (as = token, at = project, query = ''): Promise<Row[]> => {
    const r = await call(as, 'GET', `/api/projects/${at}/tasks${query}`)
    assert.equal(r.status, 200, JSON.stringify(r.body))
    TaskPage.parse(r.body)
    return r.body.tasks as Row[]
  }
  const markOf = async (id = task, as = token, at = project, query = '') => (await list(as, at, query)).find((t) => t.id === id)?.pull
  return { ...owner, project, task, other, todo, review, done, link, installation, repo, handle, pull, list, markOf }
}

/** A repository on another host, linked to a project, and a change of it on a task. */
async function change(s: Awaited<ReturnType<typeof scene>>, host: 'gitlab' | 'gitea', on: string, number: number, state: string) {
  const [had] = await asTableOwner()<{ id: string }[]>`select id from forge_link where project_id = ${s.project} and host = ${host}`
  const link = had?.id ?? uuidv7()
  if (!had) {
    await asTableOwner()`
      insert into forge_link (id, workspace_id, project_id, host, base_url, web_url, repo_id, repo_name, private, linked_by, deleted_at)
      values (${link}, ${s.workspaceId}, ${s.project}, ${host}, 'https://git.example.com', 'https://git.example.com/acme/web', ${some()},
              'acme/web', true, ${s.ctx.actorId}, now())`
  }
  const id = uuidv7()
  await asTableOwner()`
    insert into forge_change (id, workspace_id, project_id, link_id, number, title, url, state, draft)
    values (${id}, ${s.workspaceId}, ${s.project}, ${link}, ${number}, 'SECRET TITLE', ${`https://git.example.com/acme/web/${number}`}, ${state}, false)`
  await asTableOwner()`
    insert into forge_change_task (workspace_id, project_id, change_id, task_id, closes)
    values (${s.workspaceId}, ${s.project}, ${id}, ${on}, false)`
}

test('the list says the one that matters most and how many, in every way it is read, and only what the mark draws', async () => {
  const s = await scene()
  assert.equal(await s.markOf(), null, 'none: null, not a mark')

  await s.pull(s.task, 11, 'closed')
  assert.deepEqual(await s.markOf(), {
    host: 'github',
    number: 11,
    url: 'https://github.com/acme/web/pull/11',
    state: 'closed',
    draft: false,
    count: 1,
  })
  /* Each more to the point than the last, though changed longer ago. */
  await s.pull(s.task, 12, 'merged', false, 10)
  assert.deepEqual([(await s.markOf())?.number, (await s.markOf())?.count], [12, 2])
  await s.pull(s.task, 13, 'open', true, 20)
  assert.deepEqual([(await s.markOf())?.number, (await s.markOf())?.draft, (await s.markOf())?.count], [13, true, 3])
  await s.pull(s.task, 14, 'open', false, 30)
  const four = await s.markOf()
  assert.deepEqual([four?.number, four?.state, four?.draft, four?.count], [14, 'open', false, 4])
  /* Among the same, the one that changed last. */
  await s.pull(s.task, 15, 'open', false, 5)
  assert.equal((await s.markOf())?.number, 15)

  for (const query of [
    '?by=list',
    `?list=${s.todo}`,
    '?order=created',
    '?order=votes',
    '?dated=1',
    '?from=2026-12-01&to=2026-12-31',
    '?pictures=1&limit=500',
  ]) {
    assert.equal((await s.markOf(s.task, s.token, s.project, query))?.count, 5, query)
  }
  assert.equal(await s.markOf(s.other), null, 'its neighbour has none')

  /* The row a write hands back is the list's row. */
  const changed = await call(s.token, 'PATCH', `/api/tasks/${s.task}`, { title: 'Sign in, again' })
  assert.equal(changed.body.task.pull.number, 15)
  assert.equal(changed.body.task.pull.count, 5)

  const said = JSON.stringify(await s.list())
  assert.doesNotMatch(said, /SECRET TITLE|secret-branch|secret-author/)
})

test('GitLab, Gitea and GitHub are one mark', async () => {
  const s = await scene()
  await change(s, 'gitlab', s.task, 7, 'open')
  assert.deepEqual(await s.markOf(), {
    host: 'gitlab',
    number: 7,
    url: 'https://git.example.com/acme/web/7',
    state: 'open',
    draft: false,
    count: 1,
  })
  await change(s, 'gitea', s.other, 3, 'merged')
  assert.deepEqual([(await s.markOf(s.other))?.host, (await s.markOf(s.other))?.state], ['gitea', 'merged'])
  /* A project that changed its code host has both; they are weighed together. */
  await s.pull(s.other, 21, 'open')
  assert.deepEqual([(await s.markOf(s.other))?.host, (await s.markOf(s.other))?.count], ['github', 2])
})

test('a list says a pull request only to whoever sees it on the task', async () => {
  const s = await scene()
  await s.pull(s.task, 31, 'open')
  await change(s, 'gitlab', s.task, 32, 'open')
  const elsewhere = await makeProject(s.ctx, s.workspaceId, 'Elsewhere')
  const both = await addPerson(s.ctx, s.workspaceId, 'member', [s.project, elsewhere])
  const one = await addPerson(s.ctx, s.workspaceId, 'member', [elsewhere])
  const bothT = await bearerFor(both.actorId, s.workspaceId)
  const oneT = await bearerFor(one.actorId, s.workspaceId)
  assert.equal((await s.markOf(s.task, bothT))?.count, 2)
  assert.equal(
    (await call(oneT, 'GET', `/api/projects/${s.project}/tasks`)).body.tasks?.length ?? 0,
    0,
    'not on the project: no row at all',
  )

  /* Moved to a project somebody else is on: its repository is still the first one's. */
  await asTableOwner()`update task set project_id = ${elsewhere}, list_id = null where id = ${s.task}`
  const onTask = async (token: string) => {
    const r = await call(token, 'GET', `/api/tasks/${s.task}`)
    assert.equal(r.status, 200)
    return r.body.github.pulls.length + r.body.forge.changes.length
  }
  assert.equal(await onTask(bothT), 2)
  assert.equal((await s.markOf(s.task, bothT, elsewhere))?.count, 2)
  assert.equal(await onTask(oneT), 0)
  assert.equal(await s.markOf(s.task, oneT, elsewhere), null, 'the list says no more than the task')

  /* Another workspace of the same person: neither the task nor what it names. */
  const stranger = await makeOwner()
  assert.equal((await call(stranger.token, 'GET', `/api/projects/${elsewhere}/tasks`)).body.tasks?.length ?? 0, 0)
})

test('the board shared by a link, webhooks and the export carry none of it', async () => {
  const s = await scene()
  await s.pull(s.task, 987_654, 'open')
  const NONE = /987654|github\.com\/acme|SECRET TITLE|secret-branch|"pull"/

  const on = await call(s.token, 'PUT', `/api/projects/${s.project}/public`, { public: true })
  assert.equal(on.status, 200, JSON.stringify(on.body))
  const link = on.body.token as string
  const [n] = await asTableOwner()<{ number: number }[]>`select number from task where id = ${s.task}`
  for (const path of [
    `/api/public/boards/${link}`,

    `/api/public/boards/${link}/tasks/${n!.number}`,
  ]) {
    const r = await call(null, 'GET', path)
    assert.equal(r.status, 200, `${path} ${JSON.stringify(r.body)}`)
    const said = JSON.stringify(r.body)
    assert.match(said, /Sign in/, path)
    assert.doesNotMatch(said, NONE, path)
  }

  await withActor(
    s.ctx.actorId,
    s.workspaceId,
    (tx) => tx`
      insert into webhook (id, workspace_id, url, events, secret_enc, created_by)
      values (${uuidv7()}, ${s.workspaceId}, 'https://example.com/all', '{}', 'whs_x', ${s.ctx.actorId})`,
  )
  assert.equal((await call(s.token, 'PATCH', `/api/tasks/${s.task}`, { title: 'Sign in here', list_id: s.review })).status, 200)
  const sent = await asTableOwner()<{ payload: unknown }[]>`select payload from webhook_delivery where workspace_id = ${s.workspaceId}`
  assert.ok(sent.length > 0)
  assert.doesNotMatch(JSON.stringify(sent), NONE)

  const press = await call(s.token, 'POST', '/api/workspace/export', { password: 'correct-horse-battery-staple' })
  assert.equal(press.status, 202, JSON.stringify(press.body))
  await buildExport({ id: press.body.id, workspace_id: s.workspaceId, actor_id: s.ctx.actorId })
  const [made] = await asTableOwner()<{ storage_key: string | null; state: string }[]>`
    select storage_key, state from workspace_export where id = ${press.body.id}`
  assert.equal(made?.state, 'ready')
  const { ZipReader } = await import('../src/zip.js')
  const { ENTRY_NAMES } = await import('../src/archive.js')
  const path = join(process.env.STORAGE_DIR!, made!.storage_key!)
  assert.ok((await readFile(path)).length > 0)
  const zip = await ZipReader.open(path, { names: ENTRY_NAMES })
  const all: string[] = []
  for (const name of zip.entries.keys()) if (!name.startsWith('files/')) all.push((await zip.read(name)).toString('utf8'))
  assert.match(all.join('\n'), /Sign in here/)
  assert.doesNotMatch(all.join('\n'), NONE)
})

test('a change to what the mark says is told to the project, and nothing else about a pull request is', async () => {
  const s = await scene()
  /* Already done, so nothing GitHub says moves it and only the mark can tell. */
  await asTableOwner()`update task set list_id = ${s.done}, completed_at = now() where id = ${s.task}`
  const told: { object_id: string }[] = []
  const stop = await subscribe(`project:${s.project}`, (e) => {
    if (e.kind === 'task.update') told.push(e.payload as { object_id: string })
  })
  const says = async (action: string, over: Record<string, unknown> = {}, changes: Record<string, unknown> = {}) => {
    told.length = 0
    const body = JSON.stringify({
      action,
      installation: { id: s.installation },
      repository: { id: s.repo, full_name: 'acme/web', default_branch: 'main' },
      pull_request: {
        number: 5,
        title: `Errors (${s.handle(s.task)})`,
        body: '',
        html_url: 'https://github.com/acme/web/pull/5',
        state: 'open',
        draft: true,
        merged: false,
        user: { login: 'yuri' },
        head: { ref: 'errors', sha: 'a'.repeat(40), repo: { id: s.repo } },
        author_association: 'MEMBER',
        ...over,
      },
      changes,
    })
    const r = await app.request('/hooks/github', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-github-event': 'pull_request',
        'x-github-delivery': uuidv7(),
        'x-hub-signature-256': `sha256=${createHmac('sha256', 'test-secret').update(body).digest('hex')}`,
      },
      body,
    })
    assert.equal(r.status, 202)
    await alone('github', () => githubWork(20, '0'))
    await new Promise((done) => setTimeout(done, 300))
    return told.map((t) => t.object_id).sort()
  }
  try {
    assert.deepEqual(await says('opened'), [s.task])
    assert.equal((await s.markOf())?.draft, true)
    assert.deepEqual(await says('ready_for_review', { draft: false }), [s.task])
    assert.equal((await s.markOf())?.draft, false)
    assert.deepEqual(await says('synchronize', { draft: false, head: { ref: 'errors', sha: 'b'.repeat(40), repo: { id: s.repo } } }), [])
    assert.deepEqual(await says('edited', { draft: false, title: `Better words (${s.handle(s.task)})` }), [])
    /* It names another task as well: that one alone is news. */
    const two = { draft: false, title: `${s.handle(s.task)} ${s.handle(s.other)}` }
    assert.deepEqual(await says('edited', two), [s.other])
    /* Closed without merging moves no card, and both rows say it. */
    assert.deepEqual(await says('closed', { ...two, state: 'closed' }), [s.task, s.other].sort())
    assert.equal((await s.markOf())?.state, 'closed')
    /* No longer named: its mark goes. */
    assert.deepEqual(await says('edited', { draft: false, state: 'closed', title: s.handle(s.task) }, { title: { from: two.title } }), [
      s.other,
    ])
    assert.equal(await s.markOf(s.other), null)
  } finally {
    stop()
  }
})

test('a merge or a change on any host is told by the same rule, to the project the task is in now', async () => {
  const s = await scene()
  const elsewhere = await makeProject(s.ctx, s.workspaceId, 'Elsewhere')
  await asTableOwner()`update task set project_id = ${elsewhere}, list_id = null where id = ${s.other}`
  const told: string[] = []
  const stops = [
    await subscribe(`project:${s.project}`, (e) => told.push(`here ${(e.payload as { object_id: string }).object_id}`)),
    await subscribe(`project:${elsewhere}`, (e) => told.push(`there ${JSON.stringify(e.payload)}`)),
  ]
  try {
    await withActor(s.ctx.actorId, s.workspaceId, (tx) =>
      tellMarks(
        tx,
        { state: 'open', draft: false, url: 'https://git.example.com/1', tasks: [s.task, s.other] },
        { state: 'merged', draft: false, url: 'https://git.example.com/1', tasks: [s.task, s.other] },
      ),
    )
    await new Promise((done) => setTimeout(done, 300))
    assert.equal(told.length, 2)
    assert.ok(told.includes(`here ${s.task}`))
    /* The fact and the id travel: not the number, the state or the address. */
    const there = told.find((t) => t.startsWith('there'))!
    assert.match(there, new RegExp(s.other))
    assert.doesNotMatch(there, /git\.example|merged/)
  } finally {
    for (const stop of stops) stop()
  }
})

import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, generateKeyPairSync } from 'node:crypto'

/* The app's secrets, before anything reads the environment. */
process.env.GITHUB_WEBHOOK_SECRET = 'test-secret'
process.env.GITHUB_APP_ID = '1'
process.env.GITHUB_PRIVATE_KEY = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({
  type: 'pkcs1',
  format: 'pem',
}) as string

const { app } = await import('../src/http/routes.js')
const { githubWork } = await import('../src/githubWork.js')
const { githubOut } = await import('../src/githubIssues.js')
const { sealSecret } = await import('../src/github.js')
const { MERGE } = await import('../src/http/pullMerge.js')
const { asAuthActor, asWorker, withActor, withoutActor } = await import('../src/db.js')
const { issueApiToken, startSession } = await import('../src/auth/flows.js')
const { closeRealtime } = await import('../src/realtime.js')
const { addManager, addPerson, alone, aloneFrom, asTableOwner, bearerFor, closeDb, makeOwner, makeProject, uuidv7 } = await import(
  './helpers.js'
)

/*
 * Several repositories on one project.
 *
 * Two repositories that both have a #12, over and over: what is asked of
 * every path is that the other one's #12 is never touched. GitHub is a
 * stand-in that keeps each repository's issues apart, as GitHub does.
 */
MERGE.settle = 0
/* As in `github.test.ts`: one queue, and a stand-in for GitHub of this file's own. */
const letGo = await aloneFrom('github-out')
after(async () => {
  await letGo()
  await closeRealtime()
  await closeDb()
})

/* ------------------------------------------------------------ fake GitHub */

type Json = Record<string, any>
const sent: { method: string; path: string; body: Json | null }[] = []
type Repo = { id: number; full_name: string; private: boolean }
/* What each installation was given, and each repository's own issues and pull requests. */
const given = new Map<number, Repo[]>()
const issues = new Map<string, Map<number, Json>>()
const pulls = new Map<string, Json>()
const commentsOn = new Map<string, Json[]>()
const under = new Map<number, number>()
/* An issue transferred: `repository#number`, and where it is now. GitHub answers a 301. */
const moved = new Map<string, { id: number; number: number }>()
let lastId = 9_000_000
const issuesOf = (repo: string) => {
  if (!issues.has(repo)) issues.set(repo, new Map())
  return issues.get(repo)!
}
const put = (repo: string, number: number, over: Json = {}) => {
  const i = {
    id: ++lastId,
    number,
    title: `#${number} of ${repo}`,
    body: '',
    state: 'open',
    state_reason: null,
    assignees: [],
    labels: [],
    repository_url: `https://api.github.com/repos/${repo}`,
    sub_issues_summary: { total: 0 },
    ...over,
  }
  issuesOf(repo).set(number, i)
  return i
}
const real = globalThis.fetch
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (!url.startsWith('https://api.github.com')) return real(input, init)
  /* A repository asked for by its id is written down under the name it has
     now, which is what GitHub goes by: an old name is somebody else's. */
  const path = url.slice('https://api.github.com'.length).replace(/^\/repositories\/(\d+)(?=\/)/, (whole, id) => {
    const r = [...given.values()].flat().find((x) => x.id === Number(id))
    return r ? `/repos/${r.full_name}` : whole
  })
  const method = init?.method ?? 'GET'
  const body = init?.body ? (JSON.parse(String(init.body)) as Json) : null
  const from = /^\/repos\/([^/]+\/[^/]+)\/issues\/(\d+)(.*)$/.exec(path)
  const to = from && moved.get(`${from[1]}#${from[2]}`)
  if (to) {
    const at = `https://api.github.com/repositories/${to.id}/issues/${to.number}${from[3]}`
    /* Followed unless it is said not to be, as fetch does. */
    if (init?.redirect !== 'manual') return globalThis.fetch(at, init)
    return new Response(null, { status: 301, headers: { location: at } })
  }
  const auth = (new Headers(init?.headers).get('authorization') ?? '').replace(/^Bearer /, '')
  sent.push({ method, path, body })
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })
  const no = () => json({ message: 'Not Found' }, 404)
  const minted = /^\/app\/installations\/(\d+)\/access_tokens$/.exec(path)
  if (minted) return json({ token: `inst-${minted[1]}`, expires_at: new Date(Date.now() + 3600_000).toISOString() }, 201)
  if (path === '/app') return json({ slug: 'tuff' })
  if (path.startsWith('/installation/repositories')) {
    const mine = given.get(Number(auth.replace('inst-', ''))) ?? []
    return json({ total_count: mine.length, repositories: mine })
  }
  const byId = /^\/repositories\/(\d+)$/.exec(path)
  if (byId) {
    const r = [...given.values()].flat().find((x) => x.id === Number(byId[1]))
    return r ? json({ ...r, permissions: { push: true }, allow_squash_merge: true }) : no()
  }
  const at = /^\/repos\/([^/]+\/[^/?]+)(\/[^?]*)?/.exec(path)
  if (!at) return no()
  const [, repo, rest = ''] = at as unknown as [string, string, string | undefined]
  if (rest === '') return json({ permissions: { pull: true, push: auth.includes('writer') } })
  if (rest === '/issues' && method === 'GET') return json([...issuesOf(repo).values()].filter((i) => i.state === 'open'))
  if (rest === '/issues' && method === 'POST') {
    const number = Math.max(0, ...issuesOf(repo).keys()) + 1
    return json(
      put(repo, number, { title: body!.title, body: body!.body, labels: (body!.labels ?? []).map((name: string) => ({ name })) }),
      201,
    )
  }
  const one = /^\/issues\/(\d+)(\/[a-z_/]+)?$/.exec(rest)
  if (one) {
    const issue = issuesOf(repo).get(Number(one[1]))
    if (!issue) return no()
    if (!one[2]) {
      if (method === 'PATCH')
        Object.assign(issue, body, body!.labels ? { labels: body!.labels.map((name: string) => ({ name })) } : {}, { assignees: [] })
      return json(issue)
    }
    if (one[2] === '/comments') {
      const key = `${repo}#${one[1]}`
      if (method === 'GET') return json(commentsOn.get(key) ?? [])
      const c = { id: ++lastId, body: body!.body, user: { id: 1, type: 'Bot' } }
      commentsOn.set(key, [...(commentsOn.get(key) ?? []), c])
      return json(c, 201)
    }
    const all = [...issues.values()].flatMap((m) => [...m.values()])
    if (one[2] === '/parent') {
      const up = all.find((i) => i.id === under.get(issue.id))
      return up ? json(up) : no()
    }
    if (one[2] === '/sub_issues') {
      if (method === 'GET') return json(all.filter((i) => under.get(i.id) === issue.id))
      under.set(body!.sub_issue_id, issue.id)
      return json(issue, 201)
    }
    if (one[2] === '/sub_issue') {
      if (under.get(body!.sub_issue_id) !== issue.id) return no()
      under.delete(body!.sub_issue_id)
      return json(issue)
    }
    return json({})
  }
  const pr = /^\/pulls\/(\d+)(\/merge)?$/.exec(rest)
  if (pr) {
    const p = pulls.get(`${repo}#${pr[1]}`)
    if (!p) return no()
    if (pr[2]) {
      Object.assign(p, { merged: true, state: 'closed' })
      return json({ sha: 'f'.repeat(40), merged: true })
    }
    return json(p)
  }
  if (/^\/pulls\/\d+\/commits$/.test(rest)) return json([])
  if (rest.endsWith('/check-runs')) return json({ total_count: 0, check_runs: [] })
  return json({})
}) as typeof fetch

/* ---------------------------------------------------------------- set up */

const sign = (body: string) => `sha256=${createHmac('sha256', 'test-secret').update(body).digest('hex')}`
/* A signed webhook, and the worker applying it. */
async function told(event: string, payload: Json): Promise<void> {
  const body = JSON.stringify(payload)
  const r = await app.request('/hooks/github', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-github-event': event,
      'x-github-delivery': uuidv7(),
      'x-hub-signature-256': sign(body),
    },
    body,
  })
  assert.equal(r.status, 202)
  await alone('github', () => githubWork(50, '0'))
}
/* Everything owed to GitHub by this project, sent. */
const drained = (project: string) =>
  alone('github', async () => {
    for (let i = 0; i < 200; i++) {
      await githubOut(20)
      const [left] = await db<{ n: number }[]>`
        select count(*)::int as n from github_out where project_id = ${project} and done_at is null and tries < 5`
      if (!left!.n) return
    }
    assert.fail('the queue did not empty')
  })
const db = asTableOwner()

async function send(method: string, path: string, token: string, body?: unknown) {
  const r = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Json }
}
const said = (r: { status: number; body: Json }) => `${r.status} ${JSON.stringify(r.body)}`

/** A workspace with the app installed on three private repositories and a public one, and one project. */
async function world() {
  const { ctx, workspaceId, token } = await makeOwner()
  const project = await makeProject(ctx, workspaceId, 'Product')
  const installation = Math.floor(Math.random() * 1e9)
  const n = Math.floor(Math.random() * 1e9)
  const [web, api, docs, open] = ['web', 'api', 'docs', 'open'].map((name, i) => ({
    id: n + i,
    full_name: `acme/${name}${n}`,
    private: name !== 'open',
  })) as [Repo, Repo, Repo, Repo]
  given.set(installation, [web, api, docs, open])
  const [backlog, review, done] = [uuidv7(), uuidv7(), uuidv7()]
  await withActor(ctx.actorId, workspaceId, async (tx) => {
    for (const [id, icon, key, finishes] of [
      [backlog, 'backlog', 'a0', false],
      [review, 'review', 'a1', false],
      [done, 'done', 'a2', true],
    ] as const)
      await tx`insert into task_list (id, workspace_id, project_id, author_id, name, icon, sort_key, finishes)
               values (${id}, ${workspaceId}, ${project}, ${ctx.actorId}, ${icon}, ${icon}, ${key}, ${finishes})`
    await tx`insert into github_install (id, workspace_id, installation_id, account_login, account_type, installed_by)
             values (${uuidv7()}, ${workspaceId}, ${installation}, 'acme', 'Organization', ${ctx.actorId})`
  })
  const at = `/api/projects/${project}/github`
  const link = async (r: Repo, issues = true) => {
    const got = await send('PUT', `${at}/${r.id}`, token, { issues, confirm: r.full_name })
    assert.equal(got.status, 200, said(got))
    await drained(project)
  }
  const make = async (title: string, over: Json = {}) => {
    const got = await send('POST', `/api/projects/${project}/tasks`, token, { title, ...over })
    assert.equal(got.status, 201, said(got))
    await drained(project)
    return got.body.id as string
  }
  /* Which issue a task is, as `repository#number`. */
  const issueOf = async (task: string) => {
    const [g] = await db<{ repo_name: string; number: number }[]>`
      select l.repo_name, g.number from github_issue g join github_link l on l.id = g.link_id where g.task_id = ${task}`
    return g ? `${g.repo_name}#${g.number}` : null
  }
  const event = (r: Repo, over: Json) => ({
    installation: { id: installation },
    repository: { id: r.id, full_name: r.full_name, default_branch: 'main' },
    sender: { type: 'User', login: 'octo', id: 77 },
    ...over,
  })
  const tasks = () =>
    db<{ id: string; title: string; list_id: string | null; parent_id: string | null }[]>`
      select id, title, list_id, parent_id from task where project_id = ${project} and deleted_at is null order by created_at`
  const handle = async (task: string) =>
    (
      await db<{ h: string }[]>`select p.key || '-' || t.number as h from task t join project p on p.id = t.project_id where t.id = ${task}`
    )[0]!.h
  const pr = (r: Repo, number: number, over: Json = {}) => ({
    number,
    title: 'Work',
    body: '',
    html_url: `https://github.com/${r.full_name}/pull/${number}`,
    state: 'open',
    draft: false,
    merged: false,
    mergeable: true,
    mergeable_state: 'clean',
    user: { login: 'octo', avatar_url: null },
    head: { ref: 'work', sha: String(r.id % 10).repeat(40), label: 'acme:work', repo: { id: r.id } },
    base: { ref: 'main', sha: 'b'.repeat(40), repo: { id: r.id } },
    author_association: 'MEMBER',
    ...over,
  })
  return {
    ctx,
    workspaceId,
    token,
    project,
    web,
    api,
    docs,
    open,
    at,
    link,
    make,
    issueOf,
    event,
    tasks,
    handle,
    pr,
    backlog,
    review,
    done,
    installation,
  }
}
const wrote = (from: number, r: Repo) => sent.slice(from).filter((x) => x.method !== 'GET' && x.path.startsWith(`/repos/${r.full_name}/`))

/* ------------------------------------------------------------- the links */

test('a project links several repositories; one is as it was, and the older way speaks of the first', async () => {
  const s = await world()
  const read = async () => (await send('GET', s.at, s.token)).body
  assert.deepEqual(await read(), { link: null, links: [] })

  assert.equal((await send('PUT', s.at, s.token, { repo_id: s.web.id })).status, 200)
  assert.equal((await read()).links.length, 1)
  assert.equal((await send('PUT', `${s.at}/${s.api.id}`, s.token, {})).status, 200)
  const names = async () => (await read()).links.map((l: Json) => l.repo_name)
  assert.deepEqual(await names(), [s.web.full_name, s.api.full_name])

  // The first keeps its place when its sync is turned on, either way of asking, and nobody else's is touched.
  assert.equal((await send('PUT', s.at, s.token, { repo_id: s.web.id, issues: true })).status, 200)
  assert.equal((await send('PUT', `${s.at}/${s.web.id}`, s.token, { issues: true })).status, 200)
  const now = await read()
  assert.deepEqual(
    now.links.map((l: Json) => [l.repo_name, l.issues]),
    [
      [s.web.full_name, true],
      [s.api.full_name, false],
    ],
  )
  assert.deepEqual(now.link, now.links[0])
  // Its sync not said: as it was.
  assert.equal((await send('PUT', `${s.at}/${s.web.id}`, s.token, {})).status, 200)
  assert.equal((await read()).link.issues, true)

  // Another repository the older way comes instead of the first, and only of it.
  assert.equal((await send('PUT', s.at, s.token, { repo_id: s.docs.id })).status, 200)
  assert.deepEqual(await names(), [s.docs.full_name, s.api.full_name])
  assert.equal((await send('DELETE', s.at, s.token)).status, 204)
  assert.deepEqual(await names(), [s.api.full_name])
  assert.equal((await send('DELETE', `${s.at}/${s.api.id}`, s.token)).status, 204)
  assert.equal((await send('DELETE', `${s.at}/${s.api.id}`, s.token)).status, 404)
  assert.deepEqual(await names(), [])

  // Two at once the older way: one comes instead of the other, as it did.
  const two = await Promise.all([s.web, s.api].map((r) => send('PUT', s.at, s.token, { repo_id: r.id })))
  assert.deepEqual(
    two.map((r) => r.status),
    [200, 200],
  )
  assert.equal((await names()).length, 1)

  // A public one with its issues is confirmed by its name, whichever it is.
  assert.equal((await send('PUT', `${s.at}/${s.open.id}`, s.token, { issues: true })).body.error.code, 'confirm')
})

test('linking is held to who may: another project’s repository, a member, a token, a stranger, a repository nobody was given', async () => {
  const s = await world()
  await s.link(s.web, false)
  const other = await makeProject(s.ctx, s.workspaceId, 'Other')

  // One project a repository: neither moved nor shared.
  const taken = await send('PUT', `/api/projects/${other}/github/${s.web.id}`, s.token, {})
  assert.equal(taken.status, 409, said(taken))
  assert.equal(taken.body.error.code, 'conflict')
  // Held by the database too, two at once: one is linked and one is told.
  const both = await Promise.all([s.project, other].map((p) => send('PUT', `/api/projects/${p}/github/${s.api.id}`, s.token, {})))
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409])

  // A repository not given to the app, one that is no number, and another project's by unlinking.
  assert.equal((await send('PUT', `${s.at}/${s.web.id + 999}`, s.token, {})).status, 400)
  assert.equal((await send('PUT', `${s.at}/web`, s.token, {})).status, 400)
  assert.equal((await send('DELETE', `/api/projects/${other}/github/${s.web.id}`, s.token)).status, 404)

  // Somebody on the project who does not run it, an agent's token, and somebody of another workspace.
  const ben = await addPerson(s.ctx, s.workspaceId, 'member', [s.project])
  const benT = await bearerFor(ben.actorId, s.workspaceId)
  const agentT = await issueApiToken(s.ctx.actorId, s.workspaceId, 'Agent', [], 30)
  const stranger = await makeOwner()
  for (const t of [benT, agentT])
    for (const [m, r] of [
      ['PUT', s.docs],
      ['DELETE', s.web],
    ] as const)
      assert.equal((await send(m, `${s.at}/${r.id}`, t, {})).status, 403, `${m} ${r.full_name}`)
  // Who owns a workspace of their own finds nothing here: not a link, and no word that there is one.
  assert.equal((await send('PUT', `${s.at}/${s.docs.id}`, stranger.token, {})).status, 400)
  assert.equal((await send('DELETE', `${s.at}/${s.web.id}`, stranger.token)).status, 404)
  const theirs = await world()
  given.get(theirs.installation)!.push(s.docs)
  assert.equal((await send('PUT', `${s.at}/${s.docs.id}`, theirs.token, {})).status, 404)
  assert.deepEqual(
    (await send('GET', s.at, s.token)).body.links.filter((l: Json) => l.repo_id !== String(s.api.id)).map((l: Json) => l.repo_name),
    [s.web.full_name],
  )
  // Nor by whoever runs the project with no GitHub of their own that reaches it.
  const mia = await addManager(s.ctx, s.workspaceId, [s.project])
  const miaT = await bearerFor(mia.actorId, s.workspaceId)
  assert.equal((await send('PUT', `${s.at}/${s.docs.id}`, miaT, {})).status, 403)
  assert.equal((await send('PUT', `${s.at}/${s.docs.id}`, s.token, {})).status, 200)
  const read = (await send('GET', s.at, stranger.token)).body
  assert.deepEqual(read, { link: null, links: [] })
})

test('a project links at most twenty', async () => {
  const s = await world()
  const many = Array.from({ length: 21 }, (_, i) => ({ id: s.web.id + 100 + i, full_name: `acme/m${s.web.id + i}`, private: true }))
  given.set(s.installation, many)
  for (const r of many.slice(0, 20)) assert.equal((await send('PUT', `${s.at}/${r.id}`, s.token, {})).status, 200)
  const over = await send('PUT', `${s.at}/${many[20]!.id}`, s.token, {})
  assert.equal(over.status, 409)
  assert.match(over.body.error.message, /20 repositories/)
  // Nor by two pressed at once with room for one.
  assert.equal((await send('DELETE', `${s.at}/${many[0]!.id}`, s.token)).status, 204)
  const both = await Promise.all([many[0]!, many[20]!].map((r) => send('PUT', `${s.at}/${r.id}`, s.token, {})))
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409])
  // One it has is still changed.
  assert.equal((await send('PUT', `${s.at}/${many[3]!.id}`, s.token, { issues: true })).status, 200)
})

/* ------------------------------------------------------------ the issues */

test('#12 of one repository is never #12 of the other: imported, changed, commented, closed and deleted apart', async () => {
  const s = await world()
  put(s.web.full_name, 12, { title: 'Web twelve' })
  put(s.api.full_name, 12, { title: 'Api twelve' })
  await s.link(s.web)
  await s.link(s.api)
  const titles = (await s.tasks()).map((t) => t.title).sort()
  assert.deepEqual(titles, ['Api twelve', 'Web twelve'], 'each brought in once')
  const [web, api] = ['Web twelve', 'Api twelve'].map((t) => t) as [string, string]
  const id = async (t: string) => (await s.tasks()).find((x) => x.title === t)!.id
  const [webTask, apiTask] = [await id(web), await id(api)]
  assert.equal(await s.issueOf(webTask), `${s.web.full_name}#12`)
  assert.equal(await s.issueOf(apiTask), `${s.api.full_name}#12`)
  const url = (await send('GET', `/api/tasks/${apiTask}`, s.token)).body.github.issue.url
  assert.equal(url, `https://github.com/${s.api.full_name}/issues/12`)

  // Changed on GitHub: its own task.
  await told('issues', s.event(s.api, { action: 'edited', issue: { ...issuesOf(s.api.full_name).get(12), title: 'Api renamed' } }))
  assert.deepEqual((await s.tasks()).map((t) => t.title).sort(), ['Api renamed', 'Web twelve'])
  // Commented there: on its own.
  await told(
    'issue_comment',
    s.event(s.api, {
      action: 'created',
      issue: issuesOf(s.api.full_name).get(12),
      comment: { id: ++lastId, body: 'About the api', user: { id: 77, login: 'octo' } },
    }),
  )
  const commentsOf = async (t: string) =>
    (await db<{ n: number }[]>`select count(*)::int as n from comment where object_id = ${t} and deleted_at is null`)[0]!.n
  assert.deepEqual([await commentsOf(webTask), await commentsOf(apiTask)], [0, 1])

  // Changed here: only its own issue is written to.
  let from = sent.length
  assert.equal((await send('PATCH', `/api/tasks/${webTask}`, s.token, { title: 'Web from here' })).status, 200)
  await drained(s.project)
  assert.equal(issuesOf(s.web.full_name).get(12)!.title, 'Web from here')
  assert.notEqual(issuesOf(s.api.full_name).get(12)!.title, 'Web from here')
  assert.equal(wrote(from, s.api).length, 0)

  // Deleted on GitHub: its own task goes, the other stays.
  await told('issues', s.event(s.web, { action: 'deleted', issue: issuesOf(s.web.full_name).get(12) }))
  assert.deepEqual(
    (await s.tasks()).map((t) => t.id),
    [apiTask],
  )

  // Deleted here: its own issue is closed.
  from = sent.length
  assert.equal((await send('DELETE', `/api/tasks/${apiTask}`, s.token)).status, 200)
  await drained(s.project)
  assert.equal(issuesOf(s.api.full_name).get(12)!.state, 'closed')
  assert.equal(issuesOf(s.web.full_name).get(12)!.state, 'open')
  assert.equal(wrote(from, s.web).length, 0)
})

test('a new task’s issue is made in the chosen repository, else the first; a choice that is not this project’s is refused', async () => {
  const s = await world()
  await s.link(s.web)
  await s.link(s.api)
  await s.link(s.docs, false)
  assert.equal(await s.issueOf(await s.make('No choice')), `${s.web.full_name}#1`)
  const chosen = await s.make('For the api', { github_repo_id: s.api.id })
  assert.equal(await s.issueOf(chosen), `${s.api.full_name}#1`)

  // The first keeps its place through its sync going off and on.
  await s.link(s.web, false)
  assert.equal(await s.issueOf(await s.make('While it is off')), `${s.api.full_name}#2`)
  await s.link(s.web)
  assert.equal(await s.issueOf(await s.make('And on again')), `${s.web.full_name}#2`)

  // A subtask goes with its parent, whichever is first.
  const part = await s.make('A part', { parent_id: chosen })
  assert.equal(await s.issueOf(part), `${s.api.full_name}#3`)
  assert.equal(under.get(issuesOf(s.api.full_name).get(3)!.id), issuesOf(s.api.full_name).get(1)!.id)

  // Not kept in sync, another project's, nobody's, another workspace's, and a subtask's.
  const other = await world()
  await other.link(other.web)
  for (const [repo, over] of [
    [s.docs.id, {}],
    [s.open.id, {}],
    [other.web.id, {}],
    [s.api.id, { parent_id: chosen }],
  ] as const) {
    const r = await send('POST', `/api/projects/${s.project}/tasks`, s.token, { title: 'x', github_repo_id: repo, ...over })
    assert.equal(r.status, 400, said(r))
  }
  for (const bad of ['12', -1, 1.5]) {
    const r = await send('POST', `/api/projects/${s.project}/tasks`, s.token, { title: 'x', github_repo_id: bad })
    assert.equal(r.status, 400)
  }
  // And the table itself takes none of them, for whoever writes past the endpoint.
  await assert.rejects(
    withActor(s.ctx.actorId, s.workspaceId, async (tx) => {
      const id = uuidv7()
      await tx`insert into task (id, workspace_id, project_id, author_id, title, sort_key, list_id)
               values (${id}, ${s.workspaceId}, ${s.project}, ${s.ctx.actorId}, 'x', 'z', ${s.backlog})`
      await tx`insert into github_choice (task_id, workspace_id, project_id, repo_id)
               values (${id}, ${s.workspaceId}, ${s.project}, ${other.web.id})`
    }),
    /row-level security/,
  )
})

test('an agent says the repository by its name, and is told which there are', async () => {
  const s = await world()
  await s.link(s.web)
  await s.link(s.api)
  const agent = await issueApiToken(s.ctx.actorId, s.workspaceId, 'Agent', [], 30)
  const tool = async (args: Json) => {
    const r = await app.request('/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${agent}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'create_task', arguments: args } }),
    })
    return ((await r.json()) as { result: { isError?: boolean; content: { text: string }[] } }).result
  }
  const made = await tool({ project_id: s.project, title: 'By an agent', repository: s.api.full_name.toUpperCase() })
  assert.notEqual(made.isError, true, made.content[0]!.text)
  await drained(s.project)
  assert.equal(await s.issueOf(JSON.parse(made.content[0]!.text).id), `${s.api.full_name}#1`)
  const wrong = await tool({ project_id: s.project, title: 'x', repository: 'acme/nothing' })
  assert.equal(wrong.isError, true)
  assert.match(wrong.content[0]!.text, new RegExp(`${s.web.full_name}, ${s.api.full_name}`))
})

test('unlinking one leaves its tasks where they are: not poured into the others, not even a public one', async () => {
  const s = await world()
  await s.link(s.web)
  await s.link(s.open)
  const task = await s.make('Private words')
  assert.equal(await s.issueOf(task), `${s.web.full_name}#1`)
  const chosen = await send('POST', `/api/projects/${s.project}/tasks`, s.token, {
    title: 'Chosen, not sent yet',
    github_repo_id: s.web.id,
  })
  assert.equal((await send('DELETE', `${s.at}/${s.web.id}`, s.token)).status, 204)
  await drained(s.project)
  assert.equal(await s.issueOf(chosen.body.id), null, 'what was written for one repository is not made in another')

  const from = sent.length
  assert.equal((await send('PATCH', `/api/tasks/${task}`, s.token, { title: 'Changed since' })).status, 200)
  assert.equal((await send('POST', `/api/tasks/${task}/comments`, s.token, { body: { type: 'doc', content: [] } })).status, 201)
  // Nor when the other one's sync goes off and on, which makes its link anew.
  await s.link(s.open, false)
  await s.link(s.open)
  assert.equal((await send('PATCH', `/api/tasks/${task}`, s.token, { title: 'And again' })).status, 200)
  await drained(s.project)
  assert.equal(wrote(from, s.open).length, 0)
  assert.equal(wrote(from, s.web).length, 0)
  assert.equal(await s.issueOf(task), `${s.web.full_name}#1`)
  assert.equal((await send('DELETE', `/api/tasks/${task}`, s.token)).status, 200)
  await drained(s.project)
  assert.equal(wrote(from, s.open).length, 0)

  // An event for the one unlinked is nobody's.
  const before = (await s.tasks()).length
  await told('issues', s.event(s.web, { action: 'opened', issue: put(s.web.full_name, 50) }))
  assert.equal((await s.tasks()).length, before)
})

test('linked again it finds its own issues, beside another with the same numbers; a new one is not given what was written for one that is gone', async () => {
  const s = await world()
  await s.link(s.web)
  await s.link(s.api)
  const web = await s.make('Web', { github_repo_id: s.web.id })
  const api = await s.make('Api', { github_repo_id: s.api.id })
  assert.equal((await send('DELETE', `${s.at}/${s.web.id}`, s.token)).status, 204)
  await s.link(s.web)
  assert.equal((await s.tasks()).length, 2, 'none twice')
  assert.equal(await s.issueOf(web), `${s.web.full_name}#1`)
  assert.equal(await s.issueOf(api), `${s.api.full_name}#1`)

  // Gone, and another linked since: written for one of several, its tasks go to no other.
  assert.equal((await send('DELETE', `${s.at}/${s.web.id}`, s.token)).status, 204)
  await s.link(s.docs)
  for (const t of [web, api]) assert.equal((await send('PATCH', `/api/tasks/${t}`, s.token, { title: 'Written' })).status, 200)
  await drained(s.project)
  assert.equal(await s.issueOf(web), `${s.web.full_name}#1`)
  assert.equal(issuesOf(s.docs.full_name).size, 0)
  assert.equal(await s.issueOf(api), `${s.api.full_name}#1`)
})

test('one repository’s sync off, or its link stopped, sends nothing of its tasks anywhere', async () => {
  const s = await world()
  await s.link(s.web)
  await s.link(s.api)
  const task = await s.make('Web')
  await s.link(s.web, false)
  let from = sent.length
  assert.equal((await send('PATCH', `/api/tasks/${task}`, s.token, { title: 'Quiet' })).status, 200)
  await drained(s.project)
  assert.equal(wrote(from, s.web).length + wrote(from, s.api).length, 0)
  await s.link(s.web)
  await db`update github_link set stopped_at = now(), stopped_why = 'linker' where project_id = ${s.project} and repo_id = ${s.web.id} and deleted_at is null`
  from = sent.length
  assert.equal((await send('PATCH', `/api/tasks/${task}`, s.token, { title: 'Still quiet' })).status, 200)
  await s.make('New, for the first')
  assert.equal(wrote(from, s.web).length + wrote(from, s.api).length, 0)
  await s.make('New, for the api', { github_repo_id: s.api.id })
  assert.equal(wrote(from, s.api).filter((x) => x.path.endsWith('/issues')).length, 1)
})

test('a subtask under a parent of another repository keeps its issue, standing alone there', async () => {
  const s = await world()
  await s.link(s.web)
  await s.link(s.api)
  const webParent = await s.make('Web parent')
  const apiParent = await s.make('Api parent', { github_repo_id: s.api.id })
  const part = await s.make('Part', { parent_id: webParent })
  const issue = issuesOf(s.web.full_name).get(2)!
  assert.equal(await s.issueOf(part), `${s.web.full_name}#2`)
  assert.ok(under.has(issue.id))

  const count = () => issuesOf(s.web.full_name).size + issuesOf(s.api.full_name).size
  const before = count()
  assert.equal((await send('PATCH', `/api/tasks/${part}`, s.token, { parent_id: apiParent })).status, 200)
  await drained(s.project)
  assert.equal(await s.issueOf(part), `${s.web.full_name}#2`)
  assert.equal(await s.issueOf(apiParent), `${s.api.full_name}#1`)
  assert.equal(under.has(issue.id), false, 'out from under the web parent')
  assert.equal(count(), before, 'and nothing made a second time')
  // The parent written, the subtask is still not its business.
  assert.equal((await send('PATCH', `/api/tasks/${apiParent}`, s.token, { title: 'Api parent, again' })).status, 200)
  await drained(s.project)
  assert.equal(count(), before)

  // The parent's issue deleted on GitHub: the part's stands there still, so its task stays.
  await told('issues', s.event(s.api, { action: 'deleted', issue: issuesOf(s.api.full_name).get(1) }))
  const left = await s.tasks()
  assert.ok(!left.some((t) => t.id === apiParent))
  assert.equal(left.find((t) => t.id === part)?.parent_id, null)

  // Deleted here with its parent, each issue is closed in its own.
  assert.equal((await send('PATCH', `/api/tasks/${part}`, s.token, { parent_id: webParent })).status, 200)
  await drained(s.project)
  assert.equal((await send('DELETE', `/api/tasks/${webParent}`, s.token)).status, 200)
  await drained(s.project)
  assert.deepEqual(
    [1, 2].map((n) => issuesOf(s.web.full_name).get(n)!.state),
    ['closed', 'closed'],
  )
})

test('a sub-issue put under the other repository’s issue of the same number is not put under this one’s task', async () => {
  const s = await world()
  put(s.web.full_name, 12, { title: 'Web twelve' })
  put(s.api.full_name, 12, { title: 'Api twelve' })
  put(s.web.full_name, 13, { title: 'Web thirteen' })
  await s.link(s.web)
  await s.link(s.api)
  const [parent, child] = [issuesOf(s.api.full_name).get(12)!, issuesOf(s.web.full_name).get(13)!]
  await told(
    'sub_issues',
    s.event(s.web, { action: 'parent_issue_added', sub_issue: child, parent_issue: parent, parent_issue_repo: { id: s.api.id } }),
  )
  await told(
    'sub_issues',
    s.event(s.api, { action: 'sub_issue_added', sub_issue: child, parent_issue: parent, sub_issue_repo: { id: s.web.id } }),
  )
  assert.ok((await s.tasks()).every((t) => t.parent_id === null))
  assert.equal((await s.tasks()).length, 3)
})

/* ------------------------------------------- where a task belongs, for good */

/** The public repository first and a private one after it, both in sync: the worst order to forget in. */
async function publicFirst() {
  const s = await world()
  await s.link(s.open)
  await s.link(s.web)
  const secret = () => s.make('Not for the world', { github_repo_id: s.web.id })
  const edit = async (task: string, over: Json) => {
    const r = await send('PATCH', `/api/tasks/${task}`, s.token, over)
    assert.equal(r.status, 200, said(r))
    await drained(s.project)
  }
  const unlink = async (r: Repo) => assert.equal((await send('DELETE', `${s.at}/${r.id}`, s.token)).status, 204)
  return { ...s, secret, edit, unlink }
}

test('a task that lost its issue is still its repository’s: deleted and put back, transferred, gone on GitHub', async () => {
  const s = await publicFirst()
  const from = sent.length
  const back = await s.secret()
  assert.equal((await send('DELETE', `/api/tasks/${back}`, s.token)).status, 200)
  await drained(s.project)
  assert.equal(await s.issueOf(back), null)
  assert.equal((await send('POST', `/api/tasks/${back}/restore`, s.token)).status, 200)
  await s.edit(back, { title: 'Back, and still not for the world' })
  assert.match((await s.issueOf(back))!, new RegExp(`^${s.web.full_name}#`))

  const moved = await s.secret()
  const n = Number((await s.issueOf(moved))!.split('#')[1])
  await told('issues', s.event(s.web, { action: 'transferred', issue: issuesOf(s.web.full_name).get(n) }))
  await s.edit(moved, { title: 'Transferred, still not' })

  /* GitHub has it no more, found as the repository is linked again. */
  const lost = await s.secret()
  await s.unlink(s.web)
  issuesOf(s.web.full_name).delete(Number((await s.issueOf(lost))!.split('#')[1]))
  await s.link(s.web)
  await s.edit(lost, { title: 'Lost, still not' })
  await s.edit(lost, { title: 'Lost, still not, again' })

  /* A pairing made before tasks remembered, let go of after: the row's own going is what is asked. */
  const old = await s.secret()
  await db`delete from github_choice where task_id = ${old}`
  await db`delete from github_issue where task_id = ${old}`
  await s.edit(old, { title: 'Let go of, still not' })
  for (const t of [moved, lost, old]) assert.match((await s.issueOf(t)) ?? '', new RegExp(`^${s.web.full_name}#`))
  assert.deepEqual(wrote(from, s.open), [])
})

test('the next of a series, a duplicate, a copy and a subtask’s duplicate belong where the first one does', async () => {
  const s = await publicFirst()
  const task = await s.make('Weekly, not for the world', {
    github_repo_id: s.web.id,
    due_on: '2026-12-28',
    repeat: { every: 'week' },
  })
  const part = await s.make('A part', { parent_id: task })
  const from = sent.length
  await s.edit(task, { list_id: s.done })
  const next = (await s.tasks()).filter((t) => t.title === 'Weekly, not for the world' && t.id !== task)
  assert.equal(next.length, 1)
  const dup = await send('POST', `/api/tasks/${task}/duplicate`, s.token)
  const partDup = await send('POST', `/api/tasks/${part}/duplicate`, s.token)
  const dry = await send('POST', `/api/tasks/${task}/copy`, s.token, { project_id: s.project, dry: true })
  assert.equal(dry.body.github_repo, s.web.full_name, said(dry))
  assert.equal(dry.body.github_to, true)
  const copy = await send('POST', `/api/tasks/${task}/copy`, s.token, { project_id: s.project })
  const template = await send('POST', `/api/tasks/${task}/template`, s.token)
  for (const r of [dup, partDup, copy, template]) assert.ok(r.status < 300, said(r))
  await drained(s.project)
  const planned = await s.make('From the plan', { template_id: template.body.id })
  for (const t of [next[0]!.id, dup.body.id, partDup.body.id, copy.body.id, planned])
    assert.match((await s.issueOf(t)) ?? '', new RegExp(`^${s.web.full_name}#`))

  /* And its repository off: neither the copy nor anything after it goes anywhere. */
  await s.link(s.web, false)
  const quiet = await send('POST', `/api/tasks/${task}/duplicate`, s.token)
  const off = await send('POST', `/api/tasks/${task}/copy`, s.token, { project_id: s.project, dry: true })
  assert.deepEqual([off.body.github_to, off.body.github_repo], [false, null])
  await s.edit(quiet.body.id, { title: 'Quiet' })
  assert.equal(await s.issueOf(quiet.body.id), null)
  assert.deepEqual(wrote(from, s.open), [])
  /* Another project's copy is a new task there: its first, said before the press. */
  const other = await makeProject(s.ctx, s.workspaceId, 'Other')
  for (const r of [s.docs, s.api])
    assert.equal((await send('PUT', `/api/projects/${other}/github/${r.id}`, s.token, { issues: true })).status, 200)
  const there = await send('POST', `/api/tasks/${task}/copy`, s.token, { project_id: other, dry: true })
  assert.equal(there.body.github_repo, s.docs.full_name)
})

test('a subtask made a task of its own while its repository is off waits for it, and goes to no other', async () => {
  const s = await publicFirst()
  const task = await s.secret()
  await s.link(s.web, false)
  const part = await s.make('A part, not for the world', { parent_id: task })
  /* One made before tasks remembered: what it is under says, as it leaves. */
  const older = await s.make('An older part', { parent_id: task })
  await db`delete from github_choice where task_id = ${older}`
  const from = sent.length
  for (const t of [part, older]) await s.edit(t, { parent_id: null })
  for (const t of [part, older]) await s.edit(t, { title: 'On its own' })
  assert.deepEqual([await s.issueOf(part), await s.issueOf(older)], [null, null])
  await s.link(s.web)
  for (const t of [part, older]) await s.edit(t, { title: 'And the repository back' })
  for (const t of [part, older]) assert.match((await s.issueOf(t)) ?? '', new RegExp(`^${s.web.full_name}#`))
  assert.deepEqual(wrote(from, s.open), [])
})

test('a subtask of one repository under a parent of another is sent with neither', async () => {
  const s = await publicFirst()
  const parent = await s.make('For the world')
  const over = await s.secret()
  await s.link(s.web, false)
  const secret = await s.make('Its own', { parent_id: over })
  const from = sent.length
  await s.edit(secret, { parent_id: parent })
  await s.edit(parent, { title: 'For the world, again' })
  assert.equal(await s.issueOf(secret), null)
  assert.ok(!sent.slice(from).some((x) => x.body?.title === 'Its own'))
})

test('the default is written down as the task is made: the first unlinked, its unsent task goes to no other', async () => {
  const s = await world()
  const linkIt = async (r: Repo) =>
    assert.equal((await send('PUT', `${s.at}/${r.id}`, s.token, { issues: true, confirm: r.full_name })).status, 200)
  await linkIt(s.web)
  /* One repository yet, and nothing sent before the second is there. */
  const alone = await send('POST', `/api/projects/${s.project}/tasks`, s.token, { title: 'Written for one' })
  await linkIt(s.open)
  const first = await send('POST', `/api/projects/${s.project}/tasks`, s.token, { title: 'Written for the first' })
  assert.equal((await send('DELETE', `${s.at}/${s.web.id}`, s.token)).status, 204)
  const from = sent.length
  for (const t of [alone, first]) await send('PATCH', `/api/tasks/${t.body.id}`, s.token, { title: 'Written again' })
  await drained(s.project)
  assert.deepEqual([await s.issueOf(alone.body.id), await s.issueOf(first.body.id)], [null, null])
  assert.ok(!sent.slice(from).some((x) => x.body?.title === 'Written again'))
  /* Nor to one linked since, though the project has one at a time again. */
  await s.link(s.docs)
  await send('PATCH', `/api/tasks/${first.body.id}`, s.token, { title: 'Written once more' })
  await drained(s.project)
  assert.equal(await s.issueOf(first.body.id), null)
})

test('a task from before any was written down: the repository that stood alone then, and otherwise nowhere', async () => {
  const s = await publicFirst()
  const forget = (t: string) => db`delete from github_choice where task_id = ${t}`
  /* Made with two there and nothing known of it. */
  const unknown = await send('POST', `/api/projects/${s.project}/tasks`, s.token, { title: 'Unknown' })
  await forget(unknown.body.id)
  await s.edit(unknown.body.id, { title: 'Unknown still' })
  assert.equal(await s.issueOf(unknown.body.id), null)

  const w = await world()
  const older = await w.make('From before')
  await w.link(w.web)
  await w.link(w.open)
  const at = async () => {
    assert.equal((await send('PATCH', `/api/tasks/${older}`, w.token, { title: `From before ${Math.random()}` })).status, 200)
    await drained(w.project)
    return w.issueOf(older)
  }
  assert.equal(await at(), `${w.web.full_name}#1`)
  await db`delete from github_issue where task_id = ${older}`
  await forget(older)
  assert.equal((await send('DELETE', `${w.at}/${w.web.id}`, w.token)).status, 204)
  assert.equal(await at(), null, 'its repository gone, not the one that stood beside it')

  /* One at a time, as it always was: the new one takes the old one's place. */
  const o = await world()
  await o.link(o.web)
  const task = await o.make('One at a time')
  assert.equal((await send('PUT', o.at, o.token, { repo_id: o.api.id, issues: true })).status, 200)
  assert.equal((await send('PATCH', `/api/tasks/${task}`, o.token, { title: 'Moved with it' })).status, 200)
  await drained(o.project)
  assert.equal(await o.issueOf(task), `${o.api.full_name}#1`)
})

test('the older way: a replacement stands where the first stood, and choosing the second leaves its sync on', async () => {
  const s = await world()
  await s.link(s.web, false)
  await s.link(s.api)
  const read = async () => (await send('GET', s.at, s.token)).body.links.map((l: Json) => [l.repo_name, l.issues])
  assert.equal((await send('PUT', s.at, s.token, { repo_id: s.docs.id })).status, 200)
  assert.deepEqual(await read(), [
    [s.docs.full_name, false],
    [s.api.full_name, true],
  ])
  assert.equal((await send('PUT', s.at, s.token, { repo_id: s.api.id })).status, 200)
  assert.deepEqual(await read(), [
    [s.api.full_name, true],
    [s.docs.full_name, false],
  ])
  /* Said, it is as said. */
  assert.equal((await send('PUT', s.at, s.token, { repo_id: s.docs.id, issues: true })).status, 200)
  assert.deepEqual(await read(), [
    [s.docs.full_name, true],
    [s.api.full_name, true],
  ])
})

/* ---------------------------------------------------------- pull requests */

test('pull requests of both move a task, and two of one number are two; merging asks which', async () => {
  const s = await world()
  await s.link(s.web, false)
  await s.link(s.api, false)
  const task = await s.make('Ship it')
  const h = await s.handle(task)
  for (const r of [s.web, s.api]) pulls.set(`${r.full_name}#12`, s.pr(r, 12, { title: `${h} in ${r.full_name}` }))
  const opened = (r: Repo) => told('pull_request', s.event(r, { action: 'opened', pull_request: pulls.get(`${r.full_name}#12`) }))
  await opened(s.api)
  assert.equal((await s.tasks())[0]!.list_id, s.review, 'the second repository moves it too')
  await opened(s.web)
  const read = async () => (await send('GET', `/api/tasks/${task}`, s.token)).body.github.pulls as Json[]
  assert.deepEqual((await read()).map((p) => `${p.repo_name}#${p.number} ${p.repo_id}`).sort(), [
    `${s.api.full_name}#12 ${s.api.id}`,
    `${s.web.full_name}#12 ${s.web.id}`,
  ])

  // A repository linked to nobody, and one of another project naming this handle.
  await told('pull_request', s.event(s.docs, { action: 'opened', pull_request: s.pr(s.docs, 3, { title: h }) }))
  const other = await makeProject(s.ctx, s.workspaceId, 'Other')
  assert.equal((await send('PUT', `/api/projects/${other}/github/${s.docs.id}`, s.token, {})).status, 200)
  await told('pull_request', s.event(s.docs, { action: 'opened', pull_request: s.pr(s.docs, 4, { title: h }) }))
  assert.equal((await read()).length, 2)

  const me = (await startSession(s.ctx.actorId, s.workspaceId, {}, null)).access_token
  await asAuthActor(
    s.ctx.actorId,
    s.workspaceId,
    (tx) => tx`insert into github_person (actor_id, github_id, login, token_enc, token_until)
               values (${s.ctx.actorId}, ${Math.floor(Math.random() * 1e12)}, 'boss', ${sealSecret('person-writer')}, now() + interval '1 hour')`,
  )
  const at = `/api/tasks/${task}/pulls/12/merge`
  const press = (r: Repo) => ({ merge: true, method: 'squash', head_sha: pulls.get(`${r.full_name}#12`)!.head.sha })
  // Not said which: nothing is guessed, read or pressed.
  let from = sent.length
  for (const r of [await send('GET', at, me), await send('POST', at, me, press(s.api))]) {
    assert.equal(r.status, 409, said(r))
    assert.equal(r.body.error.code, 'which_repository')
  }
  // A repository of another project, of nobody, and no number at all.
  for (const id of [s.docs.id, s.open.id, 'x', '0', "1'"])
    assert.equal((await send('POST', `${at}?repo_id=${encodeURIComponent(id)}`, me, press(s.api))).status, 404, String(id))
  // The other one's commit is not this one's.
  assert.equal((await send('POST', `${at}?repo_id=${s.api.id}`, me, press(s.web))).body.error.code, 'moved')
  assert.equal(sent.slice(from).filter((x) => x.method === 'PUT').length, 0)

  from = sent.length
  const done = await send('POST', `${at}?repo_id=${s.api.id}`, me, press(s.api))
  assert.equal(done.status, 200, said(done))
  assert.deepEqual(
    sent
      .slice(from)
      .filter((x) => x.method === 'PUT')
      .map((x) => x.path),
    [`/repos/${s.api.full_name}/pulls/12/merge`],
  )
  assert.deepEqual((await read()).map((p) => [p.repo_name, p.state]).sort(), [
    [s.api.full_name, 'merged'],
    [s.web.full_name, 'open'],
  ])
})

test('an agent’s approval is folded by the merge it names, never by the other repository’s of that number', async () => {
  const s = await world()
  await s.link(s.web, false)
  await s.link(s.api, false)
  const me = (await startSession(s.ctx.actorId, s.workspaceId, {}, null)).access_token
  const agent = await send('POST', '/api/agents', me, { name: 'Coder', project_ids: [s.project], reach: 'mcp' })
  assert.equal(agent.status, 201, said(agent))
  const merged = (r: Repo, n: number, title: string) =>
    told(
      'pull_request',
      s.event(r, {
        action: 'closed',
        pull_request: s.pr(r, n, {
          title,
          state: 'closed',
          merged: true,
          merged_at: new Date().toISOString(),
          merged_by: { login: 'ada' },
        }),
      }),
    )
  /* Asked on a task that has #12 open in both, then the web's merged. */
  const after = async (what: string, ref: string | null) => {
    const task = await s.make('Asked')
    const h = await s.handle(task)
    for (const r of [s.web, s.api]) await told('pull_request', s.event(r, { action: 'opened', pull_request: s.pr(r, 12, { title: h }) }))
    const q = await send('POST', `/api/tasks/${task}/approvals`, agent.body.token, { what, kind: 'github.merge', ...(ref ? { ref } : {}) })
    assert.ok(q.status < 300, said(q))
    const state = async () =>
      (await db<{ closed_why: string | null }[]>`select closed_why from comment where id = ${q.body.id}`)[0]!.closed_why
    await merged(s.web, 12, h)
    const first = await state()
    const list = (await s.tasks()).find((t) => t.id === task)!.list_id
    await merged(s.api, 12, h)
    return [first, list === s.done, await state()]
  }
  const sha = (r: Repo) => s.pr(r, 12).head.sha as string
  // The number alone names neither while both are open; the last one merged is the one left to mean.
  assert.deepEqual(await after('Merge #12', null), [null, false, 'merged'])
  assert.deepEqual(await after('Merge it', '12'), [null, false, 'merged'])
  // The repository beside it, in the words or the ref, or its commit.
  assert.deepEqual(await after(`Merge ${s.web.full_name}#12`, null), ['merged', true, 'merged'])
  assert.deepEqual(await after('Merge it', `github.com/${s.web.full_name}/pull/12`), ['merged', true, 'merged'])
  assert.deepEqual(await after('Merge it', sha(s.web)), ['merged', true, 'merged'])
  assert.deepEqual(await after(`Merge ${s.api.full_name}#12`, null), [null, false, 'merged'])
  assert.deepEqual(await after('Merge it', `${s.api.full_name}/pull/12`), [null, false, 'merged'])
  assert.deepEqual(await after(`Merge ${s.api.full_name}#12`, sha(s.api)), [null, false, 'merged'])

  // And one that names the other repository's, before that one is on the task at all.
  const task = await s.make('Alone')
  const h = await s.handle(task)
  await told('pull_request', s.event(s.web, { action: 'opened', pull_request: s.pr(s.web, 20, { title: h }) }))
  const q = await send('POST', `/api/tasks/${task}/approvals`, agent.body.token, {
    what: `Merge ${s.api.full_name}#20`,
    kind: 'github.merge',
  })
  await merged(s.web, 20, h)
  const [row] = await db<{ closed_at: string | null }[]>`select closed_at from comment where id = ${q.body.id}`
  assert.equal(row!.closed_at, null)
})

/* ------------------------------------------- the functions and the version before */

test('the worker’s functions are the worker’s alone, and a fold needs the pull request to be the task’s', async () => {
  const s = await world()
  await s.link(s.web, false)
  const task = await s.make('Guarded')
  const other = await s.make('Another')
  await told('pull_request', s.event(s.web, { action: 'opened', pull_request: s.pr(s.web, 5, { title: await s.handle(other) }) }))
  const [p] = await db<{ id: string }[]>`select id from github_pull where project_id = ${s.project} and number = 5`
  for (const q of ['github_targets', 'github_task_link', 'fold_pull_approvals_github'])
    await assert.rejects(
      withActor(s.ctx.actorId, s.workspaceId, (tx) =>
        q === 'github_targets'
          ? tx`select * from github_targets(${s.project})`
          : q === 'github_task_link'
            ? tx`select github_task_link(${s.project}, ${task})`
            : tx`select * from fold_pull_approvals_github(${task}, ${p!.id}, null, 'x')`,
      ),
      /permission denied/,
      q,
    )
  await assert.rejects(withoutActor((tx) => tx`select * from github_choice`).then((r) => assert.ok(r.length)))
  const none = await withActor(s.ctx.actorId, s.workspaceId, (tx) => tx`select * from fold_pull_approvals(${task}, ${p!.id}, null)`)
  assert.equal(none.length, 0)
})

test('the version before this one is told of no link where there are two, and its doubled line is kept once', async () => {
  const s = await world()
  await s.link(s.web)
  const old = () => asWorker((tx) => tx<{ repo_name: string }[]>`select repo_name from github_target(${s.project})`)
  assert.deepEqual(
    (await old()).map((r) => r.repo_name),
    [s.web.full_name],
  )
  await s.link(s.api)
  assert.equal((await old()).length, 0)
  /* Its query, as it wrote it: joined to every link of the project. */
  const [id, task] = [uuidv7(), await s.make('Doubled')]
  await withActor(
    s.ctx.actorId,
    s.workspaceId,
    (tx) => tx`
      insert into github_out (id, workspace_id, project_id, kind, object_id, actor_id)
      select x.id, ${s.workspaceId}, x.project_id, 'task', x.object_id, ${s.ctx.actorId}
      from unnest(${[id]}::uuid[], ${[s.project]}::uuid[], ${[task]}::uuid[]) as x(id, project_id, object_id)
      join github_link g on g.project_id = x.project_id and g.issues and g.deleted_at is null`,
  )
  assert.equal((await db`select 1 from github_out where id = ${id}`).length, 1)
  /* And an import it queued, by the project: each repository read, none brought in twice. */
  put(s.api.full_name, 40)
  await db`insert into github_out (id, workspace_id, project_id, kind, object_id, actor_id)
           values (${uuidv7()}, ${s.workspaceId}, ${s.project}, 'import', ${s.project}, ${s.ctx.actorId})`
  await drained(s.project)
  assert.equal((await s.tasks()).length, 2)
})

test('a repository’s sync turned on leaves its open pull requests counted: which one is asked, and no approval folded for the other', async () => {
  const s = await world()
  await s.link(s.web, false)
  await s.link(s.api, false)
  const me = (await startSession(s.ctx.actorId, s.workspaceId, {}, null)).access_token
  await asAuthActor(
    s.ctx.actorId,
    s.workspaceId,
    (tx) => tx`insert into github_person (actor_id, github_id, login, token_enc, token_until)
               values (${s.ctx.actorId}, ${Math.floor(Math.random() * 1e12)}, 'boss', ${sealSecret('person-writer')}, now() + interval '1 hour')`,
  )
  const agent = await send('POST', '/api/agents', me, { name: 'Coder', project_ids: [s.project], reach: 'mcp' })
  const task = await s.make('Ship it')
  const h = await s.handle(task)
  const say = (r: Repo, action: string, over: Json = {}) => {
    const p = s.pr(r, 12, { title: h, ...over })
    pulls.set(`${r.full_name}#12`, p)
    return told('pull_request', s.event(r, { action, pull_request: p }))
  }
  for (const r of [s.web, s.api]) await say(r, 'opened')
  const q = await send('POST', `/api/tasks/${task}/approvals`, agent.body.token, { what: 'Merge #12', kind: 'github.merge' })
  const closed = async () =>
    (await db<{ closed_why: string | null }[]>`select closed_why from comment where id = ${q.body.id}`)[0]!.closed_why

  await s.link(s.web, true)
  const from = sent.length
  const at = `/api/tasks/${task}/pulls/12/merge`
  const head = s.pr(s.api, 12).head.sha
  for (const r of [await send('GET', at, me), await send('POST', at, me, { merge: true, method: 'squash', head_sha: head })]) {
    assert.equal(r.status, 409, said(r))
    assert.equal(r.body.error.code, 'which_repository')
  }
  assert.equal(sent.slice(from).filter((x) => x.method === 'PUT').length, 0)
  await say(s.api, 'closed', { state: 'closed', merged: true, merged_at: new Date().toISOString() })
  assert.equal(await closed(), null, 'web’s #12 is open still, on the link before')

  /* Heard of again it has a second row; the older one, open for ever, is not another pull request. */
  await say(s.web, 'closed', { state: 'closed', merged: true, merged_at: new Date().toISOString() })
  assert.equal(await closed(), 'merged')
  const two = await s.make('And the next')
  const h2 = await s.handle(two)
  await say(s.api, 'opened', { title: h2 })
  const alone = await send('GET', `/api/tasks/${two}/pulls/12/merge`, me)
  assert.equal(alone.status, 200, said(alone))
})

/* ------------------------------------------------- a name is not a repository */

/** On GitHub: `r` is called something else now, its issues with it. */
function renamed(r: Repo, to: string) {
  const kept = issuesOf(r.full_name)
  issues.set(to, kept)
  issues.delete(r.full_name)
  for (const i of kept.values()) i.repository_url = `https://api.github.com/repos/${to}`
  for (const [at, said] of [...commentsOn])
    if (at.startsWith(`${r.full_name}#`)) {
      commentsOn.set(at.replace(r.full_name, to), said)
      commentsOn.delete(at)
    }
  r.full_name = to
}

test('renamed on GitHub, and another given its old name: a task goes on where it was, and nothing reaches the other', async () => {
  const s = await world()
  await s.link(s.web)
  await s.link(s.api)
  const task = await s.make('Quiet work')
  const part = await s.make('A quiet part', { parent_id: task })
  const doomed = await s.make('Quietly gone')
  const say = async (words: string) =>
    send('POST', `/api/tasks/${task}/comments`, s.token, {
      body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: words }] }] },
    })
  const first = await say('Said before')
  assert.equal(first.status, 201, said(first))
  await drained(s.project)

  const old = s.web.full_name
  renamed(s.web, `${old}-legacy`)
  renamed(s.open, old)
  for (const n of [1, 2, 3]) put(old, n, { title: `Theirs ${n}` })
  const from = sent.length
  assert.equal((await send('PATCH', `/api/tasks/${task}`, s.token, { title: 'Quiet work, renamed' })).status, 200)
  assert.equal((await say('Said after')).status, 201)
  assert.equal((await send('DELETE', `/api/comments/${first.body.id}`, s.token)).status, 200)
  assert.equal((await send('PATCH', `/api/tasks/${part}`, s.token, { parent_id: null })).status, 200)
  assert.equal((await send('DELETE', `/api/tasks/${doomed}`, s.token)).status, 200)
  await drained(s.project)
  const next = await s.make('The next quiet one')

  assert.deepEqual(wrote(from, s.open), [])
  assert.ok(!sent.slice(from).some((x) => x.path.startsWith(`/repos/${old}/`)), 'nor is it read')
  assert.deepEqual(
    [1, 2, 3].map((n) => issuesOf(old).get(n)!.title),
    ['Theirs 1', 'Theirs 2', 'Theirs 3'],
  )
  assert.equal(issuesOf(s.web.full_name).get(1)!.title, 'Quiet work, renamed')
  assert.equal(issuesOf(s.web.full_name).get(3)!.state, 'closed')
  assert.equal((await send('GET', s.at, s.token)).body.link.repo_name, s.web.full_name, 'and it is shown by the name it has')
  assert.equal(await s.issueOf(next), `${s.web.full_name}#4`)

  /* A sub-issue that says it is at the old address is the other's. */
  const mine = issuesOf(s.web.full_name).get(1)!
  under.set(put(old, 9, { title: 'Theirs, under ours' }).id, mine.id)
  mine.sub_issues_summary = { total: 1 }
  await s.link(s.web)
  assert.ok(!(await s.tasks()).some((t) => t.title === 'Theirs, under ours'))
})

test('deleted on GitHub and made again under the name, it is not the project’s', async () => {
  const s = await world()
  await s.link(s.web)
  const task = await s.make('Quiet work')
  const again: Repo = { id: s.web.id + 5_000, full_name: s.web.full_name, private: false }
  given.set(s.installation, [again])
  issues.set(again.full_name, new Map())
  put(again.full_name, 1, { title: 'Theirs' })
  const from = sent.length
  assert.equal((await send('PATCH', `/api/tasks/${task}`, s.token, { title: 'Quiet still' })).status, 200)
  await s.make('And another')
  assert.deepEqual(wrote(from, again), [])
  assert.equal(issuesOf(again.full_name).get(1)!.title, 'Theirs')
})

test('two of a project’s repositories by one name, for as long as it takes to hear: the name says neither', async () => {
  const s = await world()
  await s.link(s.web, false)
  await s.link(s.api, false)
  const task = await s.make('Ship it')
  const h = await s.handle(task)
  const old = s.web.full_name
  renamed(s.web, `${old}-legacy`)
  renamed(s.api, old)
  await told('pull_request', s.event(s.api, { action: 'opened', pull_request: s.pr(s.api, 12, { title: h }) }))
  const [p] = await db<{ id: string }[]>`select p.id from github_pull p where p.project_id = ${s.project}`
  const names = async () =>
    (await db<{ yes: boolean }[]>`select approval_names_this_pull(null, ${`Merge ${old}#12`}, ${task}, ${p!.id}, null) as yes`)[0]!.yes
  assert.equal(await names(), false)
  /* Heard of, each is by its own. */
  await told('push', s.event(s.web, { ref: 'refs/heads/x', created: false, commits: [] }))
  assert.equal((await send('GET', s.at, s.token)).body.links[0].repo_name, `${old}-legacy`)
  assert.equal(await names(), true)
})

/* --------------------------------------------------- what is named in the words */

test('a task or a document named in the words is not told of to a repository it is not in', async () => {
  const s = await publicFirst()
  const secret = await s.make('Secret acquisition of Foo', { github_repo_id: s.web.id })
  const open = await s.make('Known to all')
  const other = await makeProject(s.ctx, s.workspaceId, 'Other')
  const away = (await send('POST', `/api/projects/${other}/tasks`, s.token, { title: 'Secret elsewhere' })).body.id as string
  const [hSecret, hOpen, hAway] = [await s.handle(secret), await s.handle(open), await s.handle(away)]
  const chip = (id: string, h: string, title: string) => ({
    type: 'taskref',
    attrs: {
      id,
      projectId: s.project,
      key: h.split('-')[0],
      number: Number(h.split('-')[1]),
      title,
      line: [{ type: 'text', text: title }],
    },
  })
  const line = (...content: Json[]) => ({ type: 'paragraph', content })
  const body = {
    type: 'doc',
    content: [
      line(chip(secret, hSecret, 'Secret acquisition of Foo')),
      { type: 'blockquote', content: [line(chip(secret, hSecret, 'Secret acquisition of Foo'))] },
      { type: 'bulletList', content: [{ type: 'listItem', content: [line(chip(away, hAway, 'Secret elsewhere'))] }] },
      line(chip(open, hOpen, 'Secret it was called once')),
      line({ type: 'docref', attrs: { id: uuidv7(), title: 'Secret terms' } }),
    ],
  }
  const from = sent.length
  const task = await s.make('Named in it', { body })
  assert.equal((await send('POST', `/api/tasks/${task}/comments`, s.token, { body })).status, 201)
  await drained(s.project)
  const words = wrote(from, s.open).map((x) => String(x.body?.body ?? ''))
  const about = words.filter((w) => w.includes(hSecret))
  assert.equal(about.length, 2, 'the description and the comment')
  for (const w of words) assert.doesNotMatch(w, /Secret/)
  for (const w of about) {
    assert.ok(w.includes(hAway))
    assert.ok(w.includes(`${hOpen} Known to all`), 'one of its own by the title it has now')
    assert.match(w, /a document/)
  }

  /* One repository, now and always: a document is by its title, as it was. */
  const o = await world()
  await o.link(o.web)
  const at = sent.length
  await o.make('Alone', { body: { type: 'doc', content: [line({ type: 'docref', attrs: { id: uuidv7(), title: 'Terms' } })] } })
  assert.ok(wrote(at, o.web).some((x) => String(x.body?.body).includes('Terms')))
})

/* ------------------------------------------------------ known to be of none */

test('a task of no repository stays of none under a task of a public one, copied too', async () => {
  const s = await world()
  await s.link(s.web, false)
  await s.link(s.open, false)
  const quiet = await s.make('Of no repository')
  await s.link(s.open)
  const parent = await s.make('For the world')
  const from = sent.length
  assert.equal((await send('PATCH', `/api/tasks/${quiet}`, s.token, { parent_id: parent })).status, 200)
  await drained(s.project)
  assert.equal((await send('PATCH', `/api/tasks/${quiet}`, s.token, { title: 'Of no repository still' })).status, 200)
  assert.equal((await send('PATCH', `/api/tasks/${parent}`, s.token, { title: 'For the world, again' })).status, 200)
  await drained(s.project)
  assert.equal((await send('POST', `/api/tasks/${parent}/duplicate`, s.token)).status, 201)
  await drained(s.project)
  assert.equal(await s.issueOf(quiet), null)
  assert.ok(wrote(from, s.open).length > 0)
  assert.ok(!wrote(from, s.open).some((x) => String(x.body?.title).startsWith('Of no')))
  /* A part made there is the parent's, as ever. */
  assert.match((await s.issueOf(await s.make('Its part', { parent_id: parent })))!, new RegExp(`^${s.open.full_name}#`))
})

/* ---------------------------------------------------------------- the deploy */

test('the version before this one takes nothing of a project with several: it waits, whole, for this one', async () => {
  const s = await world()
  await s.link(s.web)
  put(s.api.full_name, 1, { title: 'Waiting to come' })
  assert.equal((await send('PUT', `${s.at}/${s.api.id}`, s.token, { issues: true })).status, 200)
  const id = uuidv7()
  await alone('github', async () => {
    const opened = s.event(s.web, { action: 'opened', issue: put(s.web.full_name, 1, { title: 'Told meanwhile' }) })
    await db`insert into github_event (id, event, installation_id, payload)
             values (${id}, 'issues', ${s.installation}, ${db.json(opened as never)})`
    /* Asked as it asks, and let go of: the queue is everybody's. */
    await assert.rejects(
      asWorker(async (tx) => {
        const jobs = await tx<{ project_id: string }[]>`select * from github_out_claim(1000)`
        const events = await tx<{ id: string }[]>`select * from github_events_claim(1000, '0'::interval)`
        assert.ok(!jobs.some((j) => j.project_id === s.project))
        assert.ok(!events.some((e) => e.id === id))
        throw new Error('let go')
      }),
      /let go/,
    )
    await githubWork(50, '0')
  })
  await drained(s.project)
  assert.deepEqual((await s.tasks()).map((t) => t.title).sort(), ['Told meanwhile', 'Waiting to come'])
})

test('unlinked down to one, a project that had several is still not the version before’s', async () => {
  const s = await world()
  await s.link(s.web)
  await s.link(s.open)
  const quiet = await s.make('For the private one')
  assert.equal((await send('DELETE', `${s.at}/${s.web.id}`, s.token)).status, 204)
  const [job, event] = [uuidv7(), uuidv7()]
  await alone('github', async () => {
    await db`insert into github_out (id, workspace_id, project_id, kind, object_id, actor_id)
             values (${job}, ${s.workspaceId}, ${s.project}, 'task', ${quiet}, ${s.ctx.actorId})`
    const opened = s.event(s.open, { action: 'opened', issue: put(s.open.full_name, 1, { title: 'Told' }) })
    await db`insert into github_event (id, event, installation_id, payload)
             values (${event}, 'issues', ${s.installation}, ${db.json(opened as never)})`
    await assert.rejects(
      asWorker(async (tx) => {
        assert.ok(!(await tx<{ id: string }[]>`select * from github_out_claim(1000)`).some((j) => j.id === job))
        assert.ok(!(await tx<{ id: string }[]>`select * from github_events_claim(1000, '0'::interval)`).some((e) => e.id === event))
        throw new Error('let go')
      }),
      /let go/,
    )
    await githubWork(50, '0')
  })
  /* What it held already is told of no repository. */
  assert.equal((await db`select * from github_target(${s.project})`).length, 0)
  await drained(s.project)
  assert.ok(!wrote(0, s.open).some((x) => x.body?.title === 'For the private one'))
  assert.ok(
    (await s.tasks()).some((t) => t.title === 'Told'),
    'and this one brings it',
  )
})

/* ------------------------------------------------- another task's new title */

const chipOf = (project: string, id: string, h: string, title: string) => ({
  type: 'taskref',
  attrs: { id, projectId: project, key: h.split('-')[0], number: Number(h.split('-')[1]), title },
})
const naming = (chip: Json, words = 'After ') => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: words }, chip] }],
})
const saidOn = async (task: string) =>
  (await db<{ t: string }[]>`select body::text as t from comment where object_id = ${task} order by created_at`).map((c) => c.t)

test('a task named in the words is renamed: the words have not changed, here or on GitHub', async () => {
  for (const several of [false, true]) {
    const s = await world()
    await s.link(s.web)
    if (several) await s.link(s.api)
    const named = await s.make('First name')
    const chip = chipOf(s.project, named, await s.handle(named), 'First name')
    const task = await s.make('Names it', { body: naming(chip) })
    assert.equal((await send('POST', `/api/tasks/${task}/comments`, s.token, { body: naming(chip, 'Said of ') })).status, 201)
    await drained(s.project)
    const issue = issuesOf(s.web.full_name).get(2)!
    assert.match(issue.body, /First name/)

    assert.equal((await send('PATCH', `/api/tasks/${named}`, s.token, { title: 'Second name' })).status, 200)
    await drained(s.project)
    const from = sent.length
    assert.equal((await send('PATCH', `/api/tasks/${task}`, s.token, { title: 'Names it still' })).status, 200)
    await drained(s.project)
    assert.deepEqual(
      wrote(from, s.web).map((x) => [x.method, x.body]),
      [['PATCH', { title: 'Names it still' }]],
      'its title alone',
    )

    issue.body = 'Written on GitHub'
    await told('issues', s.event(s.web, { action: 'edited', issue }))
    assert.equal((await saidOn(task)).length, 1, 'nobody wrote in both places')
    /* Changed here, it goes, with the title of now; changed in both, it is said. */
    const at = sent.length
    assert.equal((await send('PATCH', `/api/tasks/${task}`, s.token, { body: naming(chip, 'Before ') })).status, 200)
    await drained(s.project)
    assert.match(String(wrote(at, s.web)[0]?.body?.body), /^Before .*Second name$/)
    assert.equal((await send('PATCH', `/api/tasks/${task}`, s.token, { body: naming(chip, 'Beside ') })).status, 200)
    issue.body = 'Written on GitHub again'
    await told('issues', s.event(s.web, { action: 'edited', issue }))
    assert.ok((await saidOn(task)).some((t) => t.includes('at the same time') && t.includes('Beside')))
  }
})

test('a pairing from the version before is not sent again, nor quarrelled with, for the way it is drawn now', async () => {
  const s = await world()
  await s.link(s.web)
  const named = await s.make('Its name now')
  const h = await s.handle(named)
  const chip = chipOf(s.project, named, h, 'Its name then')
  const [one, two] = [await s.make('One', { body: naming(chip) }), await s.make('Two', { body: naming(chip) })]
  assert.equal((await send('POST', `/api/tasks/${one}/comments`, s.token, { body: naming(chip, 'Said of ') })).status, 201)
  await drained(s.project)
  /* As that version left them: the chip's own title, and no hash. */
  const then = `After ${h} Its name then`
  for (const [task, n] of [
    [one, 2],
    [two, 3],
  ] as const) {
    issuesOf(s.web.full_name).get(n)!.body = then
    await db`update github_issue set seen = (seen - 'here_hash') || ${db.json({ here: then, body: then } as never)} where task_id = ${task}`
  }
  await db`update github_comment set said_hash = null, seen_body = replace(seen_body, 'Its name now', 'Its name then')
           where comment_id in (select id from comment where object_id = ${one})`

  const from = sent.length
  assert.equal((await send('PATCH', `/api/tasks/${one}`, s.token, { title: 'One, renamed' })).status, 200)
  await drained(s.project)
  assert.deepEqual(
    wrote(from, s.web).map((x) => [x.method, x.body]),
    [['PATCH', { title: 'One, renamed' }]],
  )
  const issue = issuesOf(s.web.full_name).get(3)!
  issue.body = 'Written on GitHub'
  await told('issues', s.event(s.web, { action: 'edited', issue }))
  assert.deepEqual(await saidOn(two), [])
})

/* -------------------------------------------------------------- transferred */

test('an issue transferred on GitHub is let go of: nothing is written where it went, and no name taken from there', async () => {
  const s = await world()
  await s.link(s.web)
  await s.link(s.api)
  const task = await s.make('Quiet work')
  const parent = await s.make('Quiet whole')
  const part = await s.make('Quiet part')
  const talked = await s.make('Quiet talk')
  const doomed = await s.make('Quiet end')
  for (const [n, at] of [
    [1, 5],
    [2, 6],
    [4, 7],
    [5, 8],
  ] as const) {
    put(s.open.full_name, at, { title: `There ${at}` })
    moved.set(`${s.web.full_name}#${n}`, { id: s.open.id, number: at })
  }
  const from = sent.length
  assert.equal((await send('PATCH', `/api/tasks/${task}`, s.token, { title: 'Quieter work' })).status, 200)
  assert.equal((await send('PATCH', `/api/tasks/${part}`, s.token, { parent_id: parent })).status, 200)
  assert.equal(
    (
      await send('POST', `/api/tasks/${talked}/comments`, s.token, {
        body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Quietly' }] }] },
      })
    ).status,
    201,
  )
  assert.equal((await send('DELETE', `/api/tasks/${doomed}`, s.token)).status, 200)
  await drained(s.project)
  assert.deepEqual(wrote(from, s.open), [])
  assert.deepEqual(
    [5, 6, 7, 8].map((n) => issuesOf(s.open.full_name).get(n)!.title),
    ['There 5', 'There 6', 'There 7', 'There 8'],
  )
  assert.equal((await send('GET', s.at, s.token)).body.link.repo_name, s.web.full_name)
  for (const t of [task, parent, talked, doomed]) assert.equal(await s.issueOf(t), null)
  assert.equal(await s.issueOf(part), `${s.web.full_name}#3`, 'its part’s is where it was')
  assert.equal((await s.tasks()).length, 4, 'the tasks stay')
  const errors = await db`select error from github_out where project_id = ${s.project} and done_at is null`
  assert.equal(errors.length, 0)
})

/* ------------------------------------------------- one repository, sync off */

test('a task moved while a project’s one repository was not in sync is still that repository’s', async () => {
  const s = await world()
  await s.link(s.web, false)
  const parent = await s.make('Whole')
  const part = await s.make('Part')
  assert.equal((await send('PATCH', `/api/tasks/${part}`, s.token, { parent_id: parent })).status, 200)
  assert.equal((await send('PATCH', `/api/tasks/${part}`, s.token, { parent_id: null })).status, 200)
  await s.link(s.web)
  await s.link(s.api)
  assert.equal((await send('PATCH', `/api/tasks/${part}`, s.token, { title: 'Part, now' })).status, 200)
  await drained(s.project)
  assert.match((await s.issueOf(part)) ?? 'nowhere', new RegExp(`^${s.web.full_name}#`))
})

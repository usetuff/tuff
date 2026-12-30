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
const { installationToken } = await import('../src/github.js')
const { startSession } = await import('../src/auth/flows.js')
const { closeRealtime } = await import('../src/realtime.js')
const { alone, aloneFrom, asTableOwner, closeDb, makeOwner, makeProject, addPerson, severalOn, withActor, uuidv7 } = await import(
  './helpers.js'
)

/*
 * After the merge.
 *
 * A pull request merged on github.com folds the agent's approvals and moves
 * its task; the deploys GitHub reports for its merge commit are drawn on
 * the task, and a failed one tells the people on it and wakes its agent.
 * Everything arrives as GitHub's signed webhook and is applied by the
 * worker, as in production.
 */

/* As in `github.test.ts`: one queue, and a stand-in for GitHub of this file's own. */
const letGo = await aloneFrom('github-out')
after(async () => {
  await letGo()
  await closeRealtime()
  await closeDb()
})

/* ------------------------------------------------------------ fake GitHub */

const sent: { method: string; path: string; body: Record<string, unknown> | null }[] = []
/* Whether a commit is in another: `base...head` → GitHub's compare status. */
const compare = new Map<string, string>()
const real = globalThis.fetch
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (!url.startsWith('https://api.github.com')) return real(input, init)
  const path = url.slice('https://api.github.com'.length)
  const method = init?.method ?? 'GET'
  const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null
  sent.push({ method, path, body })
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })
  if (path.endsWith('/access_tokens')) return json({ token: 'inst-token', expires_at: new Date(Date.now() + 3600_000).toISOString() }, 201)
  const c = /\/compare\/([A-Za-z0-9_/-]+)\.\.\.([0-9a-f]+)/.exec(path)
  if (c) {
    const status = compare.get(`${c[1]}...${c[2]}`)
    if (status === 'throw') throw new TypeError('fetch failed')
    return status ? json({ status }) : json({ message: 'Not Found' }, 404)
  }
  return json({ message: 'Not Found' }, 404)
}) as typeof fetch

const sign = (body: string) => `sha256=${createHmac('sha256', 'test-secret').update(body).digest('hex')}`
const hook = (event: string, payload: unknown, signature?: string, delivery = uuidv7()) => {
  const body = JSON.stringify(payload)
  return app.request('/hooks/github', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-github-event': event,
      'x-github-delivery': delivery,
      'x-hub-signature-256': signature ?? sign(body),
    },
    body,
  })
}
/* A webhook, and the worker applying it — one test file at a time
   (`alone` in helpers.ts), so it is applied when this returns. */
const told = async (event: string, payload: unknown) => {
  assert.equal((await hook(event, payload)).status, 202)
  await alone('github', () => githubWork(50, '0'))
}

async function send(method: string, path: string, token: string, body?: unknown) {
  const r = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, any> }
}
const sha = (c: string) => c.repeat(40)

/* ---------------------------------------------------------------- set up */

async function setUp() {
  const boss = await makeOwner()
  const ws = boss.workspaceId
  const a = await makeProject(boss.ctx, ws, 'Web')
  const b = await makeProject(boss.ctx, ws, 'Api')
  await severalOn(a)
  const ed = await addPerson(boss.ctx, ws, 'member', [a])
  const bossT = (await startSession(boss.ctx.actorId, ws, {}, null)).access_token
  const made = await send('POST', '/api/agents', bossT, { name: 'Coder', project_ids: [a], reach: 'mcp' })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const agent = { id: made.body.agent_id as string, token: made.body.token as string }
  const installation = Math.floor(Math.random() * 1e9)
  const repo = Math.floor(Math.random() * 1e9)
  const repoB = repo + 1
  const name = `acme/web${repo}`
  const [backlog, review, done] = [uuidv7(), uuidv7(), uuidv7()]
  const [t, loose] = [uuidv7(), uuidv7()]
  const keys = await withActor(boss.ctx.actorId, async (tx) => {
    for (const [id, n, icon, key, finishes] of [
      [backlog, 'Backlog', 'backlog', 'a0', false],
      [review, 'In review', 'review', 'a1', false],
      [done, 'Done', 'done', 'a2', true],
    ] as const) {
      await tx`insert into task_list (id, workspace_id, project_id, author_id, name, icon, sort_key, finishes)
               values (${id}, ${ws}, ${a}, ${boss.ctx.actorId}, ${n}, ${icon}, ${key}, ${finishes})`
    }
    await tx`insert into task (id, workspace_id, project_id, author_id, title, sort_key, list_id, assignee_ids)
             values (${t}, ${ws}, ${a}, ${boss.ctx.actorId}, 'Merge button', 'a0', ${review}, ${[ed.actorId, agent.id]})`
    await tx`insert into task (id, workspace_id, project_id, author_id, title, sort_key, list_id)
             values (${loose}, ${ws}, ${a}, ${boss.ctx.actorId}, 'Named in passing', 'a1', ${backlog})`
    const install = uuidv7()
    await tx`insert into github_install (id, workspace_id, installation_id, account_login, account_type, installed_by)
             values (${install}, ${ws}, ${installation}, 'acme', 'Organization', ${boss.ctx.actorId})`
    await tx`insert into github_link (id, workspace_id, project_id, install_id, repo_id, repo_name, private, linked_by)
             values (${uuidv7()}, ${ws}, ${a}, ${install}, ${repo}, ${name}, true, ${boss.ctx.actorId}),
                    (${uuidv7()}, ${ws}, ${b}, ${install}, ${repoB}, ${`acme/api${repoB}`}, true, ${boss.ctx.actorId})`
    const [k] = await tx<{ key: string; t: number; loose: number }[]>`
      select p.key, (select number from task where id = ${t}) as t, (select number from task where id = ${loose}) as loose
      from project p where p.id = ${a}`
    return { t: `${k!.key}-${k!.t}`, loose: `${k!.key}-${k!.loose}` }
  })
  const repository = { id: repo, full_name: name, default_branch: 'main' }
  const pr = (number: number, over: Record<string, unknown> = {}) => ({
    installation: { id: installation },
    repository,
    sender: { login: 'ada' },
    pull_request: {
      number,
      title: `Merge button (${keys.t})`,
      body: `Also touches ${keys.loose}`,
      html_url: `https://github.com/${name}/pull/${number}`,
      state: 'open',
      draft: false,
      merged: false,
      user: { login: 'coder' },
      head: { ref: `tuf-${number}`, sha: sha('a'), label: `acme:tuf-${number}`, repo: { id: repo } },
      base: { ref: 'main', repo: { id: repo } },
      author_association: 'MEMBER',
      ...over,
    },
  })
  const merged = (number: number, mergeSha: string, over: Record<string, unknown> = {}) => ({
    action: 'closed',
    ...pr(number, {
      state: 'closed',
      merged: true,
      merged_at: new Date().toISOString(),
      merged_by: { login: 'ada' },
      merge_commit_sha: mergeSha,
      ...over,
    }),
  })
  const listOf = async (id: string) =>
    (await withActor(boss.ctx.actorId, (tx) => tx<{ list_id: string }[]>`select list_id from task where id = ${id}`))[0]!.list_id
  const ask = async (what: string, ref?: string) => {
    const r = await send('POST', `/api/tasks/${t}/approvals`, agent.token, { what, kind: 'github.merge', ...(ref ? { ref } : {}) })
    assert.equal(r.status, 201, JSON.stringify(r.body))
    return r.body.id as string
  }
  const deploy = (
    event: 'deployment' | 'deployment_status',
    id: number,
    at: string,
    over: Record<string, unknown> = {},
    status: Record<string, unknown> = {},
  ) => ({
    action: 'created',
    installation: { id: installation },
    repository,
    deployment: { id, sha: at, ref: 'main', environment: 'production', transient_environment: false, ...over },
    ...(event === 'deployment_status'
      ? { deployment_status: { id: id * 10 + Object.keys(status).length, state: 'in_progress', ...status } }
      : {}),
  })
  return {
    boss,
    bossT,
    ws,
    a,
    b,
    ed,
    agent,
    installation,
    repo,
    repoB,
    name,
    t,
    loose,
    review,
    backlog,
    done,
    keys,
    pr,
    merged,
    listOf,
    ask,
    deploy,
  }
}

/* ------------------------------------------------------------------ 505 */

test('merged on github.com: the approval naming it folds, an unused Approve is spent, and the task goes to done', async () => {
  const s = await setUp()
  /* Three agents: one asks to merge #7, one another pull request, and one
     was approved already, with no run to use it yet. */
  const agentNamed = async (name: string) => {
    const m = await send('POST', '/api/agents', s.bossT, { name, project_ids: [s.a], reach: 'mcp' })
    assert.equal(m.status, 201, JSON.stringify(m.body))
    return m.body.token as string
  }
  const askAs = async (token: string, what: string, ref?: string) => {
    const r = await send('POST', `/api/tasks/${s.t}/approvals`, token, { what, kind: 'github.merge', ...(ref ? { ref } : {}) })
    assert.equal(r.status, 201, JSON.stringify(r.body))
    return r.body.id as string
  }
  const live = await s.ask('Merge #7 into main')
  const another = await askAs(await agentNamed('Second'), 'Merge the other one', 'pull/99')
  const pressed = await askAs(await agentNamed('Third'), 'Merge #213 into main', 'pull/213')
  assert.equal((await send('PUT', `/api/comments/${pressed}/answer`, s.bossT, { choice: 0 })).status, 200)
  await told('pull_request', { action: 'opened', ...s.pr(7) })

  // A forged signature is refused, and nothing is queued.
  const delivery = uuidv7()
  const forged = await hook('pull_request', s.merged(7, sha('b')), 'sha256=00', delivery)
  assert.equal(forged.status, 403)
  assert.equal((await asTableOwner()`select 1 from github_event where id = ${delivery}`).length, 0)

  // Closed without merging changes nothing.
  await told('pull_request', { action: 'closed', ...s.pr(7, { state: 'closed' }) })
  const answer = async (id: string) => (await send('GET', `/api/comments/${id}/answer`, s.bossT)).body
  assert.equal((await answer(live)).closed_why ?? null, null)
  assert.equal(await s.listOf(s.t), s.review)

  // Reopened and merged on GitHub.
  await told('pull_request', { action: 'reopened', ...s.pr(7) })
  await told('pull_request', s.merged(7, sha('b')))
  const q = await answer(live)
  assert.equal(q.closed_why, 'closed')
  assert.equal(q.closed_merged, true)
  assert.equal(q.merged_pull, 7)
  const spent = await answer(pressed)
  assert.equal(spent.closed_merged, true, 'the Approve no run used is spent')
  assert.equal(spent.answer, 0)
  assert.equal((await answer(another)).closed_why ?? null, null, 'one about another pull request stays open')
  // Nobody here closed it; GitHub's login says who merged it.
  const [row] = await asTableOwner()<{ closed_by: string | null; closed_login: string | null }[]>`
    select closed_by, closed_login from comment where id = ${live}`
  assert.deepEqual(row, { closed_by: null, closed_login: 'ada' })
  const read = await send('GET', `/api/tasks/${s.t}`, s.bossT)
  const card = (read.body.comments as Record<string, unknown>[]).find((c) => c.id === live)!
  assert.equal(card.closed_by_name, '@ada')
  assert.equal(card.closed_merged, true)
  // The agent asked to merge #7 on this task: it goes to done. The task named in passing stays in
  // review, where the pull request's opening put it.
  assert.equal(await s.listOf(s.t), s.done)
  assert.equal(await s.listOf(s.loose), s.review)
  const pull = (read.body.github.pulls as Record<string, any>[]).find((p) => p.number === 7)!
  assert.equal(pull.state, 'merged')
  assert.equal(pull.merged_login, 'ada')
  // No deploy reported: none drawn, and nothing else is missing.
  assert.deepEqual(pull.deploys, [])

  // The agent reads it as merged, with nothing left to act on.
  const got = await send('GET', `/api/comments/${live}/answer`, s.agent.token)
  assert.equal(got.body.closed_merged, true)
})

test('a merge in a repository the project is not linked to, under another workspace’s installation, or into another branch, changes nothing', async () => {
  const s = await setUp()
  const live = await s.ask('Merge #7 into main')
  await told('pull_request', { action: 'opened', ...s.pr(7) })
  // The same installation, a repository nobody linked.
  await told('pull_request', { ...s.merged(7, sha('b')), repository: { id: s.repo + 77, full_name: 'acme/other', default_branch: 'main' } })
  // The installation's other repository, linked to project B, naming project A's task.
  await told('pull_request', {
    ...s.merged(7, sha('b')),
    repository: { id: s.repoB, full_name: `acme/api${s.repoB}`, default_branch: 'main' },
  })
  // Another workspace's installation, naming our repository's id.
  const other = await makeOwner()
  const theirs = Math.floor(Math.random() * 1e9)
  await withActor(other.ctx.actorId, async (tx) => {
    await tx`insert into github_install (id, workspace_id, installation_id, account_login, account_type, installed_by)
             values (${uuidv7()}, ${other.workspaceId}, ${theirs}, 'evil', 'Organization', ${other.ctx.actorId})`
  })
  await told('pull_request', { ...s.merged(7, sha('b')), installation: { id: theirs } })
  // Our own repository, merged into another branch than its default.
  await told('pull_request', s.merged(7, sha('b'), { base: { ref: 'develop', repo: { id: s.repo } } }))

  const q = (await send('GET', `/api/comments/${live}/answer`, s.bossT)).body
  assert.equal(q.closed_why ?? null, null, 'the approval is still open')
  assert.equal(await s.listOf(s.t), s.review, 'the task did not move')
})

test('only the worker folds an approval as merged on GitHub: the application can neither call the fold nor write such a close', async () => {
  const s = await setUp()
  const live = await s.ask('Merge #7 into main')
  await told('pull_request', { action: 'opened', ...s.pr(7) })
  await withActor(s.boss.ctx.actorId, (tx) => tx`update github_pull set state = 'merged' where number = 7 and project_id = ${s.a}`)
  await assert.rejects(
    withActor(s.boss.ctx.actorId, (tx) => tx`select * from fold_merge_approvals_github(${s.t}, 7, ${sha('a')}, 'ada')`),
    /permission denied/,
  )
  // Even the tables' owner, which no policy holds, is refused by the trigger.
  await assert.rejects(
    asTableOwner()`update comment set closed_at = now(), closed_why = 'merged', closed_pull = 7, closed_login = 'ada' where id = ${live}`,
    /only by the worker/,
  )
  // And a close by somebody that says a GitHub login.
  await assert.rejects(
    asTableOwner()`update comment set closed_at = now(), closed_by = ${s.agent.id}, closed_why = 'closed', closed_login = 'ada' where id = ${live}`,
  )
})

/* ------------------------------------------------------------------ 506 */

test('the deploy of the merge commit is drawn on the task: deploying, then deployed with its address', async () => {
  const s = await setUp()
  await told('pull_request', { action: 'opened', ...s.pr(7) })
  await told('pull_request', s.merged(7, sha('c')))
  const deploys = async () =>
    ((await send('GET', `/api/tasks/${s.t}`, s.bossT)).body.github.pulls as Record<string, any>[]).find((p) => p.number === 7)!.deploys as {
      environment: string
      state: string
      url: string | null
    }[]

  // A preview of a branch, and a transient environment, are not deploys of the default branch.
  await told('deployment', s.deploy('deployment', 50, sha('c'), { ref: 'tuf-7' }))
  await told('deployment', s.deploy('deployment', 51, sha('c'), { environment: 'pr-7', transient_environment: true }))
  assert.deepEqual(await deploys(), [])

  await told('deployment', s.deploy('deployment', 101, sha('c')))
  assert.deepEqual(
    (await deploys()).map((d) => [d.environment, d.state]),
    [['production', 'deploying']],
  )
  await told(
    'deployment_status',
    s.deploy(
      'deployment_status',
      101,
      sha('c'),
      {},
      { state: 'success', environment_url: 'https://web.example.com', target_url: 'https://railway.app/x' },
    ),
  )
  // A late "in progress" never overwrites what came after it.
  await told('deployment_status', { ...s.deploy('deployment_status', 101, sha('c')), deployment_status: { id: 1, state: 'in_progress' } })
  // A later deploy taking its place says nothing about this one.
  await told('deployment_status', {
    ...s.deploy('deployment_status', 101, sha('c')),
    deployment_status: { id: 999_999, state: 'inactive' },
  })
  const [d] = await deploys()
  assert.deepEqual(
    { ...d, at: undefined },
    { environment: 'production', state: 'deployed', url: 'https://web.example.com/', at: undefined },
  )

  // A link only to a secure web address.
  await told(
    'deployment_status',
    s.deploy('deployment_status', 102, sha('c'), { environment: 'staging' }, { state: 'success', environment_url: 'javascript:alert(1)' }),
  )
  assert.equal((await deploys()).find((x) => x.environment === 'staging')!.url, null)
  await told(
    'deployment_status',
    s.deploy('deployment_status', 103, sha('c'), { environment: 'qa' }, { state: 'success', environment_url: 'http://qa.example.com' }),
  )
  assert.equal((await deploys()).find((x) => x.environment === 'qa')!.url, null)

  // Each state its own address: the log while it deploys, and once deployed
  // the live address or nothing — never the log it had.
  await told(
    'deployment_status',
    s.deploy('deployment_status', 104, sha('c'), { environment: 'eu' }, { state: 'in_progress', log_url: 'https://ci.example.com/104' }),
  )
  assert.equal((await deploys()).find((x) => x.environment === 'eu')!.url, 'https://ci.example.com/104')
  await told(
    'deployment_status',
    s.deploy(
      'deployment_status',
      104,
      sha('c'),
      { environment: 'eu' },
      { state: 'success', target_url: 'https://ci.example.com/104', x: 1 },
    ),
  )
  const eu = (await deploys()).find((x) => x.environment === 'eu')!
  assert.deepEqual([eu.state, eu.url], ['deployed', null])

  // An environment in anything but plain characters is said as production.
  await told('deployment', s.deploy('deployment', 105, sha('c'), { environment: 'prod\u202e<b>evil</b>' }))
  assert.ok(!(await deploys()).some((x) => x.environment.includes('<') || x.environment.includes('\u202e')))
  assert.equal((await deploys()).find((x) => x.environment === 'production')!.state, 'deploying')

  // Nothing was asked of GitHub's Deployments API, and nothing was written there.
  assert.ok(!sent.some((x) => x.path.includes('/deployments')))
  assert.ok(!sent.some((x) => x.method !== 'GET' && !x.path.endsWith('/access_tokens')))
})

test('a deploy named by a commit counts only when that commit is on the default branch', async () => {
  const s = await setUp()
  await told('pull_request', { action: 'opened', ...s.pr(17) })
  await told('pull_request', s.merged(17, sha('1')))
  const deploys = async () =>
    ((await send('GET', `/api/tasks/${s.t}`, s.bossT)).body.github.pulls as Record<string, any>[]).find((p) => p.number === 17)!
      .deploys as { environment: string; state: string }[]
  // A preview of a feature branch, by its commit: ahead of the merge, and ahead of main too.
  compare.set(`${sha('1')}...${sha('2')}`, 'ahead')
  compare.set(`main...${sha('2')}`, 'ahead')
  await told('deployment_status', s.deploy('deployment_status', 401, sha('2'), { ref: sha('2') }, { state: 'failure' }))
  // GitHub not answering, or failing, is not a yes either.
  compare.set(`${sha('1')}...${sha('3')}`, 'ahead')
  compare.set(`main...${sha('3')}`, 'throw')
  await told('deployment_status', s.deploy('deployment_status', 402, sha('3'), { ref: sha('3') }, { state: 'failure' }))
  assert.deepEqual(await deploys(), [])
  const kept = await asTableOwner()`select 1 from github_deploy where deployment_id in (401, 402) and project_id = ${s.a}`
  assert.equal(kept.length, 0, 'neither is kept')
  assert.equal((await asTableOwner()`select 1 from notification where object_id = ${s.t} and kind = 'deploy_failed'`).length, 0)

  // A commit main has reached: believed, and carried.
  compare.set(`${sha('1')}...${sha('4')}`, 'ahead')
  compare.set(`main...${sha('4')}`, 'behind')
  await told(
    'deployment_status',
    s.deploy('deployment_status', 403, sha('4'), { ref: sha('4') }, { state: 'success', environment_url: 'https://web.example.com' }),
  )
  assert.deepEqual(
    (await deploys()).map((d) => [d.environment, d.state]),
    [['production', 'deployed']],
  )

  // A carrying compare that fails carries nothing and stops nothing else.
  compare.set(`main...${sha('5')}`, 'identical')
  compare.set(`${sha('1')}...${sha('5')}`, 'throw')
  await told(
    'deployment_status',
    s.deploy('deployment_status', 404, sha('5'), { ref: sha('5'), environment: 'staging' }, { state: 'success' }),
  )
  const [d] = await asTableOwner()<{ id: string }[]>`select id from github_deploy where deployment_id = 404 and project_id = ${s.a}`
  assert.ok(d, 'the deploy is kept')
  assert.equal((await asTableOwner()`select 1 from github_deploy_pull where deploy_id = ${d!.id}`).length, 0)
})

test('a failed deploy tells the people on the task once, and wakes its agent as whoever merged it', async () => {
  const s = await setUp()
  await told('pull_request', { action: 'opened', ...s.pr(8) })
  // Merged here by the owner (the press writes this), then GitHub's event.
  await withActor(
    s.boss.ctx.actorId,
    (tx) => tx`update github_pull set state = 'merged', merged_by = ${s.boss.ctx.actorId} where number = 8 and project_id = ${s.a}`,
  )
  await told('pull_request', s.merged(8, sha('d')))
  // Deployed as part of a later commit, which GitHub says holds the merge.
  compare.set(`${sha('d')}...${sha('e')}`, 'ahead')
  const notes = () =>
    asTableOwner()<{ actor_id: string; reason: string; kind: string | null }[]>`
      select actor_id, reason::text, kind from notification where object_id = ${s.t} and kind = 'deploy_failed' order by created_at`

  await told(
    'deployment_status',
    s.deploy('deployment_status', 201, sha('e'), {}, { state: 'failure', log_url: 'https://railway.app/log/201' }),
  )
  const pull = ((await send('GET', `/api/tasks/${s.t}`, s.bossT)).body.github.pulls as Record<string, any>[]).find((p) => p.number === 8)!
  assert.deepEqual(
    pull.deploys.map((d: Record<string, unknown>) => [d.state, d.url]),
    [['failed', 'https://railway.app/log/201']],
  )
  const first = await notes()
  // The assignee and the author, each told; the agent on it woken, as an assignment.
  assert.deepEqual(
    first
      .filter((n) => n.reason === 'deploy_failed')
      .map((n) => n.actor_id)
      .sort(),
    [s.ed.actorId, s.boss.ctx.actorId].sort(),
  )
  assert.deepEqual(
    first.filter((n) => n.reason === 'assigned').map((n) => n.actor_id),
    [s.agent.id],
  )
  // The agent is told what failed, never GitHub's name for where.
  const [woke] = await asTableOwner()<{ what: string; chain: number }[]>`
    select what, chain from notification where object_id = ${s.t} and kind = 'deploy_failed' and actor_id = ${s.agent.id}`
  assert.equal(woke!.what, 'A deploy of this task failed')
  assert.equal(woke!.chain, 1, 'a hop, never a person’s 0')
  const [person] = await asTableOwner()<{ what: string }[]>`
    select what from notification where object_id = ${s.t} and kind = 'deploy_failed' and actor_id = ${s.ed.actorId}`
  assert.equal(person!.what, 'Deploy to production failed')

  // Failing again within the hour tells nobody again.
  await told('deployment_status', s.deploy('deployment_status', 202, sha('e'), {}, { state: 'error' }))
  assert.equal((await notes()).length, first.length)
})

test('an agent merging and failing over and over is woken twice, then the chain stops it; and three deploy wakes a day at most', async () => {
  const s = await setUp()
  const wakes = async () =>
    (
      await asTableOwner()<{ chain: number }[]>`
      select chain from notification where object_id = ${s.t} and kind = 'deploy_failed' and actor_id = ${s.agent.id}
      order by created_at`
    ).map((n) => n.chain)
  const told_ = async () =>
    (await asTableOwner()`select 1 from notification where object_id = ${s.t} and kind = 'deploy_failed' and actor_id = ${s.ed.actorId}`)
      .length
  /* Each round: a pull request on the task, merged (the press records who),
     and its deploy failing — each its own pull request, so the hour's
     limit on telling does not hold it. */
  let n = 30
  const round = async () => {
    n++
    const at = (n % 10).toString(16).repeat(40).slice(0, 40)
    const merge = `${'c'.repeat(38)}${n}`.slice(-40)
    await told('pull_request', {
      action: 'opened',
      ...s.pr(n, { head: { ref: `tuf-${n}`, sha: at, label: `acme:tuf-${n}`, repo: { id: s.repo } } }),
    })
    await withActor(
      s.boss.ctx.actorId,
      (tx) => tx`update github_pull set state = 'merged', merged_by = ${s.boss.ctx.actorId} where number = ${n} and project_id = ${s.a}`,
    )
    await told('pull_request', s.merged(n, merge))
    await told('deployment_status', s.deploy('deployment_status', 500 + n, merge, {}, { state: 'failure' }))
  }
  await round()
  await round()
  assert.deepEqual(await wakes(), [1, 2])
  // The third in a row is not made; the people still hear of every failure.
  await round()
  assert.deepEqual(await wakes(), [1, 2])
  assert.equal(await told_(), 3)

  // A person hands the agent the task again: the chain starts over, and
  // the day's deploy wakes are still counted.
  const handBack = async () => {
    assert.equal((await send('PATCH', `/api/tasks/${s.t}`, s.bossT, { assignee_ids: [s.ed.actorId] })).status, 200)
    assert.equal((await send('PATCH', `/api/tasks/${s.t}`, s.bossT, { assignee_ids: [s.ed.actorId, s.agent.id] })).status, 200)
  }
  await handBack()
  await round()
  assert.deepEqual(await wakes(), [1, 2, 1])
  await handBack()
  await round()
  assert.deepEqual(await wakes(), [1, 2, 1], 'three deploy wakes on the task today: no fourth')
  assert.equal(await told_(), 5)
})

test('a failed deploy a later one already replaced tells nobody', async () => {
  const s = await setUp()
  await told('pull_request', { action: 'opened', ...s.pr(9) })
  await told('pull_request', s.merged(9, sha('f')))
  await told('deployment', s.deploy('deployment', 302, sha('f')))
  await told('deployment_status', s.deploy('deployment_status', 301, sha('f'), {}, { state: 'failure' }))
  const n = await asTableOwner()`select 1 from notification where object_id = ${s.t} and kind = 'deploy_failed'`
  assert.equal(n.length, 0)
})

test('an installation’s token is still minted without deployments, so one that has not accepted it keeps working', async () => {
  const id = Math.floor(Math.random() * 1e9)
  await installationToken(id)
  const asked = sent.find((x) => x.path === `/app/installations/${id}/access_tokens`)
  assert.deepEqual(asked?.body, {
    permissions: { contents: 'read', issues: 'write', pull_requests: 'read', checks: 'read', metadata: 'read' },
  })
})

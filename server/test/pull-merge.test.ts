import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { decodeJwt } from 'jose'
import { app } from '../src/http/routes.js'
import { MERGE } from '../src/http/pullMerge.js'
import { asAuthActor, withActor } from '../src/db.js'
import { closeRealtime, subscribe } from '../src/realtime.js'
import { sealSecret } from '../src/github.js'
import { issueAccessToken } from '../src/auth/tokens.js'
import { issueApiToken, startSession } from '../src/auth/flows.js'
import { addManager, addPerson, bearerFor, closeDb, makeOwner, makeProject, uuidv7 } from './helpers.js'

/*
 * A pull request, merged from its task,
 *
 * Project A is linked to acme/web, project B to acme/api. Mia runs A and
 * has push on GitHub; Ed may change anybody's task in A; Bob may only make
 * tasks there. Every refusal below is a door somebody could try, and none
 * of them may reach GitHub's merge.
 */

MERGE.settle = 0
after(async () => {
  await closeRealtime()
  await closeDb()
})

/* ------------------------------------------------------------ fake GitHub */

type FakePull = {
  state: string
  draft: boolean
  merged: boolean
  mergeable: boolean | null
  mergeable_state: string
  head: { ref: string; sha: string; label?: string; repo: { id: number } | null }
  base: { ref: string; repo: { id: number } }
  user?: { login: string }
  additions: number
  deletions: number
  changed_files: number
  title: string
}
const repos = new Map<number, { full_name: string; push: Set<string> }>()
const pulls = new Map<string, FakePull>()
const checks = new Map<string, { status: string; conclusion: string | null }[]>()
/* What GitHub answers to the next merge, and whether check runs are refused. */
const gh = { mergedSays: true, runsRefused: false }
const sent: { method: string; path: string; body: Record<string, unknown> | null; auth: string }[] = []
const real = globalThis.fetch
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (!url.startsWith('https://api.github.com')) return real(input, init)
  const path = url.slice('https://api.github.com'.length)
  const method = init?.method ?? 'GET'
  const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null
  const auth = (new Headers(init?.headers).get('authorization') ?? '').replace(/^Bearer /, '')
  sent.push({ method, path, body, auth })
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })
  const byId = /^\/repositories\/(\d+)$/.exec(path)
  if (byId) {
    const r = repos.get(Number(byId[1]))
    if (!r) return json({ message: 'Not Found' }, 404)
    return json({
      id: Number(byId[1]),
      full_name: r.full_name,
      permissions: { pull: true, push: r.push.has(auth), admin: false },
      allow_squash_merge: true,
      allow_merge_commit: true,
      allow_rebase_merge: false,
    })
  }
  const one = /^\/repos\/([^/]+\/[^/]+)\/pulls\/(\d+)(\/merge)?$/.exec(path)
  if (one) {
    const p = pulls.get(`${one[1]}#${one[2]}`)
    if (!p) return json({ message: 'Not Found' }, 404)
    if (one[3] && method === 'PUT') {
      if (body?.sha !== p.head.sha) return json({ message: 'Head branch was modified. Review and try the merge again.' }, 409)
      p.state = 'closed'
      p.merged = true
      if (!gh.mergedSays) return json({ sha: null, merged: false, message: 'Not merged' })
      return json({ sha: 'mergedsha', merged: true, message: 'Pull Request successfully merged' })
    }
    return json({ number: Number(one[2]), html_url: `https://github.com/${one[1]}/pull/${one[2]}`, ...p })
  }
  const runs = /^\/repos\/[^/]+\/[^/]+\/commits\/([0-9a-f]+)\/check-runs/.exec(path)
  if (runs) {
    if (gh.runsRefused) return json({ message: 'Resource not accessible by integration' }, 403)
    const all = checks.get(runs[1]!) ?? []
    const page = Number(/[?&]page=(\d+)/.exec(path)?.[1] ?? 1)
    return json({ total_count: all.length, check_runs: all.slice((page - 1) * 100, page * 100) })
  }
  /* Commit statuses need a permission the app has not got: never asked. */
  if (/\/commits\/[0-9a-f]+\/status$/.test(path)) return json({ message: 'Resource not accessible by integration' }, 403)
  return json({ message: 'Not Found' }, 404)
}) as typeof fetch

/* ---------------------------------------------------------------- set up */

async function send(method: string, path: string, token: string, body?: unknown) {
  const r = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, any> }
}
const sha = (c: string) => c.repeat(40)
const session = async (actorId: string, workspaceId: string) => (await startSession(actorId, workspaceId, {}, null)).access_token
const linkGithub = (actorId: string, workspaceId: string) =>
  asAuthActor(
    actorId,
    workspaceId,
    (tx) => tx`
      insert into github_person (actor_id, github_id, login, token_enc, token_until)
      values (${actorId}, ${Math.floor(Math.random() * 1e9)}, ${`gh${actorId.slice(0, 8)}`},
              ${sealSecret(`person-${actorId}`)}, now() + interval '1 hour')`,
  )

async function setUp() {
  const boss = await makeOwner()
  const ws = boss.workspaceId
  const a = await makeProject(boss.ctx, ws, 'Web')
  const b = await makeProject(boss.ctx, ws, 'Api')
  const mia = await addManager(boss.ctx, ws, [a, b])
  const ed = await addPerson(boss.ctx, ws, 'member', [a], ['task.create', 'edit.any'])
  const bob = await addPerson(boss.ctx, ws, 'member', [a], ['task.create', 'channel.create'])
  const repoA = Math.floor(Math.random() * 1e9)
  const repoB = repoA + 1
  const nameA = `acme/web${repoA}`
  const nameB = `acme/api${repoB}`
  const [backlog, review, done] = [uuidv7(), uuidv7(), uuidv7()]
  const t = uuidv7()
  const tb = uuidv7()
  const loose = uuidv7()
  await withActor(boss.ctx.actorId, ws, async (tx) => {
    for (const [id, name, icon, key, finishes] of [
      [backlog, 'Backlog', 'backlog', 'a0', false],
      [review, 'In review', 'review', 'a1', false],
      [done, 'Done', 'done', 'a2', true],
    ] as const) {
      await tx`insert into task_list (id, workspace_id, project_id, author_id, name, icon, sort_key, finishes)
               values (${id}, ${ws}, ${a}, ${boss.ctx.actorId}, ${name}, ${icon}, ${key}, ${finishes})`
    }
    await tx`insert into task (id, workspace_id, project_id, author_id, title, sort_key, list_id)
             values (${t}, ${ws}, ${a}, ${boss.ctx.actorId}, 'Merge button', 'a0', ${review})`
    await tx`insert into task (id, workspace_id, project_id, author_id, title, sort_key, list_id)
             values (${loose}, ${ws}, ${a}, ${boss.ctx.actorId}, 'Another', 'a1', ${backlog})`
    await tx`insert into task (id, workspace_id, project_id, author_id, title, sort_key)
             values (${tb}, ${ws}, ${b}, ${boss.ctx.actorId}, 'Api work', 'a0')`
    const install = uuidv7()
    await tx`insert into github_install (id, workspace_id, installation_id, account_login, account_type, installed_by)
             values (${install}, ${ws}, ${Math.floor(Math.random() * 1e9)}, 'acme', 'Organization', ${boss.ctx.actorId})`
    const [la, lb] = [uuidv7(), uuidv7()]
    await tx`insert into github_link (id, workspace_id, project_id, install_id, repo_id, repo_name, private, linked_by)
             values (${la}, ${ws}, ${a}, ${install}, ${repoA}, ${nameA}, true, ${boss.ctx.actorId}),
                    (${lb}, ${ws}, ${b}, ${install}, ${repoB}, ${nameB}, true, ${boss.ctx.actorId})`
    /* #7 names the task; #9 is in the same repository and names another;
       #8 is project B's. */
    for (const [link, project, task, n] of [
      [la, a, t, 7],
      [la, a, loose, 9],
      [lb, b, tb, 8],
    ] as const) {
      const pid = uuidv7()
      await tx`insert into github_pull (id, workspace_id, project_id, link_id, number, title, url, head_ref, head_sha, state)
               values (${pid}, ${ws}, ${project}, ${link}, ${n}, ${`PR ${n}`}, ${`https://github.com/x/pull/${n}`},
                       'tuf-1', ${sha('a')}, 'open')`
      await tx`insert into github_pull_task (workspace_id, project_id, pull_id, task_id) values (${ws}, ${project}, ${pid}, ${task})`
    }
  })
  repos.set(repoA, { full_name: nameA, push: new Set([`person-${mia.actorId}`, `person-${boss.ctx.actorId}`]) })
  repos.set(repoB, { full_name: nameB, push: new Set([`person-${mia.actorId}`]) })
  const fresh = (): FakePull => ({
    state: 'open',
    draft: false,
    merged: false,
    mergeable: true,
    mergeable_state: 'clean',
    head: { ref: 'tuf-1-merge-button', sha: sha('a'), label: 'acme:tuf-1-merge-button', repo: { id: repoA } },
    user: { login: 'coder' },
    base: { ref: 'main', repo: { id: repoA } },
    additions: 120,
    deletions: 14,
    changed_files: 6,
    title: 'Merge button',
  })
  pulls.set(`${nameA}#7`, fresh())
  pulls.set(`${nameA}#9`, fresh())
  pulls.set(`${nameB}#8`, {
    ...fresh(),
    head: { ref: 'tuf-2', sha: sha('a'), repo: { id: repoB } },
    base: { ref: 'main', repo: { id: repoB } },
  })
  checks.set(sha('a'), [{ status: 'completed', conclusion: 'success' }])
  /* Ed has not connected his GitHub. */
  for (const who of [mia.actorId, boss.ctx.actorId]) await linkGithub(who, ws)
  return { boss, ws, a, b, mia, ed, bob, t, tb, loose, nameA, repoA, done, fresh }
}
const press = (
  token: string,
  task: string,
  n: number,
  body: Record<string, unknown> = { merge: true, method: 'squash', head_sha: sha('a') },
) => send('POST', `/api/tasks/${task}/pulls/${n}/merge`, token, body)
const merges = () => sent.filter((s) => s.method === 'PUT' && s.path.endsWith('/merge'))

/* ----------------------------------------------------------------- tests */

test('only a person in a session of their own, who may merge here, merges — never an agent or a token of any kind', async () => {
  const { boss, ws, a, mia, bob, t } = await setUp()
  const before = merges().length

  // An agent on the project, through its own token.
  const bossT = await session(boss.ctx.actorId, ws)
  const made = await send('POST', '/api/agents', bossT, { name: 'Coder', project_ids: [a], reach: 'mcp' })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  assert.equal((await press(made.body.token, t, 7)).status, 403)
  // The person's own API token, and the owner's.
  assert.equal((await press(await issueApiToken(mia.actorId, ws, 'cli', [], 30, null), t, 7)).status, 403)
  assert.equal((await press(await issueApiToken(boss.ctx.actorId, ws, 'cli', [], 30, null), t, 7)).status, 403)
  // A token GitHub's changes are made with, even carrying a real session.
  const miaT = await session(mia.actorId, ws)
  const sid = decodeJwt(miaT).sid as string
  assert.equal((await press(await issueAccessToken({ sub: mia.actorId, workspace_id: ws, sid, via: 'github' }), t, 7)).status, 403)
  const imported = await press(await issueAccessToken({ sub: mia.actorId, workspace_id: ws, sid, via: 'import', imp: uuidv7() }), t, 7)
  assert.ok([401, 403].includes(imported.status), String(imported.status))
  // A token signed with no session behind it.
  assert.equal((await press(await bearerFor(mia.actorId, ws), t, 7)).status, 403)
  // A member who may only make tasks here.
  assert.equal((await press(await session(bob.actorId, ws), t, 7)).status, 403)
  // The window's read is refused to all the same.
  assert.equal((await send('GET', `/api/tasks/${t}/pulls/7/merge`, made.body.token)).status, 403)
  assert.equal((await send('GET', `/api/tasks/${t}/pulls/7/merge`, await session(bob.actorId, ws))).status, 403)

  // The press says it is the press: nothing else merges.
  assert.equal((await press(miaT, t, 7, { method: 'squash', head_sha: sha('a') })).status, 400)
  assert.equal((await press(miaT, t, 7, { merge: 'yes', method: 'squash', head_sha: sha('a') })).status, 400)
  assert.equal((await press(miaT, t, 7, { merge: true, method: 'octopus', head_sha: sha('a') })).status, 400)
  assert.equal((await press(miaT, t, 7, { merge: true, method: 'squash', head_sha: sha('a'), force: true })).status, 400)
  assert.equal((await press(miaT, t, 7, { merge: true, method: 'squash' })).status, 400)
  // And a read merges nothing.
  const read = await send('GET', `/api/tasks/${t}/pulls/7/merge`, miaT)
  assert.equal(read.status, 200, JSON.stringify(read.body))
  assert.equal(read.body.may, true)
  assert.equal(read.body.head_ref, 'tuf-1-merge-button')
  assert.equal(read.body.base_ref, 'main')
  assert.deepEqual(read.body.methods, ['squash', 'merge'])
  assert.equal(read.body.files_url.endsWith('/pull/7/files'), true)

  assert.equal(merges().length, before, 'nothing reached GitHub’s merge')
})

test('only this task’s pull request, in this project’s repository', async () => {
  const { ws, mia, t, tb, nameA, fresh } = await setUp()
  const miaT = await session(mia.actorId, ws)
  const before = merges().length
  // Project B's pull request, asked through project A's task.
  assert.equal((await press(miaT, t, 8)).status, 404)
  // The same repository's, naming another task.
  assert.equal((await press(miaT, t, 9)).status, 404)
  // A number nobody has.
  assert.equal((await press(miaT, t, 4242)).status, 404)
  assert.equal((await press(miaT, uuidv7(), 7)).status, 404)
  // B's own, from B's task, is fine to read — Mia runs B too.
  assert.equal((await send('GET', `/api/tasks/${tb}/pulls/8/merge`, miaT)).status, 200)
  // GitHub answering with a pull request into another repository.
  pulls.set(`${nameA}#7`, { ...fresh(), base: { ref: 'main', repo: { id: 1 } } })
  const other = await press(miaT, t, 7)
  assert.equal(other.status, 409)
  assert.equal(other.body.error.code, 'not_this_repository')
  assert.equal(merges().length, before)
})

test('a fork’s pull request that names the task is never merged from here, and says whose it is', async () => {
  const { ws, mia, t, nameA, fresh } = await setUp()
  const miaT = await session(mia.actorId, ws)
  const before = merges().length
  // A stranger's branch on a fork of the repository, named tuf-12-fix.
  pulls.set(`${nameA}#7`, {
    ...fresh(),
    head: { ref: 'tuf-12-fix', sha: sha('a'), label: 'stranger:tuf-12-fix', repo: { id: 4242 } },
    user: { login: 'stranger' },
  })
  const read = await send('GET', `/api/tasks/${t}/pulls/7/merge`, miaT)
  assert.equal(read.status, 200)
  assert.equal(read.body.may, false)
  assert.equal(read.body.why_not, 'fork')
  assert.equal(read.body.head_label, 'stranger:tuf-12-fix')
  assert.equal(read.body.author_login, 'stranger')
  const r = await press(miaT, t, 7)
  assert.equal(r.status, 409)
  assert.equal(r.body.error.code, 'fork')
  // A fork since deleted: its head names no repository at all.
  pulls.set(`${nameA}#7`, { ...fresh(), head: { ref: 'tuf-12-fix', sha: sha('a'), repo: null } })
  assert.equal((await press(miaT, t, 7)).body.error.code, 'fork')
  assert.equal(merges().length, before)
})

test('what is merged is what was drawn: a moved head, failed or running checks, a conflict or protection refuse before GitHub is asked', async () => {
  const { ws, mia, t, nameA, fresh } = await setUp()
  const miaT = await session(mia.actorId, ws)
  const before = merges().length
  const code = async (over: Partial<FakePull>, runs?: { status: string; conclusion: string | null }[]) => {
    pulls.set(`${nameA}#7`, { ...fresh(), ...over })
    checks.set(over.head?.sha ?? sha('a'), runs ?? [{ status: 'completed', conclusion: 'success' }])
    const r = await press(miaT, t, 7)
    assert.equal(r.status, 409, JSON.stringify(r.body))
    return r.body.error.code as string
  }
  assert.equal(await code({ head: { ref: 'tuf-1-merge-button', sha: sha('b'), repo: { id: fresh().head.repo!.id } } }), 'moved')
  assert.equal(await code({}, [{ status: 'completed', conclusion: 'failure' }]), 'checks_failed')
  assert.equal(await code({}, [{ status: 'in_progress', conclusion: null }]), 'checks_running')
  assert.equal(await code({ mergeable: false, mergeable_state: 'dirty' }), 'conflict')
  assert.equal(await code({ mergeable_state: 'blocked' }), 'blocked')
  assert.equal(await code({ mergeable_state: 'unstable' }), 'blocked')
  assert.equal(await code({ mergeable_state: 'behind' }), 'behind')
  assert.equal(await code({ mergeable: null, mergeable_state: 'unknown' }), 'checking')
  assert.equal(await code({ draft: true, mergeable_state: 'draft' }), 'draft')
  // A failed run on the second page of a hundred is still a failed run.
  const many = Array.from({ length: 150 }, (_, i) => ({ status: 'completed', conclusion: i === 130 ? 'failure' : 'success' }))
  assert.equal(await code({}, many), 'checks_failed')
  // Check runs GitHub will not show say nothing by themselves: GitHub's own state decides.
  gh.runsRefused = true
  assert.equal(await code({ mergeable_state: 'unstable' }), 'blocked')
  const read = await send('GET', `/api/tasks/${t}/pulls/7/merge`, miaT)
  pulls.set(`${nameA}#7`, fresh())
  const clean = await send('GET', `/api/tasks/${t}/pulls/7/merge`, miaT)
  gh.runsRefused = false
  assert.equal(read.body.why_not, 'blocked')
  assert.equal(clean.body.may, true, JSON.stringify(clean.body))
  assert.equal(clean.body.checks, null)
  assert.ok(!sent.some((x) => /\/commits\/[0-9a-f]+\/status$/.test(x.path)), 'commit statuses are never asked')
  assert.equal(merges().length, before, 'none of them reached GitHub’s merge')

  // GitHub answering that it did not merge: nothing is said merged here.
  pulls.set(`${nameA}#7`, fresh())
  checks.set(sha('a'), [{ status: 'completed', conclusion: 'success' }])
  gh.mergedSays = false
  const not = await press(miaT, t, 7)
  gh.mergedSays = true
  assert.equal(not.status, 409)
  assert.equal(not.body.error.code, 'refused_by_github')
  const [row] = await withActor(
    mia.actorId,
    ws,
    (tx) => tx<{ merged_by: string | null }[]>`
      select p.merged_by from github_pull p join github_pull_task pt on pt.pull_id = p.id where pt.task_id = ${t} and p.number = 7`,
  )
  assert.equal(row?.merged_by, null)

  // A method the repository does not allow.
  pulls.set(`${nameA}#7`, fresh())
  checks.set(sha('a'), [{ status: 'completed', conclusion: 'success' }])
  assert.equal((await press(miaT, t, 7, { merge: true, method: 'rebase', head_sha: sha('a') })).status, 400)
  // The drawn head merges, and GitHub is told which commit — a later one it refuses on the sha.
  const p = pulls.get(`${nameA}#7`)!
  const ok = await press(miaT, t, 7)
  assert.equal(ok.status, 200, JSON.stringify(ok.body))
  const put = merges().at(-1)!
  assert.equal(put.body?.sha, sha('a'))
  assert.equal(put.body?.merge_method, 'squash')
  assert.ok(p.merged)
})

/* The tab that merged ignores its own words, and GitHub's event finds the
   row merged already: the mark's word has no tab, or its list keeps saying
   Open. */
test('merged from the task: open lists hear it, the merging tab’s own among them', async () => {
  const { ws, a, mia, t } = await setUp()
  const heard: { object_id: string; tab: string | null }[] = []
  const stop = await subscribe(`project:${a}`, (e) => {
    if (e.kind === 'task.update') heard.push(e.payload as { object_id: string; tab: string | null })
  })
  try {
    const miaT = await session(mia.actorId, ws)
    assert.equal((await press(miaT, t, 7)).status, 200)
    await new Promise((r) => setTimeout(r, 300))
    assert.ok(heard.some((h) => h.object_id === t && h.tab === null))
    const listed = await send('GET', `/api/projects/${a}/tasks`, miaT)
    const row = (listed.body.tasks as { id: string; pull: { number: number; state: string } | null }[]).find((x) => x.id === t)
    assert.equal(row?.pull?.state, 'merged')
  } finally {
    stop()
  }
})

test('GitHub is asked as the person: no linked GitHub, or no push there, merges nothing', async () => {
  const { ws, ed, t, repoA } = await setUp()
  const before = merges().length
  // Ed may change anybody's task here, but has not connected GitHub.
  const edT = await session(ed.actorId, ws)
  const none = await press(edT, t, 7)
  assert.equal(none.status, 409)
  assert.equal(none.body.error.code, 'link_github')
  // Connected, and GitHub gives them no push.
  await linkGithub(ed.actorId, ws)
  const nope = await press(edT, t, 7)
  assert.equal(nope.status, 403)
  assert.equal(nope.body.error.code, 'github_forbidden')
  assert.equal(merges().length, before)
  // Never the installation's token, whoever asks.
  repos.get(repoA)!.push.add(`person-${ed.actorId}`)
  assert.equal((await press(edT, t, 7)).status, 200)
  const put = merges().at(-1)!
  assert.equal(put.auth, `person-${ed.actorId}`)
  assert.ok(!sent.some((s) => s.auth === 'inst-token'))
})

test('merged: the row says who, the task goes to done, the feed has its line, and an open merge approval on the task folds', async () => {
  const { boss, ws, a, mia, bob, t, done } = await setUp()
  const bossT = await session(boss.ctx.actorId, ws)
  const made = await send('POST', '/api/agents', bossT, { name: 'Coder', project_ids: [a], reach: 'mcp' })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const agent = made.body.token as string
  const agentOf = async (name: string) => {
    const m = await send('POST', '/api/agents', bossT, { name, project_ids: [a], reach: 'mcp' })
    assert.equal(m.status, 201, JSON.stringify(m.body))
    return m.body.token as string
  }
  const ask = async (token: string, what: string, ref?: string) => {
    const r = await send('POST', `/api/tasks/${t}/approvals`, token, { what, kind: 'github.merge', ...(ref ? { ref } : {}) })
    assert.equal(r.status, 201, JSON.stringify(r.body))
    return r.body.id as string
  }
  // Names #7 in its words; by its head commit's start; another pull request; nothing at all.
  const asked = await ask(agent, 'Merge #7 into main')
  const byCommit = await ask(await agentOf('Second'), 'Merge it', sha('a').slice(0, 7))
  const another = await ask(await agentOf('Third'), 'Merge the other one', 'pull/99')
  const vague = await ask(await agentOf('Fourth'), 'Merge it')
  // And one already approved, which no run has used yet.
  const pressed = await ask(await agentOf('Fifth'), 'Merge #213 into main', 'pull/213')
  assert.equal((await send('PUT', `/api/comments/${pressed}/answer`, bossT, { choice: 0 })).status, 200)
  const other = await send('POST', `/api/tasks/${t}/approvals`, agent, { what: 'Send the release notes', kind: 'mail.send' })
  assert.equal(other.status, 201)

  // Bob cannot fold or spend them by hand: he merged nothing here.
  await assert.rejects(
    withActor(bob.actorId, ws, (tx) => tx`select * from fold_merge_approvals(${t}, 7, ${sha('a')})`),
    /folded only by the person who merged/,
  )

  const miaT = await session(mia.actorId, ws)
  const r = await press(miaT, t, 7)
  assert.equal(r.status, 200, JSON.stringify(r.body))
  assert.deepEqual({ ...r.body, sha: undefined }, { ok: true, merged: true, sha: undefined, moved: true, folded: 3 })

  const read = await send('GET', `/api/tasks/${t}`, miaT)
  const pull = (read.body.github.pulls as Record<string, unknown>[]).find((p) => p.number === 7)!
  assert.equal(pull.state, 'merged')
  assert.equal(typeof pull.merged_by_name, 'string')
  assert.ok(pull.merged_at)
  assert.equal(read.body.task.list_id, done, 'to the project’s done list')

  // The merge approval folds, said on the wire as closed with closed_merged; the other kind stays open.
  const answer = async (id: string) => (await send('GET', `/api/comments/${id}/answer`, miaT)).body
  for (const id of [asked, byCommit]) {
    const q = await answer(id)
    assert.equal(q.closed_why, 'closed')
    assert.equal(q.closed_merged, true)
    assert.equal(q.merged_pull, 7, 'which pull request')
    assert.equal(q.answer, null)
  }
  // One about another pull request, or about none, stays open.
  for (const id of [another, vague]) assert.equal((await answer(id)).closed_why ?? null, null)
  const o = await send('GET', `/api/comments/${other.body.id}/answer`, agent)
  assert.equal(o.body.closed_why ?? null, null)
  // The Approve no run used is spent: kept as pressed, closed, and no run of its agent can take it.
  const spent = await answer(pressed)
  assert.equal(spent.answer, 0)
  assert.equal(spent.closed_merged, true)
  const [kept] = await withActor(
    mia.actorId,
    ws,
    (tx) => tx<{ closed_at: Date | null; approval_used_at: Date | null }[]>`
      select closed_at, approval_used_at from comment where id = ${pressed}`,
  )
  assert.ok(kept?.closed_at, 'closed, so approvals_for_run, which reads only unclosed ones, opens nothing with it')
  assert.equal(kept?.approval_used_at, null)
  // An answer to a folded one is refused: it opens nothing.
  assert.equal((await send('PUT', `/api/comments/${asked}/answer`, miaT, { choice: 0 })).status, 409)

  const [line] = await withActor(
    mia.actorId,
    ws,
    (tx) => tx<{ actor_id: string; meta: Record<string, unknown> }[]>`
      select actor_id, meta from activity_event where object_id = ${t} and action = 'task.merge'`,
  )
  assert.equal(line?.actor_id, mia.actorId)
  assert.equal(line?.meta.number, 7)
  assert.equal(line?.meta.base, 'main')
  assert.equal(line?.meta.method, 'squash')

  // Pressed again: GitHub says it is merged, and nothing is sent.
  const before = merges().length
  const again = await press(miaT, t, 7)
  assert.equal(again.status, 409)
  assert.equal(again.body.error.code, 'merged')
  assert.equal(merges().length, before)
})

test('the database says who merged it only as the person writing, once, and never as an agent', async () => {
  const { boss, ws, a, mia, bob, t } = await setUp()
  const [pull] = await withActor(
    mia.actorId,
    ws,
    (tx) => tx<{ id: string }[]>`
      select p.id from github_pull p join github_pull_task pt on pt.pull_id = p.id where pt.task_id = ${t} and p.number = 7`,
  )
  // Bob writing Mia's name.
  await assert.rejects(
    withActor(bob.actorId, ws, (tx) => tx`update github_pull set state = 'merged', merged_by = ${mia.actorId} where id = ${pull!.id}`),
    /only by the person who pressed it/,
  )
  // Not merged is not said merged.
  await assert.rejects(
    withActor(mia.actorId, ws, (tx) => tx`update github_pull set merged_by = ${mia.actorId} where id = ${pull!.id}`),
    /only by the person who pressed it/,
  )
  // An agent, as itself.
  const bossT = await session(boss.ctx.actorId, ws)
  const made = await send('POST', '/api/agents', bossT, { name: 'Coder', project_ids: [a], reach: 'mcp' })
  const agentId = made.body.agent_id as string
  await assert.rejects(
    withActor(agentId, ws, (tx) => tx`update github_pull set state = 'merged', merged_by = ${agentId} where id = ${pull!.id}`),
    /only by the person who pressed it/,
  )
  // Mia as herself, once; and not again as somebody else.
  await withActor(mia.actorId, ws, (tx) => tx`update github_pull set state = 'merged', merged_by = ${mia.actorId} where id = ${pull!.id}`)
  await assert.rejects(
    withActor(boss.ctx.actorId, ws, (tx) => tx`update github_pull set merged_by = ${boss.ctx.actorId} where id = ${pull!.id}`),
    /only by the person who pressed it/,
  )
})

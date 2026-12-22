import './storageOfItsOwn.js'
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { app } from '../src/http/routes.js'
import { RUNNER } from '../src/http/runner.js'
import { issueApiToken, startSession } from '../src/auth/flows.js'
import { bounded, withActor as inOne } from '../src/db.js'
import { put as store } from '../src/storage.js'
import { projectsOf as asanaProjects } from '../src/asana.js'
import { projectsOf as jiraProjects } from '../src/jira.js'
import { teamsOf } from '../src/linear.js'
import { forStrangers } from '../src/yjson.js'
import { closeRealtime } from '../src/realtime.js'
import { addManager, addPerson, asTableOwner, closeDb, makeOwner, makeProject, uuidv7 } from './helpers.js'

/*
 * The weekly audit of 20 December 2026, what is not about a
 * workspace's own domain. Each finding as
 * the attack, refused, and the use it must not break. The domain's are in
 * `cloud/weekly-audit.test.ts`.
 */
RUNNER.wait = 100
RUNNER.poll = 30
const real = globalThis.fetch
after(async () => {
  globalThis.fetch = real
  await rm(process.env.STORAGE_DIR!, { recursive: true, force: true })
  await closeRealtime()
  await closeDb()
})

type Json = Record<string, any>
async function call(method: string, path: string, token: string | null, body?: unknown): Promise<{ status: number; body: Json }> {
  const r = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Json }
}
const text = (t: string) => ({ type: 'text', text: t })
const doc = (...content: unknown[]) => ({ type: 'doc', content })

/* ----------------------------------------------- 3. an import by a token */

test('an import is started, stopped and invited from by a person, never through a token of theirs', async () => {
  const o = await makeOwner()
  const token = await issueApiToken(o.ctx.actorId, o.workspaceId, 'mine')
  const id = uuidv7()
  for (const [path, body] of [
    ['/api/import/tuff/archive', {}],
    [`/api/import/tuff/${id}/start`, { confirm: true }],
    [`/api/import/tuff/${id}/invite`, { confirm: true }],
    ['/api/import/linear', { key: `lin_api_${'a'.repeat(30)}`, teams: ['t'] }],
    ['/api/import/linear/teams', { key: `lin_api_${'a'.repeat(30)}` }],
    ['/api/import/jira/projects', { site: 'acme.atlassian.net', email: 'a@example.com', token: 'a'.repeat(30) }],
    [`/api/import/linear/${id}/stop`, {}],
  ] as const)
    assert.equal((await call('POST', path, token, body)).status, 403, path)
  // The person's own session is past that door: refused for what is there, not for who asks.
  assert.equal((await call('POST', `/api/import/linear/${id}/stop`, o.token)).status, 404)

  // And the database asks: the same owner, the request a tool's.
  const archive = `${o.workspaceId}/${uuidv7()}`
  const begin = (tool: boolean, one: string) =>
    bounded({ actorId: o.ctx.actorId, tokenProjectIds: [], viaMcp: tool }, () =>
      inOne(
        o.ctx.actorId,
        o.workspaceId,
        (tx) => tx`select tuff_import_begin(${one}, 'sealed', ${archive}, ${tx.json([])}, ${randomBytes(32).toString('hex')})`,
      ),
    )
  await assert.rejects(begin(true, uuidv7()), /not the owner/)
  await begin(false, id)
  await asTableOwner()`update linear_import set progress = '{"preview": {}}'::jsonb where id = ${id}`
  const ask = async (tool: boolean, fn: 'start' | 'invite' | 'stop') =>
    bounded({ actorId: o.ctx.actorId, tokenProjectIds: [], viaMcp: tool }, () =>
      inOne(o.ctx.actorId, o.workspaceId, async (tx) => {
        const [r] =
          fn === 'start'
            ? await tx<{ ok: boolean }[]>`select tuff_import_start(${id}) as ok`
            : fn === 'stop'
              ? await tx<{ ok: boolean }[]>`select linear_import_stop(${id}) as ok`
              : await tx<{ ok: boolean }[]>`select tuff_import_invite_once(${id}) as ok`
        return r!.ok
      }),
    )
  const state = async () => (await asTableOwner()<{ state: string }[]>`select state from linear_import where id = ${id}`)[0]!.state
  assert.equal(await ask(true, 'start'), false)
  assert.equal(await state(), 'waiting')
  assert.equal(await ask(false, 'start'), true)
  assert.equal(await ask(true, 'stop'), false)
  assert.equal(await state(), 'running')
  assert.equal(await ask(false, 'stop'), true)
  await asTableOwner()`update linear_import set state = 'done' where id = ${id}`
  assert.equal(await ask(true, 'invite'), false)
  assert.equal(await ask(false, 'invite'), true)
})

/* ------------------------------------------------- 5. a shared board's files */

test('a shared board opens its pictures and no other file, by their bytes and not by what they are called', async () => {
  const o = await makeOwner()
  const p = await makeProject(o.ctx, o.workspaceId, 'Site')
  const list = (await call('POST', `/api/projects/${p}/lists`, o.token, { name: 'Todo' })).body.id as string
  const t = await call('POST', `/api/projects/${p}/tasks`, o.token, { title: 'Look', list_id: list })
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
  const PDF = new TextEncoder().encode('%PDF-1.7 the contract')
  const file = async (name: string, bytes: Uint8Array, type: string, drawn?: Uint8Array) => {
    const id = uuidv7()
    const kept = await store(o.workspaceId, bytes, type)
    const small = drawn ? await store(o.workspaceId, drawn, 'image/png') : null
    await asTableOwner()`
      insert into file (id, workspace_id, project_id, author_id, name, storage_key, display_key, content_type)
      values (${id}, ${o.workspaceId}, ${p}, ${o.ctx.actorId}, ${name}, ${kept.key}, ${small?.key ?? null}, ${type})`
    return id
  }
  const shot = await file('shot.png', PNG, 'image/png')
  const contract = await file('contract.pdf', PDF, 'application/pdf')
  const disguised = await file('contract.png', PDF, 'image/png')
  const phone = await file('IMG_1.HEIC', new Uint8Array(32), 'image/heic', PNG)
  const body = doc(...[shot, contract, disguised, phone].map((fileId) => ({ type: 'attachment', attrs: { fileId, name: 'x' } })))
  await asTableOwner()`update task set body = ${asTableOwner().json(body as never)} where id = ${t.body.id}`
  const link = (await call('PUT', `/api/projects/${p}/public`, o.token, { public: true })).body.token as string
  const open = await call('GET', `/api/public/boards/${link}/tasks/${t.body.number}`, null)
  assert.equal(open.status, 200)
  assert.deepEqual(Object.keys(open.body.pictures).sort(), [shot, phone].sort())
  // A HEIC goes as the copy a browser draws, never the camera's own.
  assert.equal(open.body.pictures[phone].url, open.body.pictures[phone].display_url)
})

/* ------------------------------------------------------ 8. a person's id */

test('a stranger reads a person named in a body as a name, never an id — on a board, in a document, in a line made a task', async () => {
  const o = await makeOwner()
  const p = await makeProject(o.ctx, o.workspaceId, 'Site')
  const body = doc({
    type: 'paragraph',
    content: [text('Ask '), { type: 'mention', attrs: { id: o.ctx.actorId, label: 'Sam Lee' } }, text(' first')],
  })
  const read = doc({ type: 'paragraph', content: [text('Ask @Sam Lee first')] })
  assert.deepEqual(forStrangers(body), read)
  const list = (await call('POST', `/api/projects/${p}/lists`, o.token, { name: 'Todo' })).body.id as string
  const t = await call('POST', `/api/projects/${p}/tasks`, o.token, { title: 'Look', list_id: list, body })
  assert.equal(t.status, 201, JSON.stringify(t.body))
  const link = (await call('PUT', `/api/projects/${p}/public`, o.token, { public: true })).body.token as string
  const card = await call('GET', `/api/public/boards/${link}/tasks/${t.body.number}`, null)
  assert.deepEqual(card.body.task.body, read)
  assert.ok(!JSON.stringify(card.body).includes(o.ctx.actorId))
  const f = await call('POST', `/api/projects/${p}/files`, o.token, { name: 'Brief', body })
  const shared = await call('PUT', `/api/files/${f.body.id}/public`, o.token, { public: true })
  const page = await call('GET', `/api/public/docs/${shared.body.token}`, null)
  assert.equal(page.status, 200)
  assert.ok(!JSON.stringify(page.body).includes(o.ctx.actorId))
  assert.ok(JSON.stringify(page.body).includes('Ask @Sam Lee first'))
  // Inside, it is a mention still.
  assert.ok(JSON.stringify((await call('GET', `/api/tasks/${t.body.id}`, o.token)).body).includes(o.ctx.actorId))
})

/* ---------------------------------------- 13. what another product answers */

test('Linear, Jira and Asana are read to a cap, and a key follows no redirect', async () => {
  const jiraKey = { site: 'acme.atlassian.net', email: 'a@example.com', token: 't'.repeat(24) }
  const sources: [string, () => Promise<unknown>, unknown][] = [
    ['Linear', () => teamsOf('lin_api_key'), { data: { teams: { nodes: [{ id: 't', key: 'E', name: 'Eng', issueCount: 1 }] } } }],
    ['Jira', () => jiraProjects(jiraKey), { values: [{ id: '1', key: 'E', name: 'Eng' }], isLast: true }],
    ['Asana', () => asanaProjects('1/2:abc'), { data: [] }],
  ]
  try {
    for (const [name, ask, fine] of sources) {
      // An answer without an end, a megabyte at a time: given up, not kept.
      let sent = 0
      let gone = false
      globalThis.fetch = (async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            pull(c) {
              sent++
              c.enqueue(new Uint8Array(1024 * 1024).fill(32))
            },
            cancel() {
              gone = true
            },
          }),
          { headers: { 'content-type': 'application/json' } },
        )) as typeof fetch
      await assert.rejects(ask(), new RegExp(`${name} answered with more`), name)
      assert.ok(gone && sent < 40, `${name}: ${sent} MB read`)

      // Sent elsewhere: not gone after, and the key with it.
      const asked: { url: string; redirect: unknown }[] = []
      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        asked.push({ url: String(input), redirect: init?.redirect })
        return new Response(null, { status: 302, headers: { location: 'https://evil.example/' } })
      }) as typeof fetch
      await assert.rejects(ask(), new RegExp(`${name} answered 302`), name)
      assert.equal(asked.length, 1)
      assert.equal(asked[0]!.redirect, 'manual', name)

      globalThis.fetch = (async () => Response.json(fine)) as typeof fetch
      await ask()
    }
  } finally {
    globalThis.fetch = real
  }
})

/* ----------------------------------------------- 14. who shares, in the row */

test('the database shares a board for whoever runs the project, in person, and for nobody else', async () => {
  const o = await makeOwner()
  const p = await makeProject(o.ctx, o.workspaceId, 'Site')
  const member = await addPerson(o.ctx, o.workspaceId, 'member', [p], ['task.create', 'edit.any'])
  const lead = await addManager(o.ctx, o.workspaceId, [p])
  const share = (who: string, tool = false) =>
    bounded({ actorId: who, tokenProjectIds: [], viaMcp: tool }, () =>
      inOne(
        who,
        o.workspaceId,
        (tx) => tx`insert into public_board (project_id, workspace_id, token)
                   values (${p}, ${o.workspaceId}, ${randomBytes(18).toString('base64url')}) returning token`,
      ),
    )
  const lock = (who: string, tool = false) =>
    bounded({ actorId: who, tokenProjectIds: [], viaMcp: tool }, () =>
      inOne(
        who,
        o.workspaceId,
        (tx) => tx`update public_board set password_hash = 'x', password_at = now() where project_id = ${p} returning 1`,
      ),
    )
  const off = (who: string, tool = false) =>
    bounded({ actorId: who, tokenProjectIds: [], viaMcp: tool }, () =>
      inOne(who, o.workspaceId, (tx) => tx`delete from public_board where project_id = ${p} returning 1`),
    )
  await assert.rejects(share(member.actorId), /row-level security/)
  await assert.rejects(share(lead.actorId, true), /row-level security/)
  await assert.rejects(share(o.ctx.actorId, true), /row-level security/)
  assert.equal((await share(lead.actorId)).length, 1)
  assert.equal((await lock(member.actorId)).length, 0)
  assert.equal((await lock(lead.actorId, true)).length, 0)
  assert.equal((await lock(o.ctx.actorId)).length, 1)
  assert.equal((await off(member.actorId)).length, 0)
  // Taking it off the web is whoever runs the project's, a token of theirs included.
  assert.equal((await off(lead.actorId, true)).length, 1)
  assert.equal((await share(o.ctx.actorId)).length, 1)
  assert.equal((await off(o.ctx.actorId)).length, 1)
  // An unproved address shares nothing, an owner's included.
  await asTableOwner()`update app_user set email_verified_at = null where actor_id = ${o.ctx.actorId}`
  await assert.rejects(share(o.ctx.actorId), /row-level security/)
})

/* -------------------------------------------, 3. asked with the switch */

test('with its switch on, an agent that asks to push, merge or delete a branch is told yes, and nobody is told', async () => {
  const o = await makeOwner()
  const me = (await startSession(o.ctx.actorId, o.workspaceId, {}, null)).access_token
  const p = await makeProject(o.ctx, o.workspaceId, 'Site')
  const made = await call('POST', '/api/agents', me, { name: 'Runner', project_ids: [p], reach: 'runner' })
  const agent = { id: made.body.agent_id as string, token: made.body.token as string }
  const t = await call('POST', `/api/projects/${p}/tasks`, me, { title: 'Ship it' })
  const ask = async (kind: string) => {
    const r = await call('POST', `/api/tasks/${t.body.id}/approvals`, agent.token, { what: 'Do it', kind })
    assert.equal(r.status, 201, JSON.stringify(r.body))
    return r.body
  }
  const flip = (on: boolean) => call('PUT', `/api/agents/${agent.id}/git-without-asking`, me, { on })
  const told = async () =>
    (
      await asTableOwner()<{ n: number }[]>`
        select count(*)::int as n from notification where object_id = ${t.body.id} and actor_id = ${o.ctx.actorId} and kind = 'asked'`
    )[0]!.n

  const claim = async () => {
    const r = await call('POST', '/api/runner/claim', agent.token, { machine: 'Mac', cli: 'claude', cli_version: '2.1.332' })
    assert.equal(r.status, 200, 'a run waits')
    return r.body.run as { id: string; git_without_asking: boolean }
  }
  const finish = (id: string) => call('POST', `/api/runner/runs/${id}/finish`, agent.token, { outcome: 'done' })
  const again = async () => {
    const r = await call('POST', `/api/tasks/${t.body.id}/comments`, me, {
      body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'mention', attrs: { id: agent.id, label: 'Runner' } }] }] },
    })
    assert.ok(r.status < 300, JSON.stringify(r.body))
    return claim()
  }

  // Off: a person is asked, as before.
  assert.equal((await call('PATCH', `/api/tasks/${t.body.id}`, me, { assignee_ids: [agent.id] })).status, 200)
  const off = await claim()
  assert.equal(off.git_without_asking, false)
  const waits = await ask('git.push')
  assert.deepEqual([waits.approved, waits.standing], [null, false])
  assert.equal(await told(), 1)
  // Turned on under a run its runner still holds: that one asks as before, once.
  assert.equal((await flip(true)).status, 200)
  const still = await ask('git.push')
  assert.deepEqual([still.approved, still.standing, 'held_by_domain' in still], [null, false, false])
  assert.equal(await told(), 2)
  await finish(off.id)
  // With no run at all, nothing says it may.
  assert.equal((await ask('git.push')).approved, null)
  const last = await ask('git.push')
  const before = await told()
  const on = await again()
  assert.equal(on.git_without_asking, true)
  for (const kind of ['git.push', 'github.merge', 'branch.delete']) {
    const r = await ask(kind)
    assert.deepEqual([r.id, r.asked, r.approved, r.standing], [null, [], true, true], kind)
    // The question it left open is folded: there is nothing to answer any more.
    if (kind === 'git.push') assert.deepEqual(r.replaced, [last.id])
  }
  assert.equal(await told(), before, 'nobody new is told')
  const [left] = await asTableOwner()<{ n: number }[]>`
    select count(*)::int as n from comment where object_id = ${t.body.id} and approval_kind is not null and closed_at is null`
  assert.equal(left!.n, 0, 'and no approval is left for a later run to spend')
  // Anything else is asked still.
  assert.equal((await ask('mail.send')).approved, null)
  // Off again: asked again.
  assert.equal((await flip(false)).status, 200)
  assert.equal((await ask('git.push')).approved, null)
  await finish(on.id)

  // And a trial asks nothing, the switch on or off.
  assert.equal((await flip(true)).status, 200)
  const run = uuidv7()
  await asTableOwner()`
    insert into agent_run (id, workspace_id, agent_id, project_id, object_type, object_id, reason, by_id, chain, state, started_at, trial)
    values (${run}, ${o.workspaceId}, ${agent.id}, ${p}, 'task', ${t.body.id}, 'assigned', ${o.ctx.actorId}, 0, 'running', now(), true)`
  const { generateToken, hashToken } = await import('../src/auth/crypto.js')
  const token = generateToken('tok')
  await asTableOwner()`
    insert into api_token (id, actor_id, workspace_id, name, token_hash, expires_at, read_only, run_id)
    values (${uuidv7()}, ${agent.id}, ${o.workspaceId}, 'trial', ${hashToken(token)}, now() + interval '1 hour', true, ${run})`
  const tried = await call('POST', `/api/tasks/${t.body.id}/approvals`, token, { what: 'Do it', kind: 'git.push' })
  assert.equal(tried.status, 403, JSON.stringify(tried.body))
})

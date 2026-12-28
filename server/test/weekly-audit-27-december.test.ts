import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../src/http/routes.js'
import { hashToken } from '../src/auth/crypto.js'
import { edition } from '../src/edition.js'
import { pictureAddress } from '../src/githubIssues.js'
import { spendOn } from '../src/http/limits.js'
import { provedHere } from '../src/importBase.js'
import { outbox } from '../src/mail.js'
import { closeRealtime } from '../src/realtime.js'
import { addPerson, asTableOwner, closeDb, inWorkspace, makeOwner, makeProject, resetSent, stamp } from './helpers.js'

/*
 * The weekly audit of 27 December 2026.
 * Each finding as the attack, refused, and the use it must not break. The
 * workspace's own domain is in `cloud/weekly-audit-27-december.test.ts`,
 * the edge in `edge.test.ts`, the runner's guard in `runner/test`.
 */
after(async () => {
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
/** Somebody on a project with an address: proved, proved by a handed link alone, or proved by nobody. */
async function withAddress(actorId: string, email: string, how: 'proved' | 'by hand' | 'unproved') {
  const proved = how === 'unproved' ? null : new Date()
  await asTableOwner()`
    insert into app_user (actor_id, email, email_verified_at, email_by_hand)
    values (${actorId}, ${email}, ${proved}, ${how === 'by hand'})
    on conflict (actor_id) do update set email = excluded.email, email_verified_at = excluded.email_verified_at, email_by_hand = excluded.email_by_hand`
}

/* ------------------------------------- 1. an import and an address nobody proved */

test('an import knows people by an address they have proved, never by one somebody signed up with', async () => {
  const boss = await makeOwner()
  const project = await makeProject(boss.ctx, boss.workspaceId, 'Books')
  const s = stamp()
  const [mallory, handed, real] = await Promise.all([1, 2, 3].map(() => addPerson(boss.ctx, boss.workspaceId, 'member', [project])))
  await withAddress(mallory!.actorId, `cfo${s}@acme.example`, 'unproved')
  await withAddress(handed!.actorId, `handed${s}@acme.example`, 'by hand')
  await withAddress(real!.actorId, `Real${s}@acme.example`, 'proved')
  const here = async () =>
    (await inWorkspace(boss.ctx.actorId, boss.workspaceId, (tx) => provedHere(tx, boss.workspaceId))).map((p) => p.email)
  assert.ok((await here()).includes(`real${s}@acme.example`))
  assert.ok(!(await here()).some((e) => /^(cfo|handed)/.test(e)))

  // A spreadsheet's task for the colleague whose address was taken goes to nobody, and says whose it was.
  const made = await call('POST', `/api/projects/${project}/import/tasks`, boss.token, {
    tasks: [
      { title: 'Sign the accounts', assignee: `cfo${s}@acme.example` },
      { title: 'Pay the rent', assignee: `real${s}@acme.example` },
    ],
  })
  assert.ok(made.status < 300, JSON.stringify(made))
  const rows = await asTableOwner()<{ title: string; assignee_ids: string[]; body: unknown }[]>`
    select title, assignee_ids, body from task where project_id = ${project} order by title`
  assert.deepEqual(
    rows.map((r) => [r.title, r.assignee_ids]),
    [
      ['Pay the rent', [real!.actorId]],
      ['Sign the accounts', []],
    ],
  )
  assert.match(JSON.stringify(rows[1]!.body), /Assigned to cfo/)
})

test('attack: called by a colleague’s address, or signed up with it, nobody is given their task or their words', async () => {
  const boss = await makeOwner()
  const project = await makeProject(boss.ctx, boss.workspaceId, 'Books')
  const s = stamp()
  const email = `cfo${s}@acme.example`
  const [mallory, real] = await Promise.all([1, 2].map(() => addPerson(boss.ctx, boss.workspaceId, 'member', [project])))
  await withAddress(mallory!.actorId, email, 'unproved')
  await withAddress(real!.actorId, `real${s}@acme.example`, 'proved')
  await asTableOwner()`update actor set name = ${email} where id = ${mallory!.actorId}`
  await asTableOwner()`update actor set name = ${`Ann ${s}`} where id = ${real!.actorId}`

  const tasks = await call('POST', `/api/projects/${project}/import/tasks`, boss.token, {
    tasks: [
      { title: 'Sign the accounts', assignee: email },
      { title: 'Pay the rent', assignee: `ann ${s}` },
    ],
  })
  assert.ok(tasks.status < 300, JSON.stringify(tasks))
  const given = await asTableOwner()<{ title: string; assignee_ids: string[] }[]>`
    select title, assignee_ids from task where project_id = ${project} order by title`
  assert.deepEqual(
    given.map((r) => [r.title, r.assignee_ids]),
    [
      ['Pay the rent', [real!.actorId]],
      ['Sign the accounts', []],
    ],
  )

  // A room from Slack: the proved colleague's words are theirs, and the other's stay the name they were said under.
  const room = await call('POST', `/api/projects/${project}/conversations`, boss.token, { name: 'finance' })
  assert.equal(room.status, 201, JSON.stringify(room))
  const at = new Date(Date.now() - 86_400_000).toISOString()
  const came = await call('POST', `/api/conversations/${room.body.id}/import`, boss.token, {
    messages: [
      { key: '1', name: 'Real CFO', email, text: 'Budget approved', at },
      { key: '2', name: 'Ann', email: `REAL${s}@acme.example`, text: 'Thanks', at },
    ],
  })
  assert.ok(came.status < 300, JSON.stringify(came))
  const by = async (key: string) =>
    (
      await asTableOwner()<
        { author_id: string; said_as: string | null }[]
      >`select author_id, said_as from message where id = ${came.body.ids[key]}`
    )[0]!
  assert.deepEqual({ ...(await by('1')) }, { author_id: boss.ctx.actorId, said_as: 'Real CFO' })
  assert.deepEqual({ ...(await by('2')) }, { author_id: real!.actorId, said_as: null })
})

test('on a server of one’s own that sends no mail, a handed link is the proof there is', async () => {
  const boss = await makeOwner()
  const s = stamp()
  const [handed, open] = await Promise.all([1, 2].map(() => addPerson(boss.ctx, boss.workspaceId, 'member')))
  await withAddress(handed!.actorId, `handed${s}@acme.example`, 'by hand')
  await withAddress(open!.actorId, `open${s}@acme.example`, 'unproved')
  const mail = { RESEND_API_KEY: process.env.RESEND_API_KEY, SMTP_HOST: process.env.SMTP_HOST, SMTP_URL: process.env.SMTP_URL }
  for (const k of Object.keys(mail)) delete process.env[k]
  edition.instance = true
  try {
    const here = (await inWorkspace(boss.ctx.actorId, boss.workspaceId, (tx) => provedHere(tx, boss.workspaceId))).map((p) => p.email)
    assert.ok(here.includes(`handed${s}@acme.example`))
    assert.ok(!here.includes(`open${s}@acme.example`))
  } finally {
    edition.instance = false
    for (const [k, v] of Object.entries(mail)) if (v !== undefined) process.env[k] = v
  }
})

/* --------------------------------------------- 3. a forgotten password's clock */

test('a forgotten password is counted alike for an address that has an account and one that has none', async () => {
  const me = await makeOwner()
  const email = `forgot${stamp()}@example.com`
  await withAddress(me.ctx.actorId, email, 'proved')
  const nobody = `nobody${stamp()}@example.com`
  for (let i = 0; i < 5; i++)
    for (const who of [email, nobody])
      assert.deepEqual(await call('POST', '/auth/password/forgot', null, { email: who }), { status: 200, body: { ok: true } })
  await resetSent(email)
  for (const who of [email, nobody]) {
    assert.equal(await spendOn(`forgot:${hashToken(who)}`, 5, 3600), false, 'both have spent it')
    assert.deepEqual(
      await call('POST', '/auth/password/forgot', null, { email: who }),
      { status: 200, body: { ok: true } },
      'and hear the same',
    )
  }
  await new Promise((r) => setTimeout(r, 300))
  assert.ok(outbox.filter((m) => m.to === email).length <= 5)
  assert.equal(outbox.filter((m) => m.to === nobody).length, 0)
})

/* ---------------------------------------- 9. GitHub's pictures at another port */

test('a picture is asked of GitHub at its own port, with nobody’s name in the address', () => {
  assert.ok(pictureAddress('https://github.com/user-attachments/assets/x'))
  assert.ok(pictureAddress('https://github.com:443/user-attachments/assets/x'))
  for (const at of [
    'https://github.com:8443/user-attachments/assets/x',
    'https://me@github.com/user-attachments/assets/x',
    'https://:pw@github.com/user-attachments/assets/x',
    'http://github.com/user-attachments/assets/x',
    'https://github.com/o/r/x.png',
    'https://github.com.evil.example/user-attachments/assets/x',
    'nonsense',
  ])
    assert.equal(pictureAddress(at), null, at)
})

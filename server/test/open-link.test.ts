import { randomInt } from 'node:crypto'
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../src/http/routes.js'
import { registerUser } from '../src/auth/flows.js'
import { outbox } from '../src/mail.js'
import { spendOn } from '../src/http/limits.js'
import { asTableOwner, closeDb, inviteLinkTo, makeOwner, makeProject, stamp, withLetters, withNoMail } from './helpers.js'

/*
 * An open link says the same to every address, migration 563,
 * Mallory
 * makes a workspace and a link to ask whether Bob has an account.
 */
after(closeDb)

const PASSWORD = 'correct-horse-battery-staple'
let network = 0
async function send(path: string, token: string | null, body?: unknown, from?: string) {
  const r = await withLetters(
    app.request(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': from ?? `10.11.${++network >> 8}.${network & 255}`,
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  )
  const text = await r.text()
  return { status: r.status, text, headers: [...r.headers].sort(), body: JSON.parse(text) as Record<string, any> }
}
type Owner = Awaited<ReturnType<typeof makeOwner>>
const link = async (o: Owner, more: Record<string, unknown> = {}) => {
  const made = await send('/api/invites', o.token, { rights: [], ...more })
  assert.equal(made.status, 200, made.text)
  return made.body as { id: string; token: string }
}
const accept = (token: string, body: unknown, from?: string) => send(`/auth/invite/${encodeURIComponent(token)}/accept`, null, body, from)
const state = async (token: string) => (await send(`/auth/invite/${encodeURIComponent(token)}`, null)).body.state as string
const lettersTo = (email: string) => outbox.filter((m) => m.to === email)
async function person(tag = 'bob') {
  const email = `${tag}${stamp()}@example.com`
  const u = await registerUser({ email, password: PASSWORD, name: 'Bob', workspace_name: `B ${stamp()}` })
  return { email, ...u }
}
const accountAt = async (email: string) => (await asTableOwner()`select 1 from app_user where email = ${email}`).length

test('a known email, an unconfirmed one and a new one are answered alike, whatever is sent with them', async () => {
  const mallory = await makeOwner()
  const mailed = async () => {
    const to = `invited${stamp()}@example.com`
    await send('/api/invites', mallory.token, { email: to, rights: [] })
    return inviteLinkTo(to)!
  }
  const roads: [string, () => Promise<string>][] = [
    ['an open link', async () => (await link(mallory)).token],
    ['a link mailed to somebody else', mailed],
  ]
  const sends: [string, Record<string, string>][] = [
    ['the email alone', {}],
    ['a wrong password', { name: 'Anybody', password: 'not-the-password-at-all' }],
    ['a short password', { name: 'Anybody', password: 'x' }],
    ['a code too', { name: 'Anybody', password: 'not-the-password-at-all', totp: '123456' }],
  ]
  for (const [road, make] of roads) {
    for (const [what, sent] of sends) {
      const token = await make()
      const fresh = `new${stamp()}@example.com`
      const half = await person('half')
      await asTableOwner()`update app_user set email_verified_at = null where email = ${half.email}`
      const said = []
      for (const email of [fresh, (await person()).email, half.email]) {
        const r = await accept(token, { email, ...sent })
        said.push({ status: r.status, text: r.text.replaceAll(email, 'EMAIL'), headers: r.headers })
        assert.equal(lettersTo(email).length, 1, `${road}, ${what}: a letter to ${email}`)
        assert.match(lettersTo(email)[0]!.text, /\/invite\/inv_/)
      }
      assert.deepEqual(said[1], said[0], `${road}, ${what}`)
      assert.deepEqual(said[2], said[0], `${road}, ${what}`)
      assert.equal(said[0]!.status, sent.password ? 403 : 202)
      assert.equal(await accountAt(fresh), 0, 'nothing made')
      assert.equal(await state(token), 'open', road)
    }
  }
})

test('the owner of the workspace sees nothing of who was typed: not the list, not a place held, not by id', async () => {
  const mallory = await makeOwner()
  const open = await link(mallory)
  const bob = await person()
  const list = async () => (await send('/api/invites', mallory.token)).body.invites
  const held = async () => (await asTableOwner()`select workspace_held(${mallory.workspaceId}) as n`)[0]!.n
  const [listed, places] = [await list(), await held()]
  await accept(open.token, { email: bob.email })
  await accept(open.token, { email: `new${stamp()}@example.com` })
  assert.deepEqual(await list(), listed)
  assert.equal(await held(), places)
  const rows = await asTableOwner()<{ id: string }[]>`select id from invite where sent_from = ${open.id}`
  assert.equal(rows.length, 2)
  for (const r of rows) {
    assert.equal((await send(`/api/invites/${r.id}/revoke`, mallory.token, {})).status, 404)
    assert.equal((await send(`/api/invites/${r.id}/resend`, mallory.token, {})).status, 404)
  }
})

test('the letter lets both in: a new person with an account proved, one with an account by its password', async () => {
  const boss = await makeOwner()
  const project = await makeProject(boss.ctx, boss.workspaceId, 'Bridge')
  const one = await link(boss, { project_ids: [project], rights: ['task.create'] })
  const fresh = `new${stamp()}@example.com`
  await accept(one.token, { email: fresh })
  const joined = await accept(inviteLinkTo(fresh)!, { name: 'Nia', email: fresh, password: PASSWORD })
  assert.equal(joined.status, 200, joined.text)
  assert.equal(joined.body.created_account, true)
  assert.equal((await send('/auth/login', null, { email: fresh, password: PASSWORD })).status, 200)
  const [on] = await asTableOwner()<{ rights: string[] }[]>`
    select rights from project_member where project_id = ${project} and actor_id = ${joined.body.actor_id}`
  assert.deepEqual(on?.rights, ['task.create'])
  // The owner's invitation reads as taken, by them.
  const row = (await send('/api/invites', boss.token)).body.invites.find((i: { id: string }) => i.id === one.id)
  assert.ok(row.used_at)
  assert.equal(row.used_by, joined.body.actor_id)

  const two = await link(boss)
  const bob = await person()
  await accept(two.token, { email: bob.email })
  const own = inviteLinkTo(bob.email)!
  assert.equal((await accept(own, { name: 'B', email: bob.email, password: 'wrong-password-here' })).status, 401)
  const back = await accept(own, { name: 'B', email: bob.email, password: PASSWORD })
  assert.equal(back.status, 200, back.text)
  assert.deepEqual([back.body.actor_id, back.body.created_account], [bob.actor_id, false])
})

test('one link still lets in one person: the first letter taken closes the link and the others', async () => {
  const boss = await makeOwner()
  const open = await link(boss)
  const [a, b] = [`a${stamp()}@example.com`, `b${stamp()}@example.com`]
  await accept(open.token, { email: a })
  await accept(open.token, { email: b })
  const [forA, forB] = [inviteLinkTo(a)!, inviteLinkTo(b)!]
  const both = await Promise.all([
    accept(forA, { name: 'A', email: a, password: PASSWORD }),
    accept(forB, { name: 'B', email: b, password: PASSWORD }),
  ])
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 404])
  assert.notEqual(await state(open.token), 'open')
  const late = both[0].status === 200 ? forB : forA
  assert.equal((await accept(late, { name: 'L', email: late === forB ? b : a, password: PASSWORD })).status, 404)
  assert.equal((await accept(open.token, { email: `c${stamp()}@example.com` })).status, 404)
})

test('revoking the link, sending it again or taking it closes the letters it sent', async () => {
  const boss = await makeOwner()
  for (const how of ['revoke', 'resend', 'join'] as const) {
    const open = await link(boss)
    const email = `r${stamp()}@example.com`
    await accept(open.token, { email })
    const own = inviteLinkTo(email)!
    assert.equal(await state(own), 'open')
    if (how === 'join') {
      const bob = await person()
      assert.equal((await send(`/api/invite/${encodeURIComponent(open.token)}/join`, bob.access_token, {})).status, 200)
    } else assert.equal((await send(`/api/invites/${open.id}/${how}`, boss.token, {})).status, 200)
    assert.equal(await state(own), 'invalid', how)
    assert.equal((await accept(own, { name: 'R', email, password: PASSWORD })).status, 404, how)
    assert.equal(await accountAt(email), 0, how)
  }
})

test('a full workspace gives the link back, and its letters open again', async () => {
  const boss = await makeOwner()
  const open = await link(boss)
  const [a, b] = [`a${stamp()}@example.com`, `b${stamp()}@example.com`]
  await accept(open.token, { email: a })
  await accept(open.token, { email: b })
  await asTableOwner()`update workspace set plan = 'solo' where id = ${boss.workspaceId}`
  await person().then(
    (p) => asTableOwner()`
    insert into membership (id, workspace_id, actor_id, role, joined_at)
    values (gen_random_uuid(), ${boss.workspaceId}, ${p.actor_id}, 'member', now())`,
  )
  assert.equal((await accept(inviteLinkTo(a)!, { name: 'A', email: a, password: PASSWORD })).status, 413)
  // And the link says so before any letter, to a known email and a new one.
  assert.equal((await accept(open.token, { email: `c${stamp()}@example.com` })).status, 413)
  assert.equal((await accept(open.token, { email: (await person()).email })).status, 413)
  await asTableOwner()`update workspace set plan = 'team' where id = ${boss.workspaceId}`
  assert.equal(await state(inviteLinkTo(b)!), 'open')
  assert.equal((await accept(inviteLinkTo(a)!, { name: 'A', email: a, password: PASSWORD })).status, 200)
})

test('the right password joins at once; a guess here is a guess at signing in, and counted with it', async () => {
  const boss = await makeOwner()
  const bob = await person()
  const open = await link(boss)
  const right = await accept(open.token, { email: bob.email, password: PASSWORD })
  assert.equal(right.status, 200, right.text)
  assert.deepEqual([right.body.actor_id, right.body.workspace_id, right.body.created_account], [bob.actor_id, boss.workspaceId, false])

  const from = `10.12.${randomInt(256)}.${randomInt(256)}`
  const fresh = `new${stamp()}@example.com`
  const known = await person()
  const last: string[] = []
  for (const email of [fresh, known.email]) {
    const statuses = []
    for (let i = 0; i < 11; i++) {
      const token = (await link(boss)).token
      statuses.push((await accept(token, { name: 'X', email, password: `guess-number-${i}-here` }, from)).status)
    }
    last.push(statuses.join())
  }
  assert.equal(last[1], last[0], 'the eleventh is refused for both')
  assert.match(last[0]!, /429$/)
  // The same ten are signing in's: its right password waits too.
  assert.equal((await send('/auth/login', null, { email: known.email, password: PASSWORD }, from)).status, 429)
  assert.equal((await accept((await link(boss)).token, { email: known.email, password: PASSWORD }, from)).status, 429)
})

test('a link sends so many letters a day and an address gets so many, and past either everybody is told', async () => {
  const boss = await makeOwner()
  const bob = await person()
  const said = []
  for (const to of [`often${stamp()}@example.com`, bob.email]) {
    for (let i = 0; i < 5; i++) assert.equal((await accept((await link(boss)).token, { email: to })).status, 202)
    const more = [await accept((await link(boss)).token, { email: to })]
    more.push(await accept((await link(boss)).token, { email: to, name: 'X', password: 'not-the-password-at-all' }))
    said.push(more.map((r) => ({ status: r.status, text: r.text, headers: r.headers })))
    assert.equal(lettersTo(to).length, 5, to)
  }
  assert.deepEqual(said[1], said[0], 'known and new alike')
  assert.deepEqual(
    said[0]!.map((r) => [r.status, JSON.parse(r.text).error]),
    [
      [429, { code: 'rate_limited', message: 'Too many links sent to this email today. Try again tomorrow.' }],
      [
        429,
        {
          code: 'rate_limited',
          message: 'That email and password didn’t work. We can’t send another link today, so check them and try again.',
        },
      ],
    ],
  )
  // Its own password still opens the door.
  assert.equal((await accept((await link(boss)).token, { email: bob.email, password: PASSWORD })).status, 200)

  const open = await link(boss)
  for (let i = 0; i < 10; i++) assert.equal((await accept(open.token, { email: `n${i}${stamp()}@example.com` })).status, 202)
  for (const email of [`n${stamp()}@example.com`, (await person()).email]) {
    const r = await accept(open.token, { email })
    assert.equal(r.status, 429)
    assert.equal(r.body.error.message, 'This link has sent too many emails today. Try again tomorrow, or ask for a new link.')
  }
})

test('a workspace and a person who have mailed all they may today still let people in by their links', async () => {
  const boss = await makeOwner()
  for (let i = 0; i < 50; i++) await spendOn(`invite-mail:${boss.workspaceId}`, 50, 86_400)
  for (let i = 0; i < 100; i++) await spendOn(`invite-mail:actor:${boss.ctx.actorId}`, 100, 86_400)
  const open = await link(boss)
  for (const email of [`late${stamp()}@example.com`, (await person()).email]) {
    assert.equal((await accept(open.token, { email })).status, 202)
    assert.equal(lettersTo(email).length, 1, email)
  }
})

test('one person’s links send a hundred letters a day between them, however many links', async () => {
  const boss = await makeOwner()
  const bob = await person()
  const statuses: number[] = []
  let at = { id: '', token: '' }
  for (let i = 0; i < 99; i++) {
    if (i % 10 === 0) at = await link(boss)
    statuses.push((await accept(at.token, { email: `s${i}${stamp()}@example.com` })).status)
  }
  assert.deepEqual([...new Set(statuses)], [202])
  assert.equal((await accept(at.token, { email: `last${stamp()}@example.com` })).status, 202)
  const said = []
  for (const email of [`more${stamp()}@example.com`, bob.email]) {
    const r = await accept((await link(boss)).token, { email })
    said.push({ status: r.status, text: r.text, headers: r.headers })
    assert.equal(lettersTo(email).length, 0)
  }
  assert.deepEqual(said[1], said[0])
  assert.equal(said[0]!.status, 429)
  // Apart from what they mail themselves, and from anybody else's links; and a password still joins.
  const mailed = `own${stamp()}@example.com`
  assert.equal((await send('/api/invites', boss.token, { email: mailed, rights: [] })).body.mailed, true)
  assert.equal((await accept((await link(await makeOwner())).token, { email: `else${stamp()}@example.com` })).status, 202)
  assert.equal((await accept((await link(boss)).token, { email: bob.email, password: PASSWORD })).status, 200)
})

test('a try one ceiling refuses spends none of the others', async () => {
  const boss = await makeOwner()
  const spent = `spent${stamp()}@example.com`
  for (let i = 0; i < 5; i++) await spendOn(`invite-to:${spent}`, 5, 86_400)
  // The address's: the link and the network are as they were.
  const open = await link(boss)
  const from = `10.13.${randomInt(256)}.${randomInt(256)}`
  for (let i = 0; i < 21; i++) {
    const r = await accept(open.token, { email: spent }, from)
    assert.deepEqual([r.status, r.body.error.message], [429, 'Too many links sent to this email today. Try again tomorrow.'])
  }
  for (let i = 0; i < 10; i++) assert.equal((await accept(open.token, { email: `f${i}${stamp()}@example.com` }, from)).status, 202)
  // The link's, now used up: the address is as it was.
  const kept = `kept${stamp()}@example.com`
  for (let i = 0; i < 6; i++) assert.equal((await accept(open.token, { email: kept })).status, 429)
  for (let i = 0; i < 5; i++) assert.equal((await accept((await link(boss)).token, { email: kept })).status, 202)
  // And the person's: fifteen letters have gone, and none of the refusals.
  const [row] = await asTableOwner()<{ hits: number }[]>`
    select sum(hits)::int as hits from rate_window where key = ${`invite-link:actor:${boss.ctx.actorId}`}`
  assert.equal(row?.hits, 15)
})

test('No workspaces lists a workspace once, however often its link was asked for a letter', async () => {
  const boss = await makeOwner()
  const other = await makeOwner()
  const email = `alone${stamp()}@example.com`
  const own = await link(other)
  await accept(own.token, { email })
  const alone = await accept(inviteLinkTo(email)!, { name: 'Al', email, password: PASSWORD })
  assert.equal(alone.status, 200, alone.text)
  const left = await send('/api/me/leave', alone.body.access_token, {})
  assert.equal(left.status, 200, left.text)
  const token = left.body.session.access_token as string
  const open = await link(boss)
  for (let i = 0; i < 3; i++) assert.equal((await accept(open.token, { email })).status, 202)
  type Line = { id: string; workspace_name: string }
  const listed = async () => (await send('/api/me/invitations', token)).body.invitations as Line[]
  assert.equal((await listed()).length, 1)
  // The one sent to them by name stands for the workspace, and the ones behind it are good all the same.
  const [first] = await listed()
  const named = (await send('/api/invites', boss.token, { email, rights: [] })).body
  assert.deepEqual(
    (await listed()).map((r) => r.id),
    [named.id],
  )
  assert.equal((await send(`/api/me/invitations/${first!.id}/accept`, token, {})).status, 200)
})

test('an invitation sent to an address is as it was, and a server with no mail lets the link’s holder in', async () => {
  const boss = await makeOwner()
  const email = `asked${stamp()}@example.com`
  await send('/api/invites', boss.token, { email, rights: [] })
  const joined = await accept(inviteLinkTo(email)!, { name: 'Ada', email: email.toUpperCase(), password: PASSWORD })
  assert.equal(joined.status, 200, joined.text)
  assert.equal((await send('/auth/login', null, { email, password: PASSWORD })).status, 200)
  const bob = await person()
  await send('/api/invites', boss.token, { email: bob.email, rights: [] })
  const wrong = await accept(inviteLinkTo(bob.email)!, { name: 'B', email: bob.email, password: 'wrong-password-here' })
  assert.deepEqual([wrong.status, wrong.body.error.code], [401, 'unauthorized'])

  const open = await link(boss)
  const typed = `typed${stamp()}@example.com`
  const held = await withNoMail(() => accept(open.token, { name: 'Ty', email: typed, password: PASSWORD }))
  assert.equal(held.status, 200, held.text)
})

test('what is kept of the letter is no way in, and asking twice for one letter is one invitation', async () => {
  const boss = await makeOwner()
  const open = await link(boss)
  const email = `kept${stamp()}@example.com`
  const r = app.request(`/auth/invite/${encodeURIComponent(open.token)}/accept`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email }),
  })
  assert.equal((await r).status, 202)
  const [row] = await asTableOwner()<{ about: Record<string, unknown> }[]>`select about from letter_owed where about->>'email' = ${email}`
  await withLetters(r)
  const token = inviteLinkTo(email)!
  assert.ok(!JSON.stringify(row ?? {}).includes(token) && !JSON.stringify(row ?? {}).includes(open.token))
  const made = await asTableOwner()`select 1 from invite where sent_from = ${open.id}`
  assert.equal(made.length, 1)
})

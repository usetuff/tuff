import { after, afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../src/http/routes.js'
import { asAuth } from '../src/db.js'
import { registerUser } from '../src/auth/flows.js'
import { env } from '../src/env.js'
import { lettersDue, lettersSettled, MOST_TRIES, tokenOf } from '../src/letters.js'
import { asTableOwner, closeDb, makeOwner, resetSent, stamp } from './helpers.js'

/*
 * Letters owed, the letters spec, migration 562. The mail
 * service is a `fetch` of the test's own: nothing leaves the machine.
 */
const real = { fetch: globalThis.fetch, key: env.resendApiKey, from: env.mailFrom, log: console.error }
const taken: { to: string; text: string }[] = []
/** The mail service answers what `how` says for each letter. */
function service(how: (to: string) => Promise<number> | number) {
  env.resendApiKey = 're_test'
  // Your own server sends nothing until it is told who from.
  env.mailFrom ||= 'Tuff <tuff@example.com>'
  globalThis.fetch = (async (_url: unknown, init: { body: string }) => {
    const m = JSON.parse(init.body) as { to: string[]; text: string }
    const status = await how(m.to[0]!)
    if (status < 300) taken.push({ to: m.to[0]!, text: m.text })
    return new Response('{}', { status })
  }) as unknown as typeof fetch
}
afterEach(async () => {
  await lettersSettled()
  globalThis.fetch = real.fetch
  env.resendApiKey = real.key
  env.mailFrom = real.from
  console.error = real.log
})
after(closeDb)

const PASSWORD = 'correct-horse-battery-staple'
const post = (path: string, body: unknown, token?: string) =>
  app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  })
const register = (email: string) => post('/auth/register', { name: 'Ann', email })
const lettersTo = (email: string) => taken.filter((m) => m.to === email)
const rowsFor = (email: string) =>
  asTableOwner()<{ id: string; tries: number; about: unknown }[]>`select id, tries, about from letter_owed where about->>'email' = ${email}`
/** What an answer says, without the browser's own random name. */
const said = async (r: Response, email: string) => ({
  status: r.status,
  body: (await r.text()).replaceAll(email, 'EMAIL'),
  headers: [...r.headers].map(([k, v]) => [k, v.replace(/bnd_[\w-]+/, 'NAME')]).sort(),
})
async function known(confirmed: boolean) {
  const email = `known${stamp()}@example.com`
  const u = await registerUser({ email, password: PASSWORD, name: 'Kay', workspace_name: `K ${stamp()}` })
  if (!confirmed) await asTableOwner()`update app_user set email_verified_at = null where email = ${email}`
  return { email, ...u }
}

test('signing up says the same and sends as many letters to a new email, a known one and one nobody confirmed', async () => {
  service(() => 200)
  const emails = [`new${stamp()}@example.com`, (await known(true)).email, (await known(false)).email]
  const answers: unknown[][] = []
  const counts: number[][] = []
  for (const email of emails) {
    const a: unknown[] = []
    const n: number[] = []
    for (let i = 0; i < 6; i++) {
      a.push(await said(await register(email), email))
      await lettersSettled()
      n.push(lettersTo(email).length)
    }
    answers.push(a)
    counts.push(n)
  }
  assert.deepEqual(answers[1], answers[0])
  assert.deepEqual(answers[2], answers[0])
  for (const n of counts) assert.deepEqual(n, [1, 2, 3, 4, 4, 4])
  assert.match(lettersTo(emails[1]!)[0]!.text, /\/signin/)
  assert.match(lettersTo(emails[0]!)[3]!.text, /\/reset\/chs_/)
})

test('the answer does not wait for the mail service, and a stop waits for the letters in hand', async () => {
  let go = () => {}
  const held = new Promise<void>((r) => {
    go = r
  })
  service(() => held.then(() => 200))
  const { email: old, access_token } = await known(true)
  const fresh = `new${stamp()}@example.com`
  // These would never return if they waited: nothing lets the letters go until they have.
  for (const email of [fresh, old]) assert.equal((await register(email)).status, 202)
  const moved = `moved${stamp()}@example.com`
  assert.equal((await post('/api/me/email', { email: moved, password: PASSWORD }, access_token)).status, 202)
  assert.equal(taken.filter((m) => [fresh, old, moved].includes(m.to)).length, 0)
  assert.equal((await rowsFor(fresh)).length, 1)
  go()
  await lettersSettled()
  for (const email of [fresh, old, moved]) assert.equal(lettersTo(email).length, 1, email)
  assert.equal((await rowsFor(fresh)).length, 0)
})

test('a letter the mail service refuses is said in the log, kept, and sent by the worker', async () => {
  let up = false
  service(() => (up ? 200 : 503))
  const lines: string[] = []
  console.error = (...a: unknown[]) => void lines.push(a.join(' '))
  const email = `down${stamp()}@example.com`
  assert.equal((await register(email)).status, 202)
  await lettersSettled()
  const [row] = await rowsFor(email)
  assert.equal(row?.tries, 1)
  assert.ok(lines.some((l) => l.includes(row!.id) && l.includes('tried again')))
  assert.ok(!lines.some((l) => l.includes(email)), 'the log names nobody')

  // Not before its time: this server may still be at it.
  await lettersDue()
  assert.equal(lettersTo(email).length, 0)
  up = true
  await asTableOwner()`update letter_owed set next_at = now() where id = ${row!.id}`
  await Promise.all([lettersDue(), lettersDue()])
  assert.equal(lettersTo(email).length, 1, 'once, whoever asks')
  assert.equal((await rowsFor(email)).length, 0)
  const token = decodeURIComponent(/\/reset\/(\S+)/.exec(lettersTo(email)[0]!.text)![1]!)
  assert.equal((await post('/auth/password/reset', { token, password: PASSWORD })).status, 200)
})

test('a worker with many letters to send holds one at a time, so a second one never sends its next', async () => {
  let go = () => {}
  const held = new Promise<void>((r) => {
    go = r
  })
  const emails = [0, 1, 2].map((i) => `queue${i}${stamp()}@example.com`)
  let asked = 0
  service(async (to) => {
    if (emails.includes(to) && ++asked === 1) await held
    return 200
  })
  for (const [i, email] of emails.entries()) {
    const about = {
      email,
      name: 'Ann',
      workspace_name: 'Ann’s',
      bind: `q${i}${stamp()}`,
      letter: true,
      site: 'http://localhost',
      language: 'en',
    }
    const id = crypto.randomUUID()
    await asAuth((tx) => tx`select auth_letter_owe(${id}, 'sign_up', ${tx.json(about)})`)
    // Before anything else owed in the database the tests share.
    await asTableOwner()`update letter_owed set next_at = now() - interval '1 year' + ${`${i} seconds`}::interval where id = ${id}`
  }
  const slow = lettersDue()
  while (asked === 0) await new Promise((r) => setTimeout(r, 10))
  const free = await asTableOwner()`select 1 from letter_owed where about->>'email' = any(${emails}) and next_at <= now()`
  go()
  await slow
  assert.equal(free.length, 2, 'the two not begun are nobody’s yet')
  for (const email of emails) assert.equal(lettersTo(email).length, 1, email)
})

test('one letter is taken at a time, whichever way the database goes about it', async () => {
  const stop = new Error('undone')
  await asTableOwner()
    .begin(async (tx) => {
      await tx`insert into letter_owed (id, kind, about, next_at)
               select gen_random_uuid(), 'invite', '{}'::jsonb, now() - interval '2 years' from generate_series(1, 5)`
      /* The plan that asked the inner query again for every row. */
      for (const way of ['hashjoin', 'mergejoin', 'hashagg', 'sort', 'material']) await tx.unsafe(`set local enable_${way} = off`)
      assert.equal((await tx`select * from auth_letter_due()`).length, 1)
      throw stop
    })
    .catch((e: unknown) => {
      if (e !== stop) throw e
    })
})

test('a letter whose link was made under another server’s secret is said in the log, not dropped', async () => {
  service(() => 503)
  const lines: string[] = []
  console.error = (...a: unknown[]) => void lines.push(a.map(String).join(' '))
  const { access_token } = await known(true)
  const moved = `moved${stamp()}@example.com`
  assert.equal((await post('/api/me/email', { email: moved, password: PASSWORD }, access_token)).status, 202)
  const boss = await makeOwner()
  const link = (await (await post('/api/invites', { rights: [] }, boss.token)).json()) as { token: string }
  const guest = `guest${stamp()}@example.com`
  assert.equal((await post(`/auth/invite/${link.token}/accept`, { email: guest })).status, 202)
  await lettersSettled()
  const rows = await asTableOwner()<{ id: string }[]>`
    select id from letter_owed where about->>'to' = ${moved} or about->>'email' = ${guest}`
  assert.equal(rows.length, 2)
  // Another secret's rows, as this process sees them: their links are not the ones it works out.
  service(() => 200)
  for (const { id } of rows) {
    const theirs = crypto.randomUUID()
    await asTableOwner()`update letter_owed set id = ${theirs}, next_at = now() - interval '1 year' where id = ${id}`
    await asTableOwner()`update invite set id = ${theirs} where id = ${id}`
    await lettersDue()
    assert.ok(
      lines.some((l) => l.includes(theirs) && l.includes('JWT_SECRET')),
      lines.join('\n'),
    )
    assert.equal((await asTableOwner()`select 1 from letter_owed where id = ${theirs}`).length, 1, 'kept, for when the secrets agree')
  }
  assert.equal(taken.filter((m) => m.to === moved || m.to === guest).length, 0)
})

test('a server that stopped before the letter leaves the sign-up whole for the worker', async () => {
  service(() => 200)
  const email = `stop${stamp()}@example.com`
  const id = crypto.randomUUID()
  const about = { email, name: 'Ann', workspace_name: 'Ann’s', bind: `h${stamp()}`, letter: true, site: 'http://localhost', language: 'en' }
  await asAuth((tx) => tx`select auth_letter_owe(${id}, 'sign_up', ${tx.json(about)})`)
  await asTableOwner()`update letter_owed set next_at = now() where id = ${id}`
  await lettersDue()
  assert.equal(lettersTo(email).length, 1)
  const [who] = await asAuth((tx) => tx`select 1 from auth_lookup_user(${email})`)
  assert.ok(who)
  const [bound] = await asTableOwner()`select 1 from auth_ticket where token_hash = ${about.bind} and kind = 'bind'`
  assert.ok(bound)
})

test('after the last try it is given up, and said', async () => {
  service(() => 500)
  const lines: string[] = []
  console.error = (...a: unknown[]) => void lines.push(a.join(' '))
  const email = `never${stamp()}@example.com`
  await register(email)
  await lettersSettled()
  for (let i = 1; i < MOST_TRIES; i++) {
    await asTableOwner()`update letter_owed set next_at = now() where about->>'email' = ${email}`
    await lettersDue()
  }
  assert.equal((await rowsFor(email)).length, 0)
  assert.ok(lines.some((l) => l.includes('never sent, given up')))
})

test('nothing written down is a way in: no link, code or token, for a sign-up or a change of address', async () => {
  let go = () => {}
  const held = new Promise<void>((r) => {
    go = r
  })
  service(() => held.then(() => 200))
  const fresh = `new${stamp()}@example.com`
  await register(fresh)
  const { access_token } = await known(true)
  const moved = `moved${stamp()}@example.com`
  await post('/api/me/email', { email: moved, password: PASSWORD }, access_token)
  const rows = await asTableOwner()<{ id: string; kind: string; about: Record<string, unknown> }[]>`
    select id, kind, about from letter_owed where about->>'email' = ${fresh} or about->>'to' = ${moved}`
  assert.deepEqual(rows.map((r) => r.kind).sort(), ['new_address', 'sign_up'])
  go()
  await lettersSettled()
  const tokens = taken.filter((m) => m.to === fresh || m.to === moved).map((m) => /\/(?:reset|verify)\/(\S+)/.exec(m.text)![1]!)
  assert.equal(tokens.length, 2)
  for (const r of rows) for (const t of tokens) assert.ok(!JSON.stringify(r).includes(t.slice(4)))
  assert.deepEqual(Object.keys(rows.find((r) => r.kind === 'sign_up')!.about).sort(), [
    'bind',
    'email',
    'language',
    'letter',
    'mark',
    'name',
    'site',
    'workspace_name',
  ])
  // The change of address's is worked out from the row, under a key the database does not hold.
  assert.ok(tokens.includes(tokenOf('eml', rows.find((r) => r.kind === 'new_address')!.id)))
})

test('a forgotten password answers before its letter too, for an email with an account and without', async () => {
  let go = () => {}
  const held = new Promise<void>((r) => {
    go = r
  })
  service(() => held.then(() => 200))
  const { email } = await known(true)
  const none = `none${stamp()}@example.com`
  const [a, b] = [await post('/auth/password/forgot', { email }), await post('/auth/password/forgot', { email: none })]
  assert.deepEqual(await said(a, email), await said(b, none))
  go()
  await resetSent(email)
})

test('the application role reaches none of it', async () => {
  const [r] = await asTableOwner()<{ t: boolean; f: boolean }[]>`
    select has_table_privilege('tracker_app', 'letter_owed', 'select') as t,
           has_function_privilege('tracker_app', 'auth_letter_owe(uuid, text, jsonb)', 'execute') as f`
  assert.deepEqual({ ...r }, { t: false, f: false })
})

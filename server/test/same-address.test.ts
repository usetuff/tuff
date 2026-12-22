import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { ADDRESS, newWorkspace, registerUser } from '../src/auth/flows.js'
import { whoIs } from '../src/http/access.js'
import { edition } from '../src/edition.js'
import { app } from '../src/http/routes.js'
import { outbox } from '../src/mail.js'
import { asAuth, asTableOwner, closeDb, held, heldAddress, makeOwner, stamp, uuidv7 } from './helpers.js'

/*
 * Two people whose workspaces would get one address, at the same instant.
 *
 * The clash is made, not hoped for: another transaction holds the address
 * uncommitted (`heldAddress`), so everybody is told it is free, waits on
 * it, and is refused when it commits.
 */
after(async () => {
  await closeDb()
})
const { tries: TRIES } = ADDRESS

async function post(path: string, body: unknown, token?: string) {
  const r = await app.request(path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': `10.8.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  })
  return { status: r.status, headers: r.headers, body: (await r.json().catch(() => ({}))) as Record<string, any> }
}
const letters = (email: string) => outbox.filter((m) => m.to === email).length
/** What stands for these addresses: each account with its workspaces. */
const made = (emails: string[]) =>
  asTableOwner()<{ email: string; slug: string }[]>`
    select u.email::text, w.slug::text from app_user u
      join membership m on m.actor_id = u.actor_id and m.role = 'owner'
      join workspace w on w.id = m.workspace_id
     where u.email::text = any(${emails})`
/** Rows of a person or a workspace by a name only this test uses. */
const named = async (name: string) =>
  (
    await asTableOwner()<{ n: number }[]>`
      select ((select count(*) from actor where name = ${name}) + (select count(*) from workspace where name like ${`${name}%`}))::int as n`
  )[0]!.n

test('many sign-ups at once under one name are that many accounts and that many letters', async () => {
  const name = `Ann${stamp()}`
  const emails = Array.from({ length: 12 }, (_, i) => `${name}-${i}@example.com`.toLowerCase())
  await using address = await heldAddress(`${name}-s-workspace`)
  const asked = emails.map((email) => post('/auth/register', { name, email }))
  await address.waitedOnBy(2)
  await address.commit()
  for (const r of await Promise.all(asked)) assert.equal(r.status, 202, JSON.stringify(r.body))
  const rows = await made(emails)
  assert.deepEqual(rows.map((r) => r.email).sort(), [...emails].sort())
  assert.equal(new Set(rows.map((r) => r.slug)).size, emails.length)
  for (const e of emails) assert.equal(letters(e), 1, e)
  // Nothing of the tries that failed: a person and a workspace each, and the one that held the address.
  assert.equal(await named(name), emails.length * 2 + 1)
})

test('however many come at once, by any road, none runs out of tries', async () => {
  /* Forty on each road and three tries. With the next free address alone each
     round has one winner, and most would lose three times. */
  const boss = await makeOwner()
  const name = `Ned${stamp()}`
  const emails = Array.from({ length: 80 }, (_, i) => `${name}-${i}@example.com`.toLowerCase())
  ADDRESS.tries = 3
  try {
    const asked: Promise<unknown>[] = emails.map((email, i) =>
      i % 2
        ? post('/auth/register', { name, email }).then((r) => assert.equal(r.status, 202, JSON.stringify(r.body)))
        : whoIs('google', `g-${email}`, email, true, name),
    )
    await Promise.all(asked)
    const second = await Promise.all(Array.from({ length: 40 }, () => newWorkspace(boss.ctx.actorId, `Second ${name}`)))
    assert.equal(new Set(second.map((w) => w.slug)).size, 40)
  } finally {
    ADDRESS.tries = TRIES
  }
  const rows = await made(emails)
  assert.equal(rows.length, emails.length)
  assert.equal(new Set(rows.map((r) => r.slug)).size, emails.length)
  assert.equal(await named(name), emails.length * 2)
})

test('the plain address lost twice is the name with a short ending, on every road', async () => {
  const boss = await makeOwner()
  const roads: Record<string, (name: string) => Promise<unknown>> = {
    form: (name) => post('/auth/register', { name, email: `${name}@example.com` }),
    provider: (name) => whoIs('apple', `a-${name}`, `${name}@example.com`, true, name),
    second: (name) => newWorkspace(boss.ctx.actorId, `${name}’s workspace`),
  }
  for (const [road, go] of Object.entries(roads)) {
    const name = `ora${stamp()}`
    const slug = `${name}-s-workspace`
    await using one = await heldAddress(slug)
    await using two = await heldAddress(`${slug}-2`)
    const asked = go(name)
    /* `asked` beside each, so one that gave up fails here and is not waited for. */
    await Promise.race([one.waitedOnBy(1), asked])
    await one.commit()
    await Promise.race([two.waitedOnBy(1), asked])
    await two.commit()
    await asked
    const got = await asTableOwner()<{ slug: string }[]>`
      select slug::text from workspace where slug::text like ${`${slug}%`} and slug::text not in (${slug}, ${`${slug}-2`})`
    assert.equal(got.length, 1, road)
    assert.match(got[0]!.slug, new RegExp(`^${slug}-[0-9a-f]{6}$`), road)
  }
})

test('an address with a random ending is one an address may be, whatever the name', async () => {
  const boss = await makeOwner()
  const plain = ADDRESS.plain
  ADDRESS.plain = 0
  try {
    for (const [name, like] of [
      ['Sign', /^sign-[0-9a-f]{6}$/],
      ['Q', /^q-[0-9a-f]{6}$/],
      ['ऋषि', /^workspace-[0-9a-f]{6}$/],
      ['A name of a workspace that is very much longer', /^a-name-of-a-workspace-that-is-ver-[0-9a-f]{6}$/],
      ['Thirty two letters and a hyphen, x', /^thirty-two-letters-and-a-hyphen-x-[0-9a-f]{6}$/],
      ['Thirty two letters and a hyphens x', /^thirty-two-letters-and-a-hyphens-[0-9a-f]{6}$/],
    ] as const) {
      const w = await newWorkspace(boss.ctx.actorId, name)
      assert.match(w.slug, like)
      assert.ok(w.slug.length <= 40, w.slug)
    }
  } finally {
    ADDRESS.plain = plain
  }
})

test('the next free address is found when the numbers no longer fit after the name, and past the last of them', async () => {
  const base = `long${stamp()}`.padEnd(36, 'x')
  /* Ten thousand workspaces, never committed: deleting them again holds every
     table that points at one for as long as it takes. */
  const undone = new Error('undone')
  await asTableOwner()
    .begin(async (tx) => {
      /* A limit, so that a loop fails here rather than hangs. */
      await tx`set local statement_timeout = '30s'`
      const free = async () => (await tx<{ slug: string }[]>`select free_workspace_slug(${base}) as slug`)[0]!.slug
      const take = (from: number, to: number) => tx`
        insert into workspace (id, name, slug)
        select gen_random_uuid(), ${base}, left(${base}, 40 - length('-' || n)) || '-' || n from generate_series(${from}::int, ${to}::int) n`
      assert.equal(await free(), base)
      await tx`insert into workspace (id, name, slug) values (${uuidv7()}, ${base}, ${base})`
      for (const n of [2, 3, 4, 5, 6, 7, 8, 9]) {
        assert.equal(await free(), `${base}-${n}`)
        await take(n, n)
      }
      await take(10, 999)
      assert.equal(await free(), `${base.slice(0, 35)}-1000`)
      await take(1000, 9999)
      assert.match(await free(), new RegExp(`^${base.slice(0, 33)}-[0-9a-f]{6}$`))
      throw undone
    })
    .catch((e: unknown) => {
      if (e !== undone) throw e
    })
})

test('an address held is let go when a test fails before it commits', async () => {
  const name = `Lou${stamp()}`
  let asked: Promise<{ status: number }> | undefined
  await assert.rejects(async () => {
    await using address = await heldAddress(`${name}-s-workspace`)
    asked = post('/auth/register', { name, email: `${name}@example.com` })
    await address.waitedOnBy(1)
    assert.fail('on purpose')
  }, /on purpose/)
  assert.equal((await asked)!.status, 202)
  // Rolled back, so the address was theirs after all.
  assert.deepEqual(
    (await made([`${name}@example.com`.toLowerCase()])).map((r) => r.slug),
    [`${name}-s-workspace`.toLowerCase()],
  )
})

test('two sign-ups at once with one email are one account and one letter', async () => {
  const name = `Bea${stamp()}`
  const email = `${name}@example.com`.toLowerCase()
  await using address = await heldAddress(`${name}-s-workspace`)
  const asked = [post('/auth/register', { name, email }), post('/auth/register', { name, email })]
  await address.waitedOnBy(2)
  await address.commit()
  const [a, b] = await Promise.all(asked)
  assert.equal(a!.status, 202)
  assert.deepEqual(b!.body, a!.body)
  assert.equal(b!.status, a!.status)
  assert.ok(a!.headers.get('set-cookie')?.startsWith('tuff_bind=') && b!.headers.get('set-cookie')?.startsWith('tuff_bind='))
  assert.equal((await made([email])).length, 1)
  assert.equal(letters(email), 1)
  assert.equal(await named(name), 3)
})

test('an address asked for that is taken, taken that instant or one of the site’s words is answered with the next free one', async () => {
  const name = `Cal${stamp()}`
  const taken = `cal-${stamp()}`
  await using address = await heldAddress(taken)
  const racing = post('/auth/register', { name, email: `${name}-1@example.com`, workspace_slug: taken })
  await address.waitedOnBy(1)
  await address.commit()
  assert.equal((await racing).status, 202)
  assert.equal((await post('/auth/register', { name, email: `${name}-2@example.com`, workspace_slug: taken })).status, 202)
  // `workspace_slug_shape`, a check violation: what 23514 was in that list for.
  assert.equal((await post('/auth/register', { name, email: `${name}-3@example.com`, workspace_slug: 'settings' })).status, 202)
  const emails = [1, 2, 3].map((i) => `${name}-${i}@example.com`.toLowerCase())
  const own = `${name}-s-workspace`.toLowerCase()
  assert.deepEqual((await made(emails)).map((r) => r.slug).sort(), [own, `${own}-2`, `${own}-3`])
  for (const e of emails) assert.equal(letters(e), 1, e)
})

test('when the tries run out the answer is an error, never a letter that will not come', async () => {
  const name = `Dov${stamp()}`
  const email = `${name}@example.com`.toLowerCase()
  ADDRESS.tries = 1
  try {
    await using address = await heldAddress(`${name}-s-workspace`)
    const asked = post('/auth/register', { name, email })
    await address.waitedOnBy(1)
    await address.commit()
    const r = await asked
    assert.equal(r.status, 503)
    assert.deepEqual(r.body, { error: { code: 'busy', message: 'Couldn’t create your account. Try again.' } })
  } finally {
    ADDRESS.tries = TRIES
  }
  assert.equal(letters(email), 0)
  assert.equal(await named(name), 1)
  // And pressing again is all it takes.
  assert.equal((await post('/auth/register', { name, email })).status, 202)
  assert.equal(letters(email), 1)
})

test('people new through a provider at once under one name each get an account', async () => {
  const name = `Eve${stamp()}`
  await using address = await heldAddress(`${name}-s-workspace`)
  const ways = ['google', 'apple', 'github'] as const
  const asked = ways.map((p) => whoIs(p, `${p}-${name}`, `${name}-${p}@example.com`.toLowerCase(), true, name, p !== 'github'))
  await address.waitedOnBy(ways.length)
  await address.commit()
  const who = await Promise.all(asked)
  assert.ok(who.every((w) => w && w !== 'conflict' && w.workspaceId))
  assert.equal(new Set(who.map((w) => (w as { actorId: string }).actorId)).size, ways.length)
  assert.equal(await named(name), ways.length * 2 + 1)
})

test('a second workspace steps past an address taken that instant, unless it was the one asked for', async () => {
  const boss = await makeOwner()
  const name = `Fay ${stamp()}`
  const slug = name.toLowerCase().replace(' ', '-')
  await using address = await heldAddress(slug)
  const asked = newWorkspace(boss.ctx.actorId, name)
  await address.waitedOnBy(1)
  await address.commit()
  assert.equal((await asked).slug, `${slug}-2`)

  const chosen = `fay-${stamp()}`
  await using again = await heldAddress(chosen)
  const typed = post('/api/workspaces', { name, slug: chosen }, boss.token)
  await again.waitedOnBy(1)
  await again.commit()
  const r = await typed
  assert.equal(r.status, 409, JSON.stringify(r.body))
  assert.equal(r.body.error.code, 'taken')
  assert.equal(r.body.error.suggestion, `${chosen}-2`)

  ADDRESS.tries = 1
  try {
    await using last = await heldAddress(`${slug}-3`)
    const out = post('/api/workspaces', { name }, boss.token)
    await last.waitedOnBy(1)
    await last.commit()
    const said = await out
    assert.equal(said.status, 503, JSON.stringify(said.body))
    assert.equal(said.body.error.message, 'Couldn’t create that workspace. Try again.')
  } finally {
    ADDRESS.tries = TRIES
  }
})

test('only the address is tried again: an account that exists is refused at once', async () => {
  const s = stamp()
  const input = { email: `gus${s}@example.com`, password: 'correct-horse-battery-staple', name: 'Gus', workspace_name: `Gus ${s}` }
  await registerUser(input)
  await assert.rejects(registerUser(input), (e: { constraint_name?: string }) => e.constraint_name === 'app_user_email_key')
})

/** An account being made by somebody else for this email — confirmed, as a
    provider makes one, or not, as the form does. */
async function heldAccount(email: string, confirmed: boolean) {
  const id = uuidv7()
  const by = await held(
    (tx) => tx`select register_owner(${id}, 'Else', ${email}, null, ${uuidv7()}, 'Else', ${`else-${stamp()}`}, ${confirmed}, true)`,
  )
  return { id, by }
}
const isConfirmed = async (id: string) =>
  (await asTableOwner()<{ ok: boolean }[]>`select email_verified_at is not null as ok from app_user where actor_id = ${id}`)[0]!.ok

test('a provider whose email got an account that instant is answered as the next press would be', async () => {
  for (const confirmed of [true, false]) {
    for (const p of ['google', 'apple', 'github'] as const) {
      const email = `hugo${stamp()}@example.com`
      const { id, by } = await heldAccount(email, confirmed)
      await using holding = by
      const asked = whoIs(p, `${p}-${email}`, email, true, 'Hugo', p !== 'github')
      await holding.waitedOnBy(1)
      await holding.commit()
      const who = await asked
      const what = `${p}, ${confirmed ? 'confirmed' : 'not confirmed'}`
      if (p === 'github') {
        // The authority for no address: never handed an account by one, and proves nothing.
        assert.equal(who, 'conflict', what)
        assert.equal(await isConfirmed(id), confirmed, what)
      } else {
        assert.equal((who as { actorId: string }).actorId, id, what)
        assert.equal(await isConfirmed(id), true, what)
      }
      assert.equal((await made([email])).length, 1, what)
    }
  }
})

test('on a server of one’s own, losing the email to an account made that instant still signs in', async () => {
  /* There a workspace just made is put on a plan (`planNewWorkspace`), which
     throws for one that was never made: only what this sign-in made is put on one. */
  const plan = edition.newWorkspacePlan
  Object.assign(edition, { newWorkspacePlan: 'unlimited' })
  try {
    const email = `iris${stamp()}@example.com`
    const { id, by } = await heldAccount(email, true)
    await using holding = by
    const asked = whoIs('google', `google-${email}`, email, true, 'Iris', true)
    await holding.waitedOnBy(1)
    await holding.commit()
    assert.equal(((await asked) as { actorId: string }).actorId, id)
  } finally {
    Object.assign(edition, { newWorkspacePlan: plan })
  }
})

test('one new email twice at once through a provider is one account', async () => {
  for (const p of ['google', 'apple', 'github'] as const) {
    const name = `Ivo${stamp()}`
    const email = `${name}@example.com`.toLowerCase()
    await using holding = await heldAddress(`${name}-s-workspace`)
    const asked = [1, 2].map((n) => whoIs(p, `${p}-${name}-${n}`, email, true, name, p !== 'github'))
    await holding.waitedOnBy(2)
    await holding.commit()
    const who = await Promise.all(asked)
    const rows = await made([email])
    assert.equal(rows.length, 1, p)
    const [acc] = await asTableOwner()<{ id: string }[]>`select actor_id as id from app_user where email = ${email}`
    const got = who.map((w) => (w === 'conflict' ? w : w!.actorId)).sort()
    assert.deepEqual(got, p === 'github' ? [acc!.id, 'conflict'].sort() : [acc!.id, acc!.id], p)
  }
})

test('the form that loses its email to a provider that instant says the same, and the address is told it has an account', async () => {
  for (const confirmed of [true, false]) {
    const email = `jan${stamp()}@example.com`
    const { by } = await heldAccount(email, confirmed)
    await using holding = by
    const asked = post('/auth/register', { name: 'Jan', email })
    await holding.waitedOnBy(1)
    await holding.commit()
    const r = await asked
    assert.equal(r.status, 202)
    assert.deepEqual(r.body, { pending: true, email, approve: false })
    assert.ok(r.headers.get('set-cookie')?.startsWith('tuff_bind='))
    const sent = outbox.filter((m) => m.to === email)
    // Made by the form, unconfirmed: the request that made it sends its letter.
    assert.equal(sent.length, confirmed ? 1 : 0)
    if (confirmed) assert.match(sent[0]!.subject, /already have/)
  }
})

test('the form and a provider at once with one new email are one account and one letter', async () => {
  for (const p of ['google', 'github'] as const) {
    const name = `Kai${stamp()}`
    const email = `${name}@example.com`.toLowerCase()
    await using holding = await heldAddress(`${name}-s-workspace`)
    const form = post('/auth/register', { name, email })
    const way = whoIs(p, `${p}-${name}`, email, true, name, p !== 'github')
    await holding.waitedOnBy(2)
    await holding.commit()
    assert.equal((await form).status, 202)
    const who = await way
    assert.equal((await made([email])).length, 1, p)
    assert.equal(letters(email), 1, p)
    const [acc] = await asTableOwner()<{ id: string }[]>`select actor_id as id from app_user where email = ${email}`
    // GitHub's when it made the account itself, and refused when the form did.
    if (p === 'google' || who !== 'conflict') assert.equal((who as { actorId: string }).actorId, acc!.id, p)
  }
})

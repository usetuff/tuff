import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { app } from '../src/http/routes.js'
import { registerUser, startSession } from '../src/auth/flows.js'
import { outbox } from '../src/mail.js'
import { about } from '../src/push.js'
import { deviceName, placeName } from '../src/newSignIn.js'
import { hashToken } from '../src/auth/crypto.js'
import { asAuth, asTableOwner, asWorker, closeDb, stamp } from './helpers.js'

/*
 * A sign-in on a new browser, told to the others, migration 476,
 * `docs/specs/new-sign-in.md`.
 *
 * A browser is its id (`x-device`) and its own secret (`x-device-key`).
 * A sign-in from one this person has not signed in from is a note in the
 * workspaces of their other sessions, which the worker pushes; a refresh,
 * or a sign-in again from a known browser, is nothing. Known is only ever
 * the secret's hash on the server: an id said alone, or somebody else's
 * id with a key of one's own, is new.
 */

after(closeDb)

const PASSWORD = 'correct-horse-battery-staple'
const owner = asTableOwner()
const CHROME_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const FIREFOX_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0'
const IPHONE_APP = 'Tuff/1.0 CFNetwork/1568 Darwin/24.0.0 iPhone'

type Browser = { device: string; key: string; ua: string }
type Pair = { access_token: string; refresh_token: string; actor_id: string; workspace_id: string }

const browser = (ua = CHROME_MAC): Browser => ({
  device: `dev-${randomBytes(6).toString('hex')}`,
  key: randomBytes(32).toString('base64url'),
  ua,
})

/* An address of this file's own: it signs in more than any other file, and
   on the shared `local` address it spent the sign-in doors' 300 a minute
   for every file running beside it in the suite. */
const headersOf = (b: Partial<Browser>) => ({
  'content-type': 'application/json',
  'x-forwarded-for': '203.0.113.49, 10.0.0.1',
  ...(b.device ? { 'x-device': b.device } : {}),
  ...(b.key ? { 'x-device-key': b.key } : {}),
  ...(b.ua ? { 'user-agent': b.ua } : {}),
})

async function account(tag: string): Promise<{ email: string; actorId: string; workspaceId: string }> {
  const email = `${tag}${stamp()}@example.com`
  const made = await registerUser({ email, password: PASSWORD, name: 'Sam', workspace_name: `${tag} ws` })
  return { email, actorId: made.actor_id, workspaceId: made.workspace_id }
}

async function signIn(email: string, b: Partial<Browser>): Promise<Pair> {
  const r = await app.request('/auth/login', { method: 'POST', headers: headersOf(b), body: JSON.stringify({ email, password: PASSWORD }) })
  assert.equal(r.status, 200, await r.clone().text())
  return (await r.json()) as Pair
}

const asked = (token: string, path: string, init: RequestInit = {}) =>
  app.request(path, { ...init, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, ...init.headers } })

/** The endpoints a sign-in's note is pushed to (`push_sign_in_targets`). */
async function targets(note: string): Promise<string[]> {
  const rows = await asWorker((tx) => tx<{ endpoint: string }[]>`select endpoint from push_sign_in_targets(${note})`)
  return rows.map((r) => r.endpoint).sort()
}

/** What `GET /api/inbox` gives this session of its sign-in notes. */
async function told(token: string): Promise<{ ids: string[]; unread: string[] }> {
  const r = (await (await asked(token, '/api/inbox')).json()) as {
    notifications: { id: string; reason: string; read_at: string | null }[]
  }
  const mine = r.notifications.filter((n) => n.reason === 'signed_in')
  return { ids: mine.map((n) => n.id), unread: mine.filter((n) => !n.read_at).map((n) => n.id) }
}

/** The account's own session from `registerUser`, which has no browser: ended, so only the browsers here are live. */
async function onlyBrowsers(actorId: string): Promise<void> {
  await owner`update refresh_session set revoked_at = now(), ended_at = now() where actor_id = ${actorId} and device is null`
}

async function notes(actorId: string): Promise<{ id: string; what: string | null; sign_in: string | null; read_at: Date | null }[]> {
  return owner`
    select id, what, sign_in, read_at from notification
    where actor_id = ${actorId} and reason::text = 'signed_in' order by created_at`
}

test('a sign-in on a new browser is a note for the others; a refresh and a known browser are nothing', async () => {
  const { email, actorId, workspaceId } = await account('newsign')
  const first = browser()
  const a = await signIn(email, first)
  /* The first browser: the session `registerUser` made is another live
     one, so a note is written — and it is about A, which A never sees. */
  const before = (await notes(actorId)).length

  /* A browser of the person's with notifications on, here before the sign-in. */
  const pushed = `https://push.example/${stamp()}`
  await owner`
    insert into push_subscription (id, workspace_id, actor_id, endpoint, kind, p256dh, auth)
    values (gen_random_uuid(), ${workspaceId}, ${actorId}, ${pushed}, 'web', 'k', 'a')`

  const second = browser(FIREFOX_WIN)
  const b = await signIn(email, second)
  const after1 = await notes(actorId)
  assert.equal(after1.length, before + 1, 'one note for the sign-in on the second browser')
  const note = after1.at(-1)!
  assert.equal(note.what, 'Firefox on Windows')

  // A's inbox lists it and counts it; B's — the browser that signed in — does neither.
  const inboxA = (await (await asked(a.access_token, '/api/inbox')).json()) as {
    notifications: { id: string; reason: string }[]
    unread: Record<string, string>
  }
  assert.ok(inboxA.notifications.some((n) => n.id === note.id && n.reason === 'signed_in'))
  assert.ok(Number(inboxA.unread.signed_in) >= 1, 'counted by the bell')
  const inboxB = (await (await asked(b.access_token, '/api/inbox')).json()) as { notifications: { id: string }[] }
  assert.ok(!inboxB.notifications.some((n) => n.id === note.id), 'the new browser does not hear about itself')

  // B cannot clear it for the others: neither by its id nor all at once.
  await asked(b.access_token, '/api/inbox/read', { method: 'POST', body: JSON.stringify({ id: note.id }) })
  await asked(b.access_token, '/api/inbox/read', { method: 'POST', body: JSON.stringify({ all: true }) })
  assert.equal((await notes(actorId)).find((n) => n.id === note.id)!.read_at, null)

  // The push says the device, and opens Account.
  const told = await about({
    id: note.id,
    workspace_id: workspaceId,
    actor_id: actorId,
    reason: 'signed_in',
    object_type: 'actor',
    object_id: actorId,
    what: note.what,
  })
  assert.equal(told?.title, 'New sign-in')
  assert.equal(told?.body, 'Firefox on Windows')
  assert.match(told?.url ?? '', /\/account$/)

  // Read on A, it is still the devices' to hear of: the worker takes it,
  // to the browser that was there before the sign-in.
  await asked(a.access_token, '/api/inbox/read', { method: 'POST', body: JSON.stringify({ id: note.id }) })
  assert.ok((await notes(actorId)).find((n) => n.id === note.id)!.read_at, 'A may read it')
  const due = await asWorker((tx) => tx<{ id: string }[]>`select id from due_notifications(500, ${workspaceId})`)
  assert.ok(
    due.some((d) => d.id === note.id),
    'a read sign-in note is still pushed',
  )
  assert.deepEqual(await targets(note.id), [pushed])

  // A refresh on B tells nobody.
  const count = (await notes(actorId)).length
  const r = await app.request('/auth/refresh', {
    method: 'POST',
    headers: headersOf(second),
    body: JSON.stringify({ refresh_token: b.refresh_token }),
  })
  assert.equal(r.status, 200)
  assert.equal((await notes(actorId)).length, count, 'a refresh is not a sign-in')

  // Signing in again on B, known now, tells nobody either.
  await signIn(email, second)
  assert.equal((await notes(actorId)).length, count, 'a known browser is not new')

  // The device list puts B's line first for A, marked.
  const listed = (await (await asked(a.access_token, '/api/sessions')).json()) as {
    sessions: { id: string; current?: boolean; new_sign_in?: boolean }[]
  }
  assert.ok(listed.sessions.some((s) => s.new_sign_in && !s.current))
})

test('known is the secret, not what the browser says about itself', async () => {
  const { email, actorId } = await account('forged')
  const mine = browser()
  await signIn(email, mine)
  let count = (await notes(actorId)).length

  // Somebody who read my browser's id, with no key: new.
  await signIn(email, { device: mine.device, ua: CHROME_MAC })
  assert.equal((await notes(actorId)).length, ++count)

  // With my id and a key of their own: new.
  await signIn(email, { device: mine.device, key: randomBytes(32).toString('base64url'), ua: CHROME_MAC })
  assert.equal((await notes(actorId)).length, ++count)

  // My key from another browser's id: new (and the key moves with the id it last came with).
  await signIn(email, { device: `dev-${stamp()}`, key: mine.key, ua: CHROME_MAC })
  assert.equal((await notes(actorId)).length, ++count)

  // A key too short to be a secret is no key.
  const weak = { device: `dev-weak-${stamp()}`, key: 'aaaa', ua: CHROME_MAC }
  await signIn(email, weak)
  await signIn(email, weak)
  count += 2
  assert.equal((await notes(actorId)).length, count, 'never known')
})

test('a browser signed out from the list is new again; one already signed in is known after a refresh', async () => {
  const { email, actorId } = await account('forget')
  const here = browser()
  const there = browser(FIREFOX_WIN)
  const a = await signIn(email, here)
  await signIn(email, there)
  const listed = (await (await asked(a.access_token, '/api/sessions')).json()) as {
    sessions: { id: string; current?: boolean; new_sign_in?: boolean }[]
  }
  const line = listed.sessions.find((s) => s.new_sign_in && !s.current)!
  assert.equal((await asked(a.access_token, `/api/sessions/${line.id}`, { method: 'DELETE' })).status, 200)
  const count = (await notes(actorId)).length
  await signIn(email, there)
  assert.equal((await notes(actorId)).length, count + 1, 'forgotten with its line')

  // A browser holding a session from before this shipped shows its key on
  // a refresh, and is known from then on.
  const older = browser()
  const s = await signIn(email, { device: older.device, ua: older.ua })
  const r = await app.request('/auth/refresh', {
    method: 'POST',
    headers: headersOf(older),
    body: JSON.stringify({ refresh_token: s.refresh_token }),
  })
  assert.equal(r.status, 200)
  const now = (await notes(actorId)).length
  await signIn(email, older)
  assert.equal((await notes(actorId)).length, now, 'known by the refresh')
})

test('mail and notes are capped; a new account is not mailed', async () => {
  const { email, actorId } = await account('capped')
  outbox.length = 0
  await signIn(email, browser())
  await signIn(email, browser())
  assert.equal(outbox.filter((m) => m.to === email).length, 0, 'an account made in the last hour is not mailed')

  await owner`update actor set created_at = now() - interval '2 days' where id = ${actorId}`
  for (let i = 0; i < 12; i++) await signIn(email, browser())
  await new Promise((r) => setTimeout(r, 50))
  const mails = outbox.filter((m) => m.to === email)
  assert.equal(mails.length, 3, 'three mails an hour')
  assert.match(mails[0]!.subject, /New sign-in/)
  assert.match(mails[0]!.text, /Chrome on Mac/)
  const [n] = await owner<{ told: number; all: number }[]>`
    select count(*) filter (where told)::int as told, count(*)::int as all from sign_in_notice where actor_id = ${actorId}`
  assert.equal(n!.all, 14, 'every new sign-in recorded')
  assert.equal(n!.told, 10, 'ten told an hour')

  // The day's email off: still mailed — a sign-in is security mail.
  await owner`update sign_in_notice set emailed_at = now() - interval '2 hours' where actor_id = ${actorId} and emailed_at is not null`
  await owner`update app_user set email_digest = false where actor_id = ${actorId}`
  outbox.length = 0
  await signIn(email, browser())
  await new Promise((r) => setTimeout(r, 50))
  assert.equal(outbox.filter((m) => m.to === email).length, 1)
})

test('the device is said in fixed words, whatever the browser writes', () => {
  assert.equal(deviceName(CHROME_MAC), 'Chrome on Mac')
  assert.equal(deviceName(CHROME_MAC, 'fr'), 'Chrome sur Mac')
  assert.equal(
    deviceName(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    ),
    'Safari on iPhone',
  )
  assert.equal(deviceName(null), 'Unknown device')
  assert.equal(deviceName('<script>alert(1)</script>‮ Your bank'), 'Unknown device')
  assert.equal(deviceName(`EvilBot/${'x'.repeat(5000)} Click https://evil.example`), 'Unknown device')
  assert.equal(placeName('FR'), 'France')
  assert.equal(placeName('BR', 'pt'), 'Brasil')
  assert.equal(placeName('<b>'), null)
})

test('a new password forgets every browser: whoever held it signing in again is new', async () => {
  const { email, actorId } = await account('reset')
  const victim = browser()
  await signIn(email, victim)
  const attacker = browser(FIREFOX_WIN)
  await signIn(email, attacker)
  const count = (await notes(actorId)).length
  await signIn(email, attacker)
  assert.equal((await notes(actorId)).length, count, 'known before the reset')

  // The reset link's own call. The same hash stands for a password the
  // holder learns again: a password set at all forgets.
  const [h] = await owner<{ h: string }[]>`select password_hash as h from app_user where actor_id = ${actorId}`
  await owner`select auth_set_password(${actorId}, ${h!.h})`
  const [k] = await owner<{ n: number }[]>`select count(*)::int as n from known_device where actor_id = ${actorId}`
  assert.equal(k!.n, 0, 'every browser forgotten')

  const v = await signIn(email, victim)
  const before = (await notes(actorId)).length
  await signIn(email, attacker)
  const after1 = await notes(actorId)
  assert.equal(after1.length, before + 1, 'the old holder is a new sign-in')
  assert.ok((await told(v.access_token)).unread.includes(after1.at(-1)!.id))

  // A second factor turned on forgets too.
  await signIn(email, attacker)
  await owner`update app_user set totp_enabled = true where actor_id = ${actorId}`
  const [k2] = await owner<{ n: number }[]>`select count(*)::int as n from known_device where actor_id = ${actorId}`
  assert.equal(k2!.n, 0)
  await owner`update app_user set totp_enabled = false where actor_id = ${actorId}`
})

test('a browser is what its session proved, not the id it says: the id said by another is no cover', async () => {
  const { email, actorId } = await account('spoof')
  const victim = browser()
  const v = await signIn(email, victim)
  await onlyBrowsers(actorId)
  const before = (await notes(actorId)).length

  // The password and the victim's browser id, with a key of its own.
  const attacker = { device: victim.device, key: randomBytes(32).toString('base64url'), ua: FIREFOX_WIN }
  const a = await signIn(email, attacker)
  const after1 = await notes(actorId)
  assert.equal(after1.length, before + 1, 'told, to the browser whose id it said')
  const note = after1.at(-1)!
  assert.ok((await told(v.access_token)).unread.includes(note.id), 'the victim sees it')
  assert.ok(!(await told(a.access_token)).ids.includes(note.id), 'the sign-in does not')

  // Two lines, not one: the victim's is this device, the other is new.
  type Line = { id: string; current?: boolean; new_sign_in?: boolean }
  const lines = async (t: string) => ((await (await asked(t, '/api/sessions')).json()) as { sessions: Line[] }).sessions
  const seen = await lines(v.access_token)
  const mine = seen.filter((l) => l.current)
  const theirs = seen.filter((l) => l.new_sign_in && !l.current)
  assert.equal(mine.length, 1)
  assert.equal(theirs.length, 1, 'the sign-in is a line of its own')
  assert.notEqual(theirs[0]!.id, mine[0]!.id)

  // Ended from the list, it ends that line and not the victim's.
  assert.equal((await asked(v.access_token, `/api/sessions/${theirs[0]!.id}`, { method: 'DELETE' })).status, 200)
  assert.equal((await asked(v.access_token, '/api/me')).status, 200, 'the victim is still signed in')
  assert.equal((await asked(a.access_token, '/api/me')).status, 401)

  // With no key at all, beside the victim's id: a line of its own too.
  const bare = await signIn(email, { device: victim.device, ua: FIREFOX_WIN })
  const again = await lines(v.access_token)
  assert.equal(again.filter((l) => l.current).length, 1)
  assert.equal(again.filter((l) => l.new_sign_in && !l.current).length, 1)

  // Sign out of the others keeps only the asking session's own key.
  const a2 = await signIn(email, attacker)
  assert.equal((await asked(v.access_token, '/api/sessions', { method: 'DELETE' })).status, 200)
  const keys = await owner<{ key_hash: string }[]>`select key_hash from known_device where actor_id = ${actorId}`
  assert.deepEqual(
    keys.map((k) => k.key_hash),
    [hashToken(victim.key)],
  )
  assert.equal((await asked(a2.access_token, '/api/me')).status, 401)
  assert.equal((await asked(bare.access_token, '/api/me')).status, 401)
})

test('the push is taken when the note is written: signing every other device out does not stop it', async () => {
  const { email, actorId, workspaceId } = await account('pushkept')
  await onlyBrowsers(actorId)
  const phone = browser(IPHONE_APP)
  await signIn(email, phone)
  const token = `apns-${stamp()}`
  await owner`
    insert into push_subscription (id, workspace_id, actor_id, endpoint, kind, device)
    values (gen_random_uuid(), ${workspaceId}, ${actorId}, ${token}, 'apns', ${phone.device})`

  // The sign-in, and at once every other session ended from it: the
  // phone's among them, and with it the phone's right to be pushed to.
  const a = await signIn(email, browser(FIREFOX_WIN))
  assert.equal((await asked(a.access_token, '/api/sessions', { method: 'DELETE' })).status, 200)
  const live = await asWorker((tx) => tx<{ id: string }[]>`select id from push_targets(${workspaceId}, ${actorId})`)
  assert.equal(live.length, 0, 'the phone is no longer a live target')

  const note = (await notes(actorId)).at(-1)!
  const due = await asWorker((tx) => tx<{ id: string }[]>`select id from due_notifications(500, ${workspaceId})`)
  assert.ok(
    due.some((d) => d.id === note.id),
    'still due',
  )
  assert.deepEqual(await targets(note.id), [token], 'to the phone it was taken for')

  // A phone signing in is not pushed its own sign-in.
  const { email: e2, actorId: a2, workspaceId: w2 } = await account('pushself')
  await signIn(e2, browser())
  const own = browser(IPHONE_APP)
  await owner`
    insert into push_subscription (id, workspace_id, actor_id, endpoint, kind, device)
    values (gen_random_uuid(), ${w2}, ${a2}, ${`apns-${stamp()}`}, 'apns', ${own.device})`
  await signIn(e2, own)
  assert.deepEqual(await targets((await notes(a2)).at(-1)!.id), [], 'its own row is not taken')
})

test('only a session from before a sign-in clears what was told of it; the cap counts only sign-ins that reached somebody', async () => {
  const { email, actorId, workspaceId } = await account('clear')
  await onlyBrowsers(actorId)
  /* Tokens are a paid plan's. */
  await owner`update workspace set plan = 'team' where id = ${workspaceId}`
  const victim = browser()
  const v = await signIn(email, victim)
  const a1 = await signIn(email, browser(FIREFOX_WIN))
  const first = (await notes(actorId)).at(-1)!
  const a2 = await signIn(email, browser(FIREFOX_WIN))

  // Each attacker browser reads everything, and a token one of them made.
  await asked(a1.access_token, '/api/inbox/read', { method: 'POST', body: JSON.stringify({ all: true }) })
  await asked(a2.access_token, '/api/inbox/read', { method: 'POST', body: JSON.stringify({ all: true }) })
  await asked(a2.access_token, '/api/inbox/read', { method: 'POST', body: JSON.stringify({ id: first.id }) })
  const made = await asked(a2.access_token, '/api/tokens', { method: 'POST', body: JSON.stringify({ name: 'Script' }) })
  assert.equal(made.status, 201, await made.clone().text())
  const tool = ((await made.json()) as { token?: string }).token
  assert.ok(tool, 'a token was made')
  await asked(tool!, '/api/inbox/read', { method: 'POST', body: JSON.stringify({ all: true }) })
  await asked(tool!, '/api/inbox/read', { method: 'POST', body: JSON.stringify({ id: first.id }) })
  assert.ok((await told(v.access_token)).unread.includes(first.id), 'the first is still unread for the victim')

  // The victim, a refresh later, may read it.
  const r = await app.request('/auth/refresh', {
    method: 'POST',
    headers: headersOf(victim),
    body: JSON.stringify({ refresh_token: v.refresh_token }),
  })
  assert.equal(r.status, 200)
  const renewed = (await r.json()) as Pair
  await asked(renewed.access_token, '/api/inbox/read', { method: 'POST', body: JSON.stringify({ all: true }) })
  assert.deepEqual((await told(renewed.access_token)).unread, [])

  // Sign-ins nobody was there to hear of are not counted.
  const { email: e2, actorId: lone } = await account('lone')
  await onlyBrowsers(lone)
  for (let i = 0; i < 11; i++) {
    const s = await signIn(e2, browser())
    await app.request('/auth/logout', {
      method: 'POST',
      headers: headersOf({}),
      body: JSON.stringify({ refresh_token: s.refresh_token }),
    })
  }
  const [n] = await owner<{ told: number; all: number }[]>`
    select count(*) filter (where told)::int as told, count(*)::int as all from sign_in_notice where actor_id = ${lone}`
  assert.deepEqual({ ...n }, { told: 0, all: 11 })
  await signIn(e2, browser())
  const before = (await notes(lone)).length
  await signIn(e2, browser(FIREFOX_WIN))
  assert.equal((await notes(lone)).length, before + 1, 'still told: the cap was not spent on nobody')
})

const readAll = (token: string) => asked(token, '/api/inbox/read', { method: 'POST', body: JSON.stringify({ all: true }) })
const logout = (s: Pair, b: Partial<Browser> = {}) =>
  app.request('/auth/logout', { method: 'POST', headers: headersOf(b), body: JSON.stringify({ refresh_token: s.refresh_token }) })

/** `may_read` on this session's listing of one note. */
async function mayRead(token: string, id: string): Promise<boolean | undefined> {
  const r = (await (await asked(token, '/api/inbox')).json()) as { notifications: { id: string; may_read?: boolean }[] }
  return r.notifications.find((n) => n.id === id)?.may_read
}

const count = async (actorId: string): Promise<number> =>
  (await owner<{ n: number }[]>`select count(*)::int as n from sign_in_notice where actor_id = ${actorId}`)[0]!.n

test('a slow sign-in is told all the same: the record is written with the session, not by how old it says it is', async () => {
  const { email, actorId, workspaceId } = await account('slow')
  await onlyBrowsers(actorId)
  await signIn(email, browser())
  const before = (await notes(actorId)).length
  const noticed = await count(actorId)
  /* The password checked 65 seconds before the session is written. */
  const slow = browser(FIREFOX_WIN)
  await startSession(
    actorId,
    workspaceId,
    { device: slow.device, deviceKey: slow.key, userAgent: FIREFOX_WIN, since: new Date(Date.now() - 65_000) },
    'password',
  )
  assert.equal(await count(actorId), noticed + 1, 'recorded')
  assert.equal((await notes(actorId)).length, before + 1, 'told')

  // And a session made from it as slowly carries what it proved.
  const [sign] = await owner<{ id: string }[]>`
    select id from refresh_session where actor_id = ${actorId} and sign_in = id order by signed_in_at desc limit 1`
  const made = await startSession(
    actorId,
    workspaceId,
    { device: slow.device, userAgent: FIREFOX_WIN, since: new Date(Date.now() - 65_000), parent: sign!.id, fromSession: true },
    null,
  )
  const [carried] = await owner<{ key_hash: string | null; sign_in: string | null }[]>`
    select key_hash, sign_in from refresh_session
    where actor_id = ${actorId} and token_hash = ${hashToken(made.refresh_token)}`
  assert.equal(carried!.key_hash, hashToken(slow.key))
  assert.equal(carried!.sign_in, sign!.id)
})

test('the person signed in again on a browser of theirs clears a note; a stranger after it cannot, and is told so', async () => {
  const { email, actorId } = await account('again')
  await onlyBrowsers(actorId)
  const laptop = browser()
  const l1 = await signIn(email, laptop)
  await signIn(email, browser(FIREFOX_WIN))
  const note = (await notes(actorId)).at(-1)!

  // A stranger's browser after it: not offered, and refused.
  const later = await signIn(email, browser(FIREFOX_WIN))
  assert.equal(await mayRead(later.access_token, note.id), false)
  await readAll(later.access_token)
  assert.equal((await notes(actorId)).find((n) => n.id === note.id)!.read_at, null)

  // The laptop signs out and in again: known, and its own to clear.
  assert.equal((await logout(l1, laptop)).status, 200)
  const was = (await notes(actorId)).length
  const l2 = await signIn(email, laptop)
  assert.equal((await notes(actorId)).length, was, 'known, told nobody')
  assert.equal(await mayRead(l2.access_token, note.id), true)
  await readAll(l2.access_token)
  assert.ok((await notes(actorId)).find((n) => n.id === note.id)!.read_at, 'cleared')
})

test('an app with no key: every sign-in told, its refresh silent, and it clears only what was told after it signed in', async () => {
  const { email, actorId } = await account('appkey')
  await onlyBrowsers(actorId)
  const web = await signIn(email, browser())
  const phone = { device: `dev-${stamp()}`, ua: IPHONE_APP }
  const n0 = (await notes(actorId)).length
  const p1 = await signIn(email, phone)
  assert.equal((await notes(actorId)).length, n0 + 1, 'an app sign-in is told')
  const r = await app.request('/auth/refresh', {
    method: 'POST',
    headers: headersOf(phone),
    body: JSON.stringify({ refresh_token: p1.refresh_token }),
  })
  assert.equal(r.status, 200)
  assert.equal((await notes(actorId)).length, n0 + 1, 'its refresh is not')

  const p1r = (await r.json()) as Pair

  // A browser signs in; then the app signs in again, after it, without a key.
  await signIn(email, browser(FIREFOX_WIN))
  const browserNote = (await notes(actorId)).at(-1)!
  const p2 = await signIn(email, phone)
  const again = (await notes(actorId)).at(-1)!

  // Signed in after it, keyless: it vouches for nothing, and clears nothing of it.
  assert.equal(await mayRead(p2.access_token, browserNote.id), false)
  await readAll(p2.access_token)
  assert.equal((await notes(actorId)).find((n) => n.id === browserNote.id)!.read_at, null)

  // The app's session from before it clears it — and the app's second sign-in, told after it.
  assert.equal(await mayRead(p1r.access_token, browserNote.id), true)
  await readAll(p1r.access_token)
  const after1 = await notes(actorId)
  assert.ok(after1.find((n) => n.id === browserNote.id)!.read_at, 'the earlier app session cleared the browser’s')
  assert.ok(after1.find((n) => n.id === again.id)!.read_at, 'and the later sign-in’s')
  void web
})

test('leaving the key out clears nothing that came before: the first note always stays', async () => {
  // K1: with a key, then without one.
  const k1 = await account('keyless1')
  await onlyBrowsers(k1.actorId)
  const v1 = await signIn(k1.email, browser())
  const a = await signIn(k1.email, browser(FIREFOX_WIN))
  const first = (await notes(k1.actorId)).at(-1)!
  const b = await signIn(k1.email, { device: `dev-${stamp()}`, ua: FIREFOX_WIN })
  const second = (await notes(k1.actorId)).at(-1)!
  assert.equal(await mayRead(b.access_token, first.id), false)
  await readAll(b.access_token)
  await readAll(a.access_token)
  let left = await notes(k1.actorId)
  assert.equal(left.find((n) => n.id === first.id)!.read_at, null, 'the first note stays')
  assert.ok(left.find((n) => n.id === second.id)!.read_at, 'the earlier sign-in may clear the later one')
  assert.ok((await told(v1.access_token)).unread.includes(first.id))

  // K2: two keyless sign-ins.
  const k2 = await account('keyless2')
  await onlyBrowsers(k2.actorId)
  const v2 = await signIn(k2.email, browser())
  const c = await signIn(k2.email, { device: `dev-${stamp()}`, ua: IPHONE_APP })
  const one = (await notes(k2.actorId)).at(-1)!
  const d = await signIn(k2.email, { device: `dev-${stamp()}`, ua: IPHONE_APP })
  await readAll(d.access_token)
  await readAll(c.access_token)
  left = await notes(k2.actorId)
  assert.equal(left.find((n) => n.id === one.id)!.read_at, null, 'the first keyless sign-in’s note stays')
  assert.ok((await told(v2.access_token)).unread.includes(one.id))
})

test('the copied push targets go once pushed, or after a day', async () => {
  const { email, actorId, workspaceId } = await account('copies')
  await onlyBrowsers(actorId)
  const phone = { device: `dev-${stamp()}`, ua: IPHONE_APP }
  await signIn(email, phone)
  await owner`
    insert into push_subscription (id, workspace_id, actor_id, endpoint, kind, device)
    values (gen_random_uuid(), ${workspaceId}, ${actorId}, ${`apns-${stamp()}`}, 'apns', ${phone.device})`
  await signIn(email, browser())
  const note = (await notes(actorId)).at(-1)!
  assert.equal((await targets(note.id)).length, 1)
  await asWorker((tx) => tx`select notification_sent(${note.id})`)
  const kept = async (id: string) => (await owner<{ n: number }[]>`select count(*)::int as n from sign_in_push where note_id = ${id}`)[0]!.n
  assert.equal(await kept(note.id), 0, 'gone with the push')

  await signIn(email, browser())
  const next = (await notes(actorId)).at(-1)!
  assert.equal(await kept(next.id), 1)
  await owner`update sign_in_push set kept_at = now() - interval '25 hours' where note_id = ${next.id}`
  await asWorker((tx) => tx`select sign_in_push_sweep()`)
  assert.equal(await kept(next.id), 0, 'swept after a day')
})

test('signing out with the victim’s browser id signs out only the one who said it', async () => {
  const { email, actorId } = await account('outid')
  await onlyBrowsers(actorId)
  const victim = browser()
  const v = await signIn(email, victim)
  const a = await signIn(email, { device: victim.device, key: randomBytes(32).toString('base64url'), ua: FIREFOX_WIN })
  assert.equal((await logout(a, { device: victim.device })).status, 200)
  assert.equal((await asked(a.access_token, '/api/me')).status, 401)
  assert.equal((await asked(v.access_token, '/api/me')).status, 200, 'the victim is still signed in')
})

test('a password changed in Account keeps the asking browser known', async () => {
  const { email, actorId } = await account('keeper')
  await onlyBrowsers(actorId)
  const mine = browser()
  const k = await signIn(email, mine)
  await signIn(email, browser(FIREFOX_WIN))
  const r = await asked(k.access_token, '/api/me/password', {
    method: 'POST',
    body: JSON.stringify({ current: PASSWORD, password: `${PASSWORD}-2` }),
  })
  assert.equal(r.status, 200, await r.clone().text())
  const keys = await owner<{ key_hash: string }[]>`select key_hash from known_device where actor_id = ${actorId}`
  assert.deepEqual(
    keys.map((x) => x.key_hash),
    [hashToken(mine.key)],
  )
})

test('only the database writes what a session proved', async () => {
  const { actorId } = await account('columns')
  await assert.rejects(
    asAuth(
      (tx) => tx`
        insert into refresh_session (id, actor_id, token_hash, expires_at, key_hash)
        values (gen_random_uuid(), ${actorId}, ${`h-${stamp()}`}, now() + interval '1 day', 'forged')`,
    ),
    (e: { code?: string }) => e.code === '42501',
  )
})

/* The iPhone app named only the system's networking, and its
   sign-ins were told as a Mac's. */
test('an iPhone app that does not name its device is not called a Mac', () => {
  assert.equal(deviceName('Tuff/202612041 CFNetwork/3860.300.31 Darwin/25.2.0'), 'Tuff app on iPhone/iPad')
  assert.equal(deviceName('Tuff/1.6 (iPhone)'), 'Tuff app on iPhone')
  assert.equal(deviceName('Tuff/1.6 (iPad)'), 'Tuff app on iPad')
  assert.equal(deviceName('Tuff/1.6 (Macintosh)'), 'Tuff app on Mac')
  assert.equal(
    deviceName(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Tuff/0.1.19 Chrome/142.0.0.0 Electron/39.2.0 Safari/537.36',
    ),
    'Tuff app on Mac',
  )
  assert.equal(deviceName('okhttp/4.12.0'), 'Tuff app on Android')
})

/* A phone signed in before its app said a key, updated. The app's
   session and its widget's each say the device's one key at their next
   refresh, and are one line again. */
test('a phone whose app and widget begin to say one key signs out whole', async () => {
  const { email } = await account('widgetkey')
  const device = `dev-${stamp()}`
  const keyless = { device, ua: IPHONE_APP }
  const keyed = { ...keyless, ua: 'Tuff/1.6 (iPhone)', key: randomBytes(32).toString('base64url') }
  const post = (path: string, b: Partial<Browser>, body: unknown, token?: string) =>
    app.request(path, {
      method: 'POST',
      headers: { ...headersOf(b), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    })
  const pair = async (r: Response) => {
    assert.equal(r.status, 200, await r.clone().text())
    return (await r.json()) as Pair
  }
  const alive = async (p: Pair) => (await asked(p.access_token, '/api/me')).status

  const first = await signIn(email, keyless)
  const enter = `/api/workspaces/${first.workspace_id}/enter`
  const oldWidget = await pair(await post(enter, keyless, {}, first.access_token))
  const phone = await pair(await post('/auth/refresh', keyed, { refresh_token: first.refresh_token }))
  const widget = await pair(await post('/auth/refresh', keyed, { refresh_token: oldWidget.refresh_token }))
  assert.equal(await alive(phone), 200)
  assert.equal(await alive(widget), 200)
  const said = await asked(phone.access_token, '/api/sessions')
  assert.equal(((await said.json()) as { sessions: unknown[] }).sessions.length, 2, 'the phone, one line, beside the sign-up')

  await post('/auth/logout', { device, ua: keyed.ua }, { refresh_token: phone.refresh_token })
  assert.equal(await alive(phone), 401)
  assert.equal(await alive(widget), 401, 'signing out ends the widget with it')
})

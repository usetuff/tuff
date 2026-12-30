import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../src/http/routes.js'
import { wayBack } from '../src/http/closedSite.js'
import { fromInside } from '../src/http/limits.js'
import { closeRealtime } from '../src/realtime.js'
import { closeDb, makeOwner, stamp } from './helpers.js'

/* A copy of the site behind one password. */
const PASSWORD = `closed-${stamp()}`
const saved = { SITE_PASSWORD: process.env.SITE_PASSWORD, NODE_ENV: process.env.NODE_ENV }
const put = (k: 'SITE_PASSWORD' | 'NODE_ENV', v: string | undefined) => {
  if (v === undefined) delete process.env[k]
  else process.env[k] = v
}
before(() => put('SITE_PASSWORD', PASSWORD))
after(async () => {
  put('SITE_PASSWORD', saved.SITE_PASSWORD)
  put('NODE_ENV', saved.NODE_ENV)
  await closeRealtime()
  await closeDb()
})

/* Each its own: a wrong try counts for its address for a quarter of an hour. */
const run = Math.floor(Math.random() * 65_000)
let asked = 0
const from = () => {
  const at = run * 250 + asked++
  return `10.${(at >> 16) & 255}.${(at >> 8) & 255}.${at & 255}, 198.51.100.7`
}
const give = (password: string, to = '/', address = from()) =>
  app.request('/closed', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-forwarded-for': address },
    body: new URLSearchParams({ password, to }),
  })
const cookieFrom = (r: Response) => (r.headers.get('set-cookie') ?? '').split(';')[0]!
const PAGE = { accept: 'text/html,application/xhtml+xml' }

test('nothing is answered without the password, except the host’s health check', async () => {
  const owner = await makeOwner()
  const signedIn = { authorization: `Bearer ${owner.token}` }
  for (const path of [
    '/api/me',
    '/api/projects',
    '/auth/providers',
    '/mcp',
    '/sw.js',
    '/robots.txt',
    '/ws/me',
    '/.well-known/oauth-authorization-server',
  ]) {
    const r = await app.request(path, { headers: signedIn })
    assert.equal(r.status, 403, path)
    assert.deepEqual(await r.json(), { error: { code: 'closed' } }, path)
  }
  const login = await app.request('/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
  assert.equal(login.status, 403)
  assert.notEqual((await app.request('/health')).status, 403)
})

test('a page is answered with the form, and says nothing of what is behind it', async () => {
  const r = await app.request('/studio/acme/tasks/4?view=board&x="><script>', { headers: PAGE })
  assert.equal(r.status, 403)
  assert.equal(r.headers.get('cache-control'), 'no-store')
  assert.match(r.headers.get('content-security-policy') ?? '', /default-src 'none'/)
  const html = await r.text()
  assert.match(html, /type="password"/)
  assert.ok(!html.includes('<script'), 'the address is written as text')
  assert.match(html, /name="to" value="\/studio\/acme\/tasks\/4\?view=board/)
})

test('the right password opens the site where the person was going; a wrong one does not', async () => {
  const wrong = await give('not it', '/signin')
  assert.equal(wrong.status, 403)
  assert.equal(wrong.headers.get('set-cookie'), null)
  assert.match(await wrong.text(), /Wrong password/)
  assert.equal((await give('')).status, 403)

  const right = await give(PASSWORD, '/studio?tab=1')
  assert.equal(right.status, 303)
  assert.equal(right.headers.get('location'), '/studio?tab=1')
  const said = right.headers.get('set-cookie') ?? ''
  assert.match(said, /HttpOnly/)
  assert.match(said, /SameSite=Lax/)
  assert.ok(!said.includes(PASSWORD))

  const owner = await makeOwner()
  const me = await app.request('/api/me', { headers: { cookie: `a=b; ${cookieFrom(right)}`, authorization: `Bearer ${owner.token}` } })
  assert.equal(me.status, 200, 'signed in as anywhere once past the door')
  assert.equal(me.headers.get('x-robots-tag'), 'noindex')
  /* The pass says who may look and never who somebody is. */
  assert.equal((await app.request('/api/me', { headers: { cookie: cookieFrom(right) } })).status, 401)
})

test('the cookie is kept to https in production', async () => {
  put('NODE_ENV', 'production')
  try {
    assert.match((await give(PASSWORD)).headers.get('set-cookie') ?? '', /; Secure/)
  } finally {
    put('NODE_ENV', saved.NODE_ENV)
  }
})

test('a new password shuts out whoever had the old one', async () => {
  const cookie = cookieFrom(await give(PASSWORD))
  assert.equal((await app.request('/api/me', { headers: { cookie } })).status, 401)
  put('SITE_PASSWORD', `${PASSWORD}-new`)
  try {
    assert.equal((await app.request('/api/me', { headers: { cookie } })).status, 403)
  } finally {
    put('SITE_PASSWORD', PASSWORD)
  }
})

test('guessing from one address stops after ten, and the right password never counts', async () => {
  const address = from()
  for (let i = 0; i < 12; i++) assert.equal((await give(PASSWORD, '/', address)).status, 303)
  for (let i = 0; i < 10; i++) assert.equal((await give(`no ${i}`, '/', address)).status, 403)
  assert.equal((await give('no', '/', address)).status, 429)
  assert.equal((await give(PASSWORD, '/', address)).status, 429, 'not even the right one, until the window passes')
})

test('the way back is a path of this site and nothing else', () => {
  for (const to of [
    '//elsewhere.example',
    '/\\elsewhere.example',
    'https://elsewhere.example/a',
    'javascript:alert(1)',
    '/..//elsewhere.example',
    '/\t/elsewhere.example',
    '',
    'signin',
    '/closed',
  ]) {
    assert.equal(wayBack(to), '/', JSON.stringify(to))
  }
  assert.equal(wayBack('/reset/chs_abc?x=1#y'), '/reset/chs_abc?x=1')
})

test('what the server asks of itself passes', async () => {
  const owner = await makeOwner()
  const r = await app.request('/api/me', { headers: { ...fromInside(), authorization: `Bearer ${owner.token}` } })
  assert.equal(r.status, 200)
})

test('without the variable nothing changes', async () => {
  put('SITE_PASSWORD', undefined)
  try {
    assert.equal((await app.request('/api/me')).status, 401)
    assert.equal((await app.request('/closed', { method: 'POST' })).status, 404)
    assert.equal(fromInside()['x-site-pass'], undefined)
    const owner = await makeOwner()
    const me = await app.request('/api/me', { headers: { authorization: `Bearer ${owner.token}` } })
    assert.equal(me.status, 200)
    assert.equal(me.headers.get('x-robots-tag'), null)
  } finally {
    put('SITE_PASSWORD', PASSWORD)
  }
})

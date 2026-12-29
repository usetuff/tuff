import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { beforeEach, test } from 'node:test'

/*
 * Several tabs of one browser, and a session ending in one of them —
 * `docs/specs/offline.md`, "What goes when somebody leaves".
 *
 * A tab is the app's own modules loaded once more: `?tab=n` on the first is
 * handed to everything it imports, or the tabs would share the flag that says
 * they were left. Storage is one for all of them, and tells the others.
 */
registerHooks({
  resolve(what, from, next) {
    const found = next(what, from)
    const tab = /[?&](tab=\d+)/.exec(from.parentURL ?? '')?.[1]
    if (!tab || !found.url.includes('/web/src/') || found.url.includes(tab)) return found
    return { ...found, url: `${found.url}${found.url.includes('?') ? '&' : '?'}${tab}` }
  },
})

type Heard = Event & { key: string; newValue: string | null }
type Tab = {
  win: EventTarget
  asleep: boolean
  waiting: Heard[]
  outs: number
  api: typeof import('../src/data/api.js')
  device: typeof import('../src/data/device.js')
  memory: typeof import('../src/data/memory.js')
}
const kept = new Map<string, string>()
const disk = new Map<string, unknown>()
const tabs: Tab[] = []
let at: Tab | null = null
let answer: (url: string) => Promise<Response> = async () => new Response('{}')

/** Done in this tab: what it writes is heard by the others and not by it. */
function as<T>(tab: Tab, does: () => T): T {
  const was = at
  at = tab
  try {
    return does()
  } finally {
    at = was
  }
}
function say(key: string, newValue: string | null): void {
  for (const tab of tabs) {
    if (tab === at) continue
    const e = Object.assign(new Event('storage'), { key, newValue }) as Heard
    if (tab.asleep) tab.waiting.push(e)
    else queueMicrotask(() => as(tab, () => tab.win.dispatchEvent(e)))
  }
}
function wake(tab: Tab): void {
  tab.asleep = false
  for (const e of tab.waiting.splice(0)) as(tab, () => tab.win.dispatchEvent(e))
}
const storage = new Proxy(
  {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem(k: string, v: string) {
      kept.set(k, v)
      say(k, v)
    },
    removeItem(k: string) {
      if (kept.delete(k)) say(k, null)
    },
  },
  {
    ownKeys: () => [...kept.keys()],
    getOwnPropertyDescriptor: (_, k) => (kept.has(String(k)) ? { enumerable: true, configurable: true, value: '' } : undefined),
  },
)
const asked = <T>(result: () => T) => {
  const r: { result?: T; onsuccess?: () => void } = {}
  queueMicrotask(() => {
    r.result = result()
    r.onsuccess?.()
  })
  return r
}
const db = {
  transaction() {
    const tx: { oncomplete?: () => void; objectStore: () => unknown } = {
      objectStore: () => ({
        put: (v: unknown, k: string) => void disk.set(k, v),
        delete: (k: string) => void disk.delete(k),
        get: (k: string) => asked(() => disk.get(k)),
        getAllKeys: () => asked(() => [...disk.keys()]),
      }),
    }
    setTimeout(() => tx.oncomplete?.(), 1)
    return tx
  },
}
const put = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
put('localStorage', storage)
put('sessionStorage', { getItem: () => null, setItem() {}, removeItem() {} })
put('indexedDB', { open: () => asked(() => db) })
put('fetch', (url: string) => answer(url))
put('navigator', { language: 'en', onLine: true })
put('location', { pathname: '/', search: '', hash: '', href: 'http://x/', origin: 'http://x', hostname: 'x', host: 'x' })

/* A tab renews its session minutes from now, and the tests do not wait for it. */
const later = globalThis.setTimeout
put('setTimeout', (fn: () => void, ms = 0) => {
  const t = later(fn, ms)
  return ms > 10_000 ? t.unref() : t
})

let made = 0
async function open(): Promise<Tab> {
  const win = new EventTarget()
  put('window', win)
  put('document', Object.assign(new EventTarget(), { visibilityState: 'hidden', documentElement: {} }))
  const n = ++made
  const tab = { win, asleep: false, waiting: [], outs: 0 } as unknown as Tab
  tabs.push(tab)
  tab.api = (await import(`../src/data/api.js?tab=${n}`)) as Tab['api']
  tab.device = (await import(`../src/data/device.js?tab=${n}`)) as Tab['device']
  tab.memory = (await import(`../src/data/memory.js?tab=${n}`)) as Tab['memory']
  tab.api.whenSignedOut(() => tab.outs++)
  return tab
}
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms))
const session = (actor: string, workspace: string, n: string) => ({
  access_token: `a-${n}`,
  refresh_token: `r-${n}`,
  actor_id: actor,
  workspace_id: workspace,
  expires_in: 900,
})
const who = () => {
  const s = JSON.parse(kept.get('session') ?? 'null') as { actor_id: string; workspace_id: string; refresh_token: string } | null
  return s && `${s.actor_id} in ${s.workspace_id}, ${s.refresh_token}`
}
const no = async () => new Response('{"error":{}}', { status: 401 })
/** Two tabs of one person, in one workspace. */
async function two(): Promise<[Tab, Tab]> {
  const a = await open()
  as(a, () => a.api.setSession(session('me', 'w', '1')))
  const b = await open()
  as(b, () => b.memory.scopeTo('me:w'))
  await settle()
  return [a, b]
}
const theirs = () => [...kept.keys(), ...disk.keys()].filter((k) => !['device', 'device-key'].includes(k)).sort()

beforeEach(() => {
  tabs.length = 0
  kept.clear()
  disk.clear()
  answer = async () => new Response('{}')
})

test('signed out in one tab, the other leaves too and writes nothing back', async () => {
  const [a, b] = await two()
  await as(a, () => a.api.signOut())
  await settle()
  assert.equal(b.outs, 1)
  as(b, () => {
    b.device.keepHere('tracker:draft:room', 'half a sentence')
    b.memory.remember('shell', { who: 'me' })
  })
  await settle(1100)
  assert.deepEqual(theirs(), [])
})

test('a tab asleep hears of the sign-out after they have signed in again, and leaves the new session alone', async () => {
  const [a, b] = await two()
  b.asleep = true
  await as(a, () => a.api.signOut())
  await settle(5)
  const back = await open()
  as(back, () => back.api.setSession(session('me', 'w', '2')))
  kept.set('tracker:draft:room', 'new')
  wake(b)
  await settle()
  assert.equal(who(), 'me in w, r-2')
  assert.equal(kept.get('tracker:draft:room'), 'new')
  assert.equal(b.outs, 0)
})

test('another account signed in: the first one’s tab leaves, and takes nothing of the new one’s', async () => {
  const [a, b] = await two()
  as(a, () => a.api.setSession(session('else', 'w', 'x')))
  kept.set('tracker:draft:room', 'theirs')
  await settle()
  assert.equal(b.outs, 1)
  as(b, () => b.device.keepHere('tracker:draft:mine', 'x'))
  await as(b, () => b.api.signOut())
  await settle()
  assert.equal(who(), 'else in w, r-x')
  assert.equal(kept.get('tracker:draft:room'), 'theirs')
  assert.equal(kept.has('tracker:draft:mine'), false)
})

test('the first account’s tab, not told yet, renews or signs out: the new one stays the one kept', async () => {
  for (const how of ['renews', 'signs out']) {
    const [a, b] = await two()
    b.asleep = true
    as(a, () => a.api.setSession(session('else', 'w', 'x')))
    kept.set('tracker:draft:room', 'theirs')
    let first = true
    answer = async (url) => {
      if (url.endsWith('/refresh')) return new Response(JSON.stringify(session('me', 'w', 'late')))
      if (!first) return new Response('{}')
      first = false
      return no()
    }
    await as(b, () => (how === 'renews' ? b.api.api('/x') : b.api.signOut()))
    await settle()
    assert.equal(who(), 'else in w, r-x', how)
    assert.equal(kept.get('tracker:draft:room'), 'theirs', how)
  }
})

test('a session refused in one workspace leaves the tab in another signed in', async () => {
  const [a, b] = await two()
  as(b, () => b.api.setSession(session('me', 'w2', '2')))
  await settle(5)
  as(a, () => a.api.setSession(session('me', 'w', '3')))
  await settle(5)
  answer = no
  await assert.rejects(as(a, () => a.api.api('/x')))
  await settle()
  assert.equal(a.outs, 1)
  assert.equal(b.outs, 0)
  assert.equal(who(), 'me in w2, r-2')
})

test('a session refused in one tab is over in every tab that holds it', async () => {
  const [a, b] = await two()
  answer = no
  await assert.rejects(as(a, () => a.api.api('/x')))
  await settle()
  assert.equal(b.outs, 1)
  as(b, () => {
    b.device.keepHere('tracker:draft:room', 'late')
    b.memory.remember('shell', { who: 'me' })
  })
  await settle(1100)
  assert.deepEqual(theirs(), [])
})

test('refused while leaving a workspace is on its way: the answer’s session is taken', async () => {
  const a = await open()
  as(a, () => a.api.setSession(session('me', 'w', '1')))
  let left: (r: Response) => void = () => {}
  answer = (url) => (url.endsWith('/me/leave') ? new Promise((r) => (left = r)) : no())
  const leaving = as(a, () => a.api.api<{ session: ReturnType<typeof session> }>('/me/leave', { method: 'POST' })).then((r) =>
    as(a, () => a.api.setSession(r.session)),
  )
  await settle(5)
  const refused = as(a, () => a.api.api('/x'))
  await assert.rejects(refused)
  left(new Response(JSON.stringify({ session: session('me', 'w2', '2') })))
  await leaving
  await settle()
  assert.equal(who(), 'me in w2, r-2')
})

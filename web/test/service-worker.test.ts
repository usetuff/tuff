import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'

/*
 * The service worker is a file no build and no typecheck reads, so what it
 * does is asked of it here, run as a browser runs it: a name that is not
 * defined in it is found by calling it.
 */
const SOURCE = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8')

type Shown = { title: string; body: string; actions?: { action: string; title: string }[]; data: { url: string; join: string | null } }
function worker(language = 'en-GB') {
  const heard: Record<string, (e: unknown) => void> = {}
  const shown: Shown[] = []
  const fetched: unknown[] = []
  const self = {
    addEventListener: (what: string, f: (e: unknown) => void) => {
      heard[what] = f
    },
    location: { origin: 'https://tuff.test' },
    navigator: { language },
    registration: {
      getNotifications: async () => [],
      showNotification: async (title: string, o: Omit<Shown, 'title'>) => void shown.push({ title, ...o }),
    },
  }
  const fetch = async (r: unknown) => {
    fetched.push(r)
    return 'answered'
  }
  runInContext(SOURCE, createContext({ self, fetch, URL, caches: {} }))
  return {
    shown,
    fetched,
    async push(told: object) {
      let done: Promise<unknown> = Promise.resolve()
      heard.push!({ data: { json: () => told }, waitUntil: (p: Promise<unknown>) => (done = p) })
      await done
    },
    /** What it answers a request with; undefined when it leaves it to the browser. */
    ask(request: object) {
      let answer: unknown
      heard.fetch!({ request, respondWith: (a: unknown) => (answer = a) })
      return answer
    },
  }
}

test('a reminder that an event starts is shown, with a button to join where it has a link', async () => {
  const w = worker()
  await w.push({ title: 'Standup', body: 'In 10 minutes', url: '/e/1' })
  await w.push({ title: 'Standup', body: 'In 10 minutes', url: '/e/1', join: 'https://meet.example.com/a' })
  await w.push({ title: 'Standup', body: 'In 10 minutes', url: '/e/1', join: 'javascript:alert(1)' })
  assert.deepEqual(
    w.shown.map((s) => [s.title, s.actions?.[0]?.title, s.data.join]),
    [
      ['Standup', undefined, null],
      ['Standup', 'Join', 'https://meet.example.com/a'],
      ['Standup', undefined, null],
    ],
  )
})

test('the button says Join in every language as the product says it', async () => {
  const words = new URL('../src/words/', import.meta.url)
  const codes = readdirSync(words, { withFileTypes: true }).filter((d) => d.isDirectory())
  assert.equal(codes.length, 15)
  for (const { name } of codes) {
    const said = /^ {2}join: '([^']+)',/m.exec(readFileSync(new URL(`${name}/events.ts`, words), 'utf8'))?.[1]
    assert.ok(said, name)
    const w = worker(name)
    await w.push({ title: 'x', join: 'https://meet.example.com/a' })
    assert.equal(w.shown[0]?.actions?.[0]?.title, said, name)
  }
})

test('a write that outlives its page is sent by the worker, and every other write is left alone', () => {
  const w = worker()
  const at = 'https://tuff.test/api/tasks/1'
  const last = { method: 'PATCH', url: at, keepalive: true }
  assert.ok(w.ask(last))
  assert.deepEqual(w.fetched, [last])
  assert.equal(w.ask({ method: 'PATCH', url: at, keepalive: false }), undefined)
  assert.equal(w.ask({ method: 'POST', url: 'https://elsewhere.test/api', keepalive: true }), undefined)
  assert.equal(w.ask({ method: 'GET', url: at, keepalive: false, mode: 'cors' }), undefined)
  assert.equal(w.fetched.length, 1)
})

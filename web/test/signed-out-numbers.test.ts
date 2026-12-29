import { test } from 'node:test'
import assert from 'node:assert/strict'

/*
 * The numbers a list gave are written half a second later (`keep` in
 * `data/route.ts`), and signing out inside it left `tracker:numbers` in the
 * browser after everything else of the last person was gone.
 */
test('signing out drops the write of the numbers still waiting, and what was written', async (t) => {
  const store = new Map<string, string>()
  const world = globalThis as { localStorage?: unknown }
  const before = world.localStorage
  world.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  }
  t.mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const { forget, numbered } = await import('../src/data/route.js')
    const rows = [{ id: 'one', number: 1, project_id: 'p', type: 'task' as const }]

    numbered(rows)
    t.mock.timers.tick(600)
    assert.equal(store.has('tracker:numbers'), true, 'kept while somebody is signed in')

    numbered(rows)
    forget()
    t.mock.timers.tick(600)
    assert.equal(store.has('tracker:numbers'), false)

    numbered(rows)
    t.mock.timers.tick(600)
    assert.equal(store.has('tracker:numbers'), true, 'and the next person’s are kept again')
  } finally {
    world.localStorage = before
  }
})

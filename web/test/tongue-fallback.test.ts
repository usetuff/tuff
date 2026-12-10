import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadTongue } from '../src/data/words.js'

/*
 * A language whose words cannot be fetched reads English entirely — the
 * words and the language the page says it speaks, which its dates,
 * `<html lang>` and `x-tongue` follow — and leaves the person's choice
 * alone, so the next load asks for it again. `docs/specs/languages.md`.
 */

test('a language that loads is the page’s, with its words', async () => {
  const words = { tasks: { TASKS: { save: 'Enregistrer' } } }
  assert.deepEqual(await loadTongue('fr', async () => ({ default: words })), { tongue: 'fr', words })
})

test('a language that fails to load is English, words and all', async () => {
  const kept = new Map([['tongue', 'fr']])
  const store = globalThis as { localStorage?: unknown }
  const before = store.localStorage
  store.localStorage = {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  }
  try {
    const loaded = await loadTongue('fr', () => Promise.reject(new TypeError('Failed to fetch dynamically imported module')))
    assert.deepEqual(loaded, { tongue: 'en', words: {} })
    assert.equal(kept.get('tongue'), 'fr', 'the choice is kept for the next load')
  } finally {
    store.localStorage = before
  }
})

test('English asks for nothing', async () => {
  let asked = false
  const loaded = await loadTongue('en', async () => {
    asked = true
    return { default: {} }
  })
  assert.deepEqual(loaded, { tongue: 'en', words: {} })
  assert.equal(asked, false)
})

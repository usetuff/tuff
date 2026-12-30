import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../src/http/routes.js'
import { registerUser } from '../src/auth/flows.js'
import { env } from '../src/env.js'
import { LETTERS, lettersSettled } from '../src/letters.js'
import { closeDb, stamp } from '../test/helpers.js'
import { tookAsync } from './time.js'

/*
 * Signing up takes the same time for a known email and a new one, from the
 * first request to the fifth. The mail
 * service here takes 300 ms, so an answer that waited for it would show.
 * Asked in turn, new and known, and each settled before the next: run with
 * `NEXT=now` to ask the next at once, as somebody measuring would.
 */
const real = globalThis.fetch
env.resendApiKey = 're_bench'
globalThis.fetch = (async () => {
  await new Promise((r) => setTimeout(r, 300))
  return new Response('{}')
}) as unknown as typeof fetch
after(async () => {
  await lettersSettled()
  globalThis.fetch = real
  await closeDb()
})

/* As it runs for people, which the tests' helpers shorten. */
LETTERS.wait = 1000
let turn = 0
const median = (n: number[]) => [...n].sort((a, b) => a - b)[Math.floor(n.length / 2)]!

test('a known email and a new one are answered in the same time, one request to five', async () => {
  const ROUNDS = Number(process.env.ROUNDS ?? 10)
  const times = { new: Array.from({ length: 5 }, () => [] as number[]), known: Array.from({ length: 5 }, () => [] as number[]) }
  const ask = (email: string) =>
    tookAsync(async () => {
      const r = await app.request('/auth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.9.${turn++ >> 8}.${turn & 255}` },
        body: JSON.stringify({ name: 'Bench', email }),
      })
      await r.text()
      assert.equal(r.status, 202)
    })
  await ask(`warm${stamp()}@example.com`)
  for (let round = 0; round < ROUNDS; round++) {
    const known = `bk${round}${stamp()}@example.com`
    await registerUser({ email: known, password: 'correct-horse-battery-staple', name: 'Known', workspace_name: `B ${stamp()}` })
    const fresh = `bn${round}${stamp()}@example.com`
    const both: ['new' | 'known', string][] = [
      ['new', fresh],
      ['known', known],
    ]
    if (round % 2) both.reverse()
    for (const [which, email] of both)
      for (let i = 0; i < 5; i++) {
        times[which][i]!.push(await ask(email))
        if (process.env.NEXT !== 'now') await lettersSettled()
      }
  }
  console.log('request  new ms  known ms  (medians)')
  for (let i = 0; i < 5; i++) {
    const [n, k] = [median(times.new[i]!), median(times.known[i]!)]
    console.log(`${i + 1}        ${n.toFixed(2).padStart(6)}  ${k.toFixed(2).padStart(8)}`)
    if (process.env.NEXT !== 'now') assert.ok(Math.abs(n - k) < 5, `request ${i + 1}: ${n} against ${k}`)
  }
})

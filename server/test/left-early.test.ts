import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { connect, type AddressInfo } from 'node:net'
import { once } from 'node:events'
import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { answerError, app } from '../src/http/routes.js'
import { closeDb } from './helpers.js'

/*
 * A sender that closes the connection halfway through its body — GitHub did,
 * on 22 December 2026 — is a line in the log and not a server's error, which
 * wakes somebody up. An error of ours still is one.
 */
const loud = console.error
const quiet = console.log
after(async () => {
  console.error = loud
  console.log = quiet
  await closeDb()
})

async function served(what: { fetch: typeof app.fetch }) {
  const server = serve({ fetch: what.fetch, port: 0, hostname: '127.0.0.1' })
  if (!server.listening) await once(server, 'listening')
  return { port: (server.address() as AddressInfo).port, stop: () => new Promise((done) => server.close(done)) }
}

test('a body cut off by its sender is said in a line, and is no error of the server’s', async () => {
  const errors: string[] = []
  const lines: string[] = []
  console.error = (...a: unknown[]) => void errors.push(a.map(String).join(' '))
  const said = new Promise<void>((done) => {
    console.log = (...a: unknown[]) => {
      lines.push(a.map(String).join(' '))
      if (lines.at(-1)!.startsWith('api: ')) done()
    }
  })
  const { port, stop } = await served(app)
  try {
    const socket = connect(port, '127.0.0.1')
    await once(socket, 'connect')
    socket.write(
      'POST /hooks/github HTTP/1.1\r\nhost: localhost\r\nx-hub-signature-256: sha256=00\r\ncontent-type: application/json\r\ncontent-length: 1000\r\n\r\n{"half":',
    )
    setTimeout(() => socket.destroy(), 100)
    const late = setTimeout(() => console.log('api: nothing was said'), 10_000)
    await said
    clearTimeout(late)
  } finally {
    await stop()
    console.error = loud
    console.log = quiet
  }
  assert.deepEqual(errors, [])
  assert.ok(lines.includes('api: POST /hooks/github: the sender left before its body had arrived'), lines.join('\n'))
})

test('a connection of our own that breaks is still an error', async () => {
  const errors: string[] = []
  const broken = new Hono()
  broken.post('/x', async (c) => {
    await c.req.text()
    throw Object.assign(new Error('aborted'), { code: 'ECONNRESET' })
  })
  broken.onError(answerError)
  const { port, stop } = await served(broken)
  console.error = (...a: unknown[]) => void errors.push(a.map(String).join(' '))
  try {
    const r = await fetch(`http://127.0.0.1:${port}/x`, { method: 'POST', body: 'whole', headers: { connection: 'close' } })
    assert.equal(r.status, 500)
  } finally {
    console.error = loud
    await stop()
  }
  assert.equal(errors.length, 1)
})

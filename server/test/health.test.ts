import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../src/http/routes.js'
import { edition } from '../src/edition.js'
import { closeRealtime } from '../src/realtime.js'
import { closeDb } from './helpers.js'

after(async () => {
  await closeRealtime()
  await closeDb()
})

/* What the desktop app asks of an address before it connects to it. */
test('/health says which desktop bridge the web client speaks and whose server this is, to nobody signed in', async () => {
  const r = await app.request('/health')
  assert.equal(r.status, 200)
  const said = (await r.json()) as Record<string, unknown>
  assert.equal(said.desktop, 1)
  assert.equal(said.own_server, edition.hosts === null)
  assert.match(String(said.version), /^\d+\.\d+\.\d+/)
})

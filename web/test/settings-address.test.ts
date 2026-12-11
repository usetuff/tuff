import { test } from 'node:test'
import assert from 'node:assert/strict'

/*
 * Settings' addresses: one screen, each section
 * at `/:ws/settings/<section>`, and the two addresses there were before it
 * read as the section they come to rest on.
 */
;(globalThis as { location?: unknown }).location = new URL('https://usetuff.test/')
const { format, known, parse, SETTINGS_SECTIONS } = await import('../src/data/route.js')

const P = '0190a000-0000-7000-8000-000000000001'
known({ workspace: 'acme', projects: [{ id: P, slug: 'site' }] })

test('every section is an address of its own, read and written back', () => {
  for (const section of SETTINGS_SECTIONS) {
    const r = parse(`/acme/settings/${section}`)
    assert.deepEqual(r, { view: 'settings', section })
    assert.equal(format(r), `/acme/settings/${section}`)
  }
  // The screen itself, with no section.
  assert.deepEqual(parse('/acme/settings'), { view: 'settings' })
  assert.equal(format({ view: 'settings' }), '/acme/settings')
})

test('the audit log keeps its address and its filters', () => {
  const r = parse('/acme/settings/audit?type=people&who=abc')
  assert.deepEqual(r, { view: 'settings', section: 'audit', type: 'people', who: 'abc' })
  assert.equal(format(r), '/acme/settings/audit?type=people&who=abc')
})

test('the old account address is security, which every link to it is about, or the profile back from GitHub', () => {
  assert.deepEqual(parse('/acme/account'), { view: 'settings', section: 'security' })
  assert.deepEqual(parse('/acme/account?ways=failed'), { view: 'settings', section: 'security' })
  assert.deepEqual(parse('/acme/account?github=linked&code=x&state=y'), { view: 'settings', section: 'profile' })
})

test('the old workspace address is the section its way back belongs to, and the screen otherwise', () => {
  assert.deepEqual(parse('/acme/settings?slack=connected&code=x&state=y'), { view: 'settings', section: 'integrations' })
  assert.deepEqual(parse('/acme/settings?github=installed'), { view: 'settings', section: 'integrations' })
  assert.deepEqual(parse('/acme/settings?choose=team'), { view: 'settings', section: 'plan' })
  assert.deepEqual(parse('/acme/settings?paid=1'), { view: 'settings', section: 'plan' })
  assert.deepEqual(parse('/acme/settings/nothing-here'), { view: 'settings' })
})

test('a project’s settings are still the project’s', () => {
  assert.deepEqual(parse('/acme/site/settings'), { view: 'projects', projectId: P, tool: 'settings' })
})

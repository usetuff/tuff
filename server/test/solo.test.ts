/** Tuff on one computer, for one person. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Action, can, DEFAULT_SETTINGS, NEVER_ALONE } from '@tracker/shared-schema'

test('alone, an owner is refused what needs somebody else and keeps everything besides', () => {
  const owner = { role: 'owner' as const, settings: DEFAULT_SETTINGS, instanceOwner: true, runsProject: true, onProject: true }
  for (const action of Action.options) {
    const before = can(action, owner)
    assert.equal(can(action, { ...owner, solo: true }), before && !NEVER_ALONE.includes(action), action)
    assert.equal(can(action, { ...owner, solo: false }), before, action)
  }
  for (const action of [
    'project.create',
    'agent.connect',
    'token.issue.own',
    'workspace.export',
    'workspace.billing',
    'project.member.add',
  ] as const)
    assert.equal(can(action, { ...owner, solo: true }), true, action)
})

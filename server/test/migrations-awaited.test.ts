/**
 * What the worker waits for before it starts (`worker.ts`): every migration
 * its build carries, whatever order they shipped in.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { missingMigration } from '../src/db/migrate.js'

test('a migration held back and shipped after a higher number is still waited for', () => {
  const dir = mkdtempSync(join(tmpdir(), 'migrations-'))
  try {
    for (const f of ['527_c.sql', '528_a.sql', '529_b.sql', 'notes.md']) writeFileSync(join(dir, f), '')
    assert.equal(missingMigration(['528_a.sql', '529_b.sql'], dir), '527_c.sql')
    assert.equal(missingMigration([], dir), '527_c.sql')
    assert.equal(missingMigration(['529_b.sql', '527_c.sql', '528_a.sql'], dir), null)
    // A database ahead of this build — an older container beside a newer one — is not waited on.
    assert.equal(missingMigration(['527_c.sql', '528_a.sql', '529_b.sql', '530_d.sql'], dir), null)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

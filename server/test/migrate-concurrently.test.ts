import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import postgres from 'postgres'
import { indexBuilt, migrate, onItsOwn } from '../src/db/migrate.js'

/*
 * A migration that builds an index `concurrently` runs outside any
 * transaction block, which Postgres demands — migration 392.
 * On a database of its own, with files of its own.
 */

const shared = process.env.DATABASE_URL!
const admin = postgres(shared, { max: 1, onnotice: () => {} })
const DB = `tracker_concurrently_${randomUUID().replace(/-/g, '').slice(0, 12)}`
const url = (() => {
  const u = new URL(shared)
  u.pathname = `/${DB}`
  return u.href
})()
const files = mkdtempSync(join(tmpdir(), 'tuff-concurrently-'))
const db = postgres(url, { max: 1, onnotice: () => {} })
after(async () => {
  await db.end()
  await admin.unsafe(`drop database if exists ${DB} with (force)`)
  await admin.end()
  rmSync(files, { recursive: true, force: true })
})
await admin.unsafe(`create database ${DB}`)

const quietly = async <T>(f: () => Promise<T>): Promise<T> => {
  const log = console.log
  console.log = () => {}
  try {
    return await f()
  } finally {
    console.log = log
  }
}

test('only a file that builds or drops an index concurrently runs on its own, read from the code and not its comments', () => {
  assert.equal(onItsOwn('create index concurrently if not exists a_i on a (id);'), true)
  assert.equal(onItsOwn('/* not `concurrently` */ create index a_i on a (id);'), false)
  assert.equal(onItsOwn("alter type mood add value 'busy';"), false)
})

test('an index built concurrently is applied, recorded and valid, alone and in a run that would be one transaction', async () => {
  writeFileSync(join(files, '001_table.sql'), 'create table t (id int, marked boolean not null default false);')
  writeFileSync(
    join(files, '002_index.sql'),
    '/* Its one statement. */\ncreate index concurrently if not exists t_marked on t (id) where marked;',
  )
  assert.deepEqual(await quietly(() => migrate(url, undefined, { dir: files })), ['001_table.sql', '002_index.sql'])

  writeFileSync(join(files, '003_more.sql'), 'create table u (id int);')
  writeFileSync(join(files, '004_index.sql'), 'create index concurrently if not exists u_id on u (id);')
  assert.deepEqual(await quietly(() => migrate(url, undefined, { dir: files, whole: true })), ['003_more.sql', '004_index.sql'])

  const valid = await db<{ name: string; valid: boolean }[]>`
    select c.relname as name, i.indisvalid as valid from pg_index i join pg_class c on c.oid = i.indexrelid
    where c.relname in ('t_marked', 'u_id') order by 1`
  assert.deepEqual(
    [...valid],
    [
      { name: 't_marked', valid: true },
      { name: 'u_id', valid: true },
    ],
  )
  const names = (await db<{ name: string }[]>`select name from schema_migration order by name`).map((r) => r.name)
  assert.deepEqual(names, ['001_table.sql', '002_index.sql', '003_more.sql', '004_index.sql'])
})

test('an index whose build was cut off is not taken as done: the next start drops what is left of it and builds it', async () => {
  assert.equal(
    indexBuilt('/* create index concurrently if not exists b on t (id) */ create unique index concurrently if not exists a_i on a (id);'),
    'a_i',
  )
  assert.equal(indexBuilt('drop index concurrently if exists a_i;'), null)

  /* Two rows alike stop a unique one half way, as a lock not got in time would. */
  await db`create table v (id int)`
  await db`insert into v values (1), (1)`
  writeFileSync(join(files, '005_index.sql'), 'create unique index concurrently if not exists v_id on v (id);')
  const state = async () => ({
    valid:
      (await db<{ valid: boolean }[]>`select indisvalid as valid from pg_index where indexrelid = to_regclass('v_id')`)[0]?.valid ?? null,
    noted: (await db`select 1 from schema_migration where name = '005_index.sql'`).length === 1,
  })
  await assert.rejects(
    quietly(() => migrate(url, undefined, { dir: files })),
    { code: '23505' },
  )
  assert.deepEqual(await state(), { valid: false, noted: false })
  /* As long as it cannot be built, no start says that it was. */
  await assert.rejects(
    quietly(() => migrate(url, undefined, { dir: files })),
    { code: '23505' },
  )
  assert.deepEqual(await state(), { valid: false, noted: false })

  await db`delete from v`
  assert.deepEqual(await quietly(() => migrate(url, undefined, { dir: files })), ['005_index.sql'])
  assert.deepEqual(await state(), { valid: true, noted: true })
})

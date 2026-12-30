import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { digestLetter, projectsDid } from '../src/digest.js'
import { addPerson, asTableOwner, closeDb, makeOwner, makeProject, uuidv7 } from './helpers.js'

after(async () => {
  await closeDb()
})

/*
 * What the projects did, under the day's letter — `docs/specs/
 * notifications.md`. Read as the person it goes to.
 */
test('the letter counts what others did in the projects somebody is on, and nothing kept from them', async () => {
  const { ctx, workspaceId } = await makeOwner()
  const acme = await makeProject(ctx, workspaceId, 'Acme')
  const secret = await makeProject(ctx, workspaceId, 'Secret')
  const quiet = await makeProject(ctx, workspaceId, 'Quiet')
  const sam = await addPerson(ctx, workspaceId, 'member', [acme, quiet])
  const db = asTableOwner()
  const task = (project: string, ago: string, parent: string | null = null) => {
    const id = uuidv7()
    return db`
      insert into task (id, workspace_id, project_id, author_id, title, sort_key, completed_at, parent_id)
      values (${id}, ${workspaceId}, ${project}, ${ctx.actorId}, 'x', ${id}, now() - ${ago}::interval, ${parent})`.then(() => id)
  }
  const doc = (author: string, audience: string, project = acme) => db`
    insert into file (id, workspace_id, project_id, author_id, name, body, audience)
    values (${uuidv7()}, ${workspaceId}, ${project}, ${author}, 'Plan', ${db.json({ type: 'doc', content: [] })}, ${audience})`
  const post = (author: string, audience: string) => db`
    insert into post (id, workspace_id, project_id, author_id, title, body, audience)
    values (${uuidv7()}, ${workspaceId}, ${acme}, ${author}, 'News', ${db.json({ type: 'doc', content: [] })}, ${audience})`
  const top = await task(acme, '1 hour')
  await task(acme, '1 hour', top) // a step counts in its task
  await task(acme, '2 days')
  await task(quiet, '3 days')
  await task(secret, '1 hour')
  await doc(ctx.actorId, 'project')
  await doc(ctx.actorId, 'author') // kept to its author
  await doc(sam.actorId, 'project') // their own is no news
  await post(ctx.actorId, 'project')
  await post(ctx.actorId, 'author') // a draft

  const did = await projectsDid(sam.actorId, workspaceId)
  assert.deepEqual(
    did.map(({ project, finished, posts, docs }) => ({ project, finished, posts, docs })),
    [{ project: 'Acme', finished: 1, posts: 1, docs: 1 }],
  )
  assert.match(did[0]!.url, /^\/[^/]+\/acme[^/]*\/activity$/)

  // Off the project, none of it is theirs any more.
  await db`update project_member set deleted_at = now() where project_id = ${acme} and actor_id = ${sam.actorId}`
  assert.equal((await projectsDid(sam.actorId, workspaceId)).length, 0)
})

test('a project’s name cannot write the letter’s HTML', () => {
  const d = digestLetter(
    'Sam',
    [{ workspace: 'Acme', title: 'T', line: 'L', url: 'https://usetuff.com/x' }],
    0,
    'https://usetuff.com/off',
    'en',
    null,
    [{ workspace: 'Beta', project: '<img src=x>', url: 'https://usetuff.com/"><b>', finished: 1, posts: 0, docs: 0 }],
  )
  assert.ok(!d.html.includes('<img') && !d.html.includes('"><b>'))
  assert.ok(d.text.includes('<img src=x> · Beta — Finished tasks: 1'), 'and says its workspace beside another’s notes')
})

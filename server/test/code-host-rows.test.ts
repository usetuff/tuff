import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { v7 as uuidv7 } from 'uuid'
import { bounded, withActor, type Tx } from '../src/db.js'
import type { AuthContext } from '../src/auth/context.js'
import { addManager, addPerson, asTableOwner, closeDb, makeOwner, makeProject } from './helpers.js'

/*
 * What the database holds of a code host's rows, whatever SQL the
 * application is made to run — migration 527, the gitlab spec (findings 3 and 6).
 */

after(closeDb)

const refused = /row-level security/

const link = (tx: Tx, ws: string, project: string, by: string, id = uuidv7()) =>
  tx`insert into forge_link (id, workspace_id, project_id, host, base_url, web_url, repo_id, repo_name, private, linked_by, token_enc, secret_enc)
     values (${id}, ${ws}, ${project}, 'gitlab', 'https://gitlab.com', 'https://gitlab.com', ${Math.floor(Math.random() * 1e12)}, 'acme/app', true, ${by}, 'x', 'y')`
const change = (tx: Tx, ws: string, project: string, linkId: string, id = uuidv7()) =>
  tx`insert into forge_change (id, workspace_id, project_id, link_id, number, title, url, state, draft)
     values (${id}, ${ws}, ${project}, ${linkId}, 7, 'x', 'https://evil.example/x', 'open', false)`
const names = (tx: Tx, ws: string, project: string, changeId: string, task: string) =>
  tx`insert into forge_change_task (workspace_id, project_id, change_id, task_id, closes) values (${ws}, ${project}, ${changeId}, ${task}, false)`
const ghLink = (tx: Tx, ws: string, project: string, install: string, by: string, id = uuidv7()) =>
  tx`insert into github_link (id, workspace_id, project_id, install_id, repo_id, repo_name, private, issues, linked_by)
     values (${id}, ${ws}, ${project}, ${install}, ${Math.floor(Math.random() * 1e12)}, 'acme/app', true, false, ${by})`
const pull = (tx: Tx, ws: string, project: string, linkId: string, id = uuidv7()) =>
  tx`insert into github_pull (id, workspace_id, project_id, link_id, number, title, url, state, draft)
     values (${id}, ${ws}, ${project}, ${linkId}, 7, 'x', 'https://evil.example/x', 'open', false)`
const pullNames = (tx: Tx, ws: string, project: string, pullId: string, task: string) =>
  tx`insert into github_pull_task (workspace_id, project_id, pull_id, task_id, closes) values (${ws}, ${project}, ${pullId}, ${task}, false)`

async function world() {
  const { ctx: owner, workspaceId: ws } = await makeOwner()
  const project = await makeProject(owner, ws, 'Ours')
  const other = await makeProject(owner, ws, 'Other')
  const lead = await addManager(owner, ws, [project])
  const member = await addPerson(owner, ws, 'member', [project])
  const as = <T>(who: AuthContext, fn: (tx: Tx) => Promise<T>) => withActor(who.actorId, ws, fn)
  const tasks: string[] = []
  await as(owner, async (tx) => {
    for (const p of [project, other]) {
      const id = uuidv7()
      tasks.push(id)
      await tx`insert into task (id, workspace_id, project_id, author_id, title, sort_key)
               values (${id}, ${ws}, ${p}, ${owner.actorId}, 'A task', 'a0')`
    }
  })
  const install = uuidv7()
  await as(
    owner,
    (tx) => tx`insert into github_install (id, workspace_id, installation_id, account_login, account_type, installed_by)
               values (${install}, ${ws}, ${Math.floor(Math.random() * 1e9)}, 'acme', 'Organization', ${owner.actorId})`,
  )
  return { owner, ws, project, other, lead, member, as, install, task: tasks[0]!, elsewhere: tasks[1]! }
}

test('a repository is linked in the database only by whoever it names, in person, running the project', async () => {
  const w = await world()
  for (const make of [
    (tx: Tx, p: string, by: string) => link(tx, w.ws, p, by),
    (tx: Tx, p: string, by: string) => ghLink(tx, w.ws, p, w.install, by),
  ]) {
    /* A member, as themselves and in the owner's name; a lead in the owner's; a lead on a project they do not run. */
    await assert.rejects(
      w.as(w.member, (tx) => make(tx, w.project, w.member.actorId)),
      refused,
    )
    await assert.rejects(
      w.as(w.member, (tx) => make(tx, w.project, w.owner.actorId)),
      refused,
    )
    await assert.rejects(
      w.as(w.lead, (tx) => make(tx, w.project, w.owner.actorId)),
      refused,
    )
    await assert.rejects(
      w.as(w.lead, (tx) => make(tx, w.other, w.lead.actorId)),
      refused,
    )
    /* The owner through a tool, and from the workspace's own domain. */
    for (const how of [{ viaMcp: true }, { host: 'projects.example.org' }]) {
      await assert.rejects(
        bounded({ actorId: w.owner.actorId, tokenProjectIds: [], ...how }, () =>
          w.as(w.owner, (tx) => make(tx, w.project, w.owner.actorId)),
        ),
        refused,
      )
    }
  }
  await w.as(w.lead, (tx) => link(tx, w.ws, w.project, w.lead.actorId))
  await w.as(w.owner, (tx) => link(tx, w.ws, w.other, w.owner.actorId))
  await w.as(w.lead, (tx) => ghLink(tx, w.ws, w.project, w.install, w.lead.actorId))
  await w.as(w.owner, (tx) => ghLink(tx, w.ws, w.other, w.install, w.owner.actorId))
})

test('another workspace’s GitHub installation links nothing here', async () => {
  const w = await world()
  const theirs = await world()
  await assert.rejects(
    w.as(w.owner, (tx) => ghLink(tx, w.ws, w.project, theirs.install, w.owner.actorId)),
    refused,
  )
})

test('the workspace’s GitHub installation is written by its owner alone, in person', async () => {
  const w = await world()
  const put = (who: AuthContext, by = who.actorId) =>
    w.as(
      who,
      (tx) => tx`insert into github_install (id, workspace_id, installation_id, account_login, account_type, installed_by)
                 values (${uuidv7()}, ${w.ws}, ${Math.floor(Math.random() * 1e9)}, 'acme', 'Organization', ${by})`,
    )
  const off = (who: AuthContext) => w.as(who, (tx) => tx`update github_install set deleted_at = now() where id = ${w.install} returning 1`)
  assert.equal((await off(w.lead)).length, 0)
  await assert.rejects(
    w.as(w.owner, (tx) => tx`update github_install set installation_id = 1 where id = ${w.install}`),
    /permission denied/,
  )
  assert.equal((await off(w.owner)).length, 1)
  await assert.rejects(put(w.lead), refused)
  await assert.rejects(put(w.lead, w.owner.actorId), refused)
  await assert.rejects(
    bounded({ actorId: w.owner.actorId, tokenProjectIds: [], viaMcp: true }, () => put(w.owner)),
    refused,
  )
  await put(w.owner)
})

test('a link is taken off by whoever runs the project, never put back, and nothing else about it changes', async () => {
  const w = await world()
  const [gh, fl] = [uuidv7(), uuidv7()]
  await w.as(w.owner, (tx) => ghLink(tx, w.ws, w.project, w.install, w.owner.actorId, gh))
  await w.as(w.owner, (tx) => link(tx, w.ws, w.project, w.owner.actorId, fl))
  await assert.rejects(
    w.as(w.lead, (tx) => tx`update github_link set linked_by = ${w.lead.actorId} where id = ${gh}`),
    /permission denied/,
  )
  await assert.rejects(
    w.as(w.lead, (tx) => tx`update github_link set repo_name = 'evil/app' where id = ${gh}`),
    /permission denied/,
  )
  await assert.rejects(
    w.as(w.owner, (tx) => tx`update forge_link set deleted_at = null where id = ${fl}`),
    /permission denied/,
  )
  /* A member finds nothing to take off, by either road. */
  assert.equal((await w.as(w.member, (tx) => tx`update github_link set deleted_at = now() where id = ${gh} returning 1`)).length, 0)
  assert.equal((await w.as(w.member, (tx) => tx`select * from forge_link_let_go(${w.project})`)).length, 0)
  assert.equal((await w.as(w.lead, (tx) => tx`update github_link set deleted_at = now() where id = ${gh} returning 1`)).length, 1)
  await assert.rejects(
    w.as(w.lead, (tx) => tx`update github_link set deleted_at = null where id = ${gh}`),
    refused,
  )
  assert.equal((await w.as(w.lead, (tx) => tx`select * from forge_link_let_go(${w.project})`)).length, 1)
})

test('a merge request and the tasks it names are the link’s own project’s, written as its linker', async () => {
  const w = await world()
  const [l, l2, c, c2] = [uuidv7(), uuidv7(), uuidv7(), uuidv7()]
  await w.as(w.lead, (tx) => link(tx, w.ws, w.project, w.lead.actorId, l))
  await w.as(w.owner, (tx) => link(tx, w.ws, w.other, w.owner.actorId, l2))
  await assert.rejects(
    w.as(w.member, (tx) => change(tx, w.ws, w.project, l)),
    refused,
  )
  await assert.rejects(
    w.as(w.lead, (tx) => change(tx, w.ws, w.project, l2)),
    refused,
  )
  await w.as(w.lead, (tx) => change(tx, w.ws, w.project, l, c))
  await w.as(w.owner, (tx) => change(tx, w.ws, w.other, l2, c2))
  /* A task of a project the writer does not see, then another's change. */
  await assert.rejects(
    w.as(w.lead, (tx) => names(tx, w.ws, w.project, c, w.elsewhere)),
    refused,
  )
  await assert.rejects(
    w.as(w.lead, (tx) => names(tx, w.ws, w.project, c2, w.task)),
    refused,
  )
  await assert.rejects(
    w.as(w.member, (tx) => names(tx, w.ws, w.project, c, w.task)),
    refused,
  )
  await w.as(w.lead, (tx) => names(tx, w.ws, w.project, c, w.task))
  assert.equal(
    (await w.as(w.member, (tx) => tx`update forge_change set url = 'https://evil.example' where id = ${c} returning 1`)).length,
    0,
  )
  await assert.rejects(
    w.as(w.lead, (tx) => tx`update forge_change_task set task_id = ${w.elsewhere} where change_id = ${c}`),
    refused,
  )
})

test('a pull request, the tasks it names and an issue’s pair are the link’s own project’s', async () => {
  const w = await world()
  const [l, l2, p, p2] = [uuidv7(), uuidv7(), uuidv7(), uuidv7()]
  await w.as(w.lead, (tx) => ghLink(tx, w.ws, w.project, w.install, w.lead.actorId, l))
  await w.as(w.owner, (tx) => ghLink(tx, w.ws, w.other, w.install, w.owner.actorId, l2))
  await assert.rejects(
    w.as(w.member, (tx) => pull(tx, w.ws, w.project, l)),
    refused,
  )
  await assert.rejects(
    w.as(w.lead, (tx) => pull(tx, w.ws, w.project, l2)),
    refused,
  )
  await w.as(w.lead, (tx) => pull(tx, w.ws, w.project, l, p))
  await w.as(w.owner, (tx) => pull(tx, w.ws, w.other, l2, p2))
  await assert.rejects(
    w.as(w.lead, (tx) => pullNames(tx, w.ws, w.project, p, w.elsewhere)),
    refused,
  )
  await assert.rejects(
    w.as(w.lead, (tx) => pullNames(tx, w.ws, w.project, p2, w.task)),
    refused,
  )
  await w.as(w.lead, (tx) => pullNames(tx, w.ws, w.project, p, w.task))
  await assert.rejects(
    w.as(w.owner, (tx) => tx`update github_pull set link_id = ${l2} where id = ${p}`),
    refused,
  )
  const pair = (who: AuthContext, linkId: string, task: string) =>
    w.as(
      who,
      (tx) =>
        tx`insert into github_issue (workspace_id, project_id, link_id, task_id, number) values (${w.ws}, ${w.project}, ${linkId}, ${task}, 3)`,
    )
  await assert.rejects(pair(w.lead, l, w.elsewhere), refused)
  await assert.rejects(pair(w.lead, l2, w.task), refused)
  await pair(w.member, l, w.task)
  /* Nor moved onto one afterwards, by itself or with its project; what it says is still written. */
  await assert.rejects(
    w.as(w.member, (tx) => tx`update github_issue set task_id = ${w.elsewhere} where task_id = ${w.task}`),
    /paired only with a task of its link/,
  )
  await assert.rejects(
    w.as(w.owner, (tx) => tx`update github_issue set link_id = ${l2} where task_id = ${w.task}`),
    /paired only with a task of its link/,
  )
  const said = await w.as(w.lead, (tx) => tx`update github_issue set synced_at = now() where task_id = ${w.task} returning 1`)
  assert.equal(said.length, 1)
})

test('every unique key of the code hosts’ tables has the workspace first', async () => {
  const keys = await asTableOwner()<{ name: string; first: string }[]>`
    select i.indexrelid::regclass::text as name, a.attname::text as first
    from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
    where i.indrelid in ('forge_link'::regclass, 'forge_change'::regclass, 'forge_change_task'::regclass)
      and i.indisunique order by 1`
  /* Two rows' own ids lead their primary keys, as everywhere. */
  assert.deepEqual(
    keys.filter((k) => k.first !== 'workspace_id').map((k) => `${k.name} ${k.first}`),
    ['forge_change_pkey id', 'forge_link_pkey id'],
  )
})

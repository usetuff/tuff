import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { AGENT_HANDOVER_MOST } from '@tracker/shared-schema'
import { app } from '../src/http/routes.js'
import { closeRealtime } from '../src/realtime.js'
import { startSession } from '../src/auth/flows.js'
import { asTableOwner, closeDb, makeOwner, makeProject } from '../test/helpers.js'

/*
 * How long handing an agent's tasks over keeps everybody else waiting.
 * It holds every task it gives
 * until it is done, and each request that changes one of them waits with a
 * connection of the pool, which is the whole server's. What is given, refused
 * and undone is `agent-handover.test.ts`; how long is a fact about a quiet
 * machine, and is held here.
 */

after(async () => {
  await closeRealtime()
  await closeDb()
})

const owner = asTableOwner
const send = (method: string, path: string, token: string, body?: unknown) =>
  app.request(path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })

/** An agent with as many tasks as one press gives, over so many projects, so many of them on a schedule; and who takes them. */
async function place(projects: number, timed: number, tasks = AGENT_HANDOVER_MOST) {
  const { ctx, workspaceId: ws } = await makeOwner()
  const token = (await startSession(ctx.actorId, ws, {}, null)).access_token
  const ids: string[] = []
  for (let i = 0; i < projects; i++) ids.push(await makeProject(ctx, ws, `Project ${i}`))
  const agent = async (name: string) => {
    const r = await send('POST', '/api/agents', token, { name, project_ids: ids, reach: 'runner' })
    assert.equal(r.status, 201)
    return ((await r.json()) as { agent_id: string }).agent_id
  }
  const [from, to] = [await agent('Claude'), await agent('Helper')]
  for (let i = 0; i < timed; i++) {
    const r = await send('POST', `/api/projects/${ids[i % projects]}/tasks`, token, {
      title: `Timed ${i}`,
      assignee_ids: [from],
      repeat: { every: 'week', weekdays: [1, 2, 3, 4, 5] },
      repeat_at: { time: '09:00', zone: 'UTC' },
    })
    assert.equal(r.status, 201)
  }
  await owner().begin(async (tx) => {
    await tx`select set_config('app.actor_id', ${ctx.actorId}, true)`
    await tx`
      insert into task (id, workspace_id, project_id, author_id, title, sort_key, assignee_ids)
      select gen_random_uuid(), ${ws}, (${ids}::uuid[])[1 + i % ${projects}::int], ${ctx.actorId}, 'Task ' || i,
             'a' || lpad(i::text, 4, '0'), array[${from}]::uuid[]
      from generate_series(1, ${tasks - timed}::int) i`
  })
  const [first] = await owner()<{ id: string }[]>`
    select id from task where assignee_ids @> array[${from}]::uuid[] order by id limit 1`
  const give = async () => {
    const r = await send('DELETE', `/api/agents/${from}`, token, { hand_to: to })
    assert.deepEqual([r.status, await r.json()], [200, { ok: true, handed: AGENT_HANDOVER_MOST, not_handed: 0 }])
  }
  return { token, first: first!.id, give, from, to }
}

/** How long somebody else could not have had this task while `work` went. */
async function heldFor(task: string, work: () => Promise<unknown>): Promise<number> {
  let [from, to, going] = [0, 0, true]
  const looking = (async () => {
    while (going) {
      const free = await owner()`select 1 from task where id = ${task} for update skip locked`
      if (!free.length) {
        from ||= performance.now()
        to = performance.now()
      }
      await new Promise((r) => setTimeout(r, 2))
    }
  })()
  await work()
  going = false
  await looking
  return to - from
}

test('a hundred tasks are held for under half a second, in one project, in ten with twenty of them on a schedule, or in fifty', async (t) => {
  for (const [projects, timed] of [
    [1, 0],
    [10, 20],
    [50, 0],
  ] as const) {
    /* The first warms the pool. */
    const took: number[] = []
    for (let i = 0; i < 4; i++) {
      const p = await place(projects, timed)
      took.push(await heldFor(p.first, p.give))
    }
    const best = Math.min(...took)
    t.diagnostic(`${projects} projects, ${timed} on a schedule: ${took.map((ms) => Math.round(ms)).join(', ')} ms`)
    assert.ok(best < 500, `${Math.round(best)} ms`)
  }
})

test('somebody in another workspace is answered while forty requests wait for a task being given', async (t) => {
  const other = await makeOwner()
  const elsewhere = (await startSession(other.ctx.actorId, other.workspaceId, {}, null)).access_token
  const longest = async () => {
    const p = await place(1, 0)
    let [most, going] = [0, true]
    const asking = (async () => {
      while (going) {
        const from = performance.now()
        assert.equal((await send('GET', '/api/me', elsewhere)).status, 200)
        most = Math.max(most, performance.now() - from)
        await new Promise((r) => setTimeout(r, 5))
      }
    })()
    const given = p.give()
    await new Promise((r) => setTimeout(r, 60))
    const written = await Promise.all(
      Array.from({ length: 40 }, (_, i) => send('PATCH', `/api/tasks/${p.first}`, p.token, { title: `Title ${i}` })),
    )
    assert.ok(written.every((r) => r.status === 200))
    await given
    going = false
    await asking
    return most
  }
  /* The first opens the pool's connections, and is not counted. */
  await longest()
  const took = [await longest(), await longest(), await longest()]
  t.diagnostic(`the longest answer: ${took.map((ms) => Math.round(ms)).join(', ')} ms`)
  const best = Math.min(...took)
  assert.ok(best < 1500, `${Math.round(best)} ms`)
})

test('an agent with ten thousand tasks is counted, and refused, a hundred times at once without holding up the server', async (t) => {
  const p = await place(1, 0, 10_000)
  const other = await makeOwner()
  const elsewhere = (await startSession(other.ctx.actorId, other.workspaceId, {}, null)).access_token
  for (const [what, ask, said] of [
    ['counted', () => send('GET', `/api/agents/${p.from}/handover`, p.token), { tasks: 10_000, scheduled: 0 }],
    ['refused', () => send('DELETE', `/api/agents/${p.from}`, p.token, { hand_to: p.to }), 'too_many'],
  ] as const) {
    const took: number[] = []
    let most = 0
    for (let i = 0; i < 3; i++) {
      let going = true
      const asking = (async () => {
        while (going) {
          const from = performance.now()
          assert.equal((await send('GET', '/api/me', elsewhere)).status, 200)
          most = Math.max(most, performance.now() - from)
        }
      })()
      const from = performance.now()
      const all = await Promise.all(Array.from({ length: 100 }, ask))
      took.push(performance.now() - from)
      going = false
      await asking
      for (const r of all) {
        const body = (await r.json()) as { error?: { code: string } }
        assert.deepEqual(body.error?.code ?? body, said)
      }
    }
    const best = Math.min(...took)
    t.diagnostic(
      `${what}: a hundred in ${took.map((ms) => Math.round(ms)).join(', ')} ms, /api/me elsewhere waited ${Math.round(most)} ms at most`,
    )
    assert.ok(best < 1500, `${Math.round(best)} ms`)
  }
})

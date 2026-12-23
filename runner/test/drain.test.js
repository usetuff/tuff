import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { SETTINGS_CHANGED } from '../src/run.js'
import { aRun, alive, fakeTuff, RUN_ID, records, runnerFor, SESSION, slowStub, stub, tmp, until } from './helpers.js'

/*
 * A setting the Mac app changes while a run goes;
 * "A setting changed while a run goes".
 * Either the runner waits for its runs (`drain`), or, when it
 * cannot, it stops them and says why (`shutdown(step)`). Neither leaves a
 * run running on Tuff with no finish.
 */

const RUN_2 = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f'

const LINES = [
  { type: 'system', subtype: 'init', session_id: SESSION, model: 'claude-opus-5-5', tools: [] },
  { type: 'assistant', session_id: SESSION, message: { content: [{ type: 'text', text: 'Done.' }] } },
  {
    type: 'result',
    subtype: 'success',
    is_error: false,
    session_id: SESSION,
    total_cost_usd: 0.01,
    usage: { input_tokens: 1, output_tokens: 1 },
  },
]

async function start(t, { runs, cliPath, handle, deps }) {
  const tuff = await fakeTuff({ runs, handle })
  const { runner, log } = runnerFor(tuff, { cliPath, deps })
  const ended = runner.start()
  t.after(async () => {
    await runner.shutdown()
    await tuff.close()
  })
  return { tuff, runner, log, ended }
}

test('drained while a run goes: no more work is taken, the run finishes as it would, then one goodbye and exit 0', async (t) => {
  const { tuff, runner, log, ended } = await start(t, {
    runs: [aRun(), aRun({ id: RUN_2 })],
    cliPath: slowStub(tmp(), { ms: 800, lines: LINES }),
  })
  await until(() => runner.runs.size === 1, 5000, 'the run')
  const claims = tuff.of('/api/runner/claim').length
  const at = Date.now()
  runner.drain()
  runner.drain()
  assert.equal(await ended, 0)
  const finishes = tuff.of(/\/finish$/)
  assert.equal(finishes.length, 1, 'one run finished, the one in hand')
  assert.ok(finishes[0].path.includes(RUN_ID))
  assert.equal(finishes[0].body.outcome, 'done', 'finished as it would have been, not stopped')
  assert.equal(tuff.of('/api/runner/claim').length, claims, 'no work claimed after the drain')
  assert.ok(!tuff.calls.some((c) => c.path.includes(RUN_2)), 'the next run was never taken')
  assert.ok(
    tuff.of('/api/runner/hello').some((c) => c.at > at && c.at < finishes[0].at),
    'the hellos went on while it waited, so Stop and messages still reach the run',
  )
  const byes = tuff.of('/api/runner/bye')
  assert.equal(byes.length, 1)
  assert.ok(byes[0].at >= finishes[0].at, 'the goodbye after the finish')
  assert.ok(log.some((l) => l.startsWith('Taking no more work')))
})

test('drained with nothing in hand, it says goodbye and exits at once', async (t) => {
  const { tuff, runner, ended } = await start(t, { runs: [], cliPath: stub(tmp(), 'claude') })
  await until(() => tuff.of('/api/runner/claim').length, 5000, 'a claim')
  const at = Date.now()
  runner.drain()
  assert.equal(await ended, 0)
  assert.ok(Date.now() - at < 1500, `exited in ${Date.now() - at} ms`)
  assert.equal(tuff.of('/api/runner/bye').length, 1)
  assert.equal(tuff.of(/\/finish$/).length, 0)
})

test('stopped because the settings changed: the run finishes as stopped, with a step saying so before the finish', async (t) => {
  const dir = tmp()
  const record = join(dir, 'record.jsonl')
  const { tuff, runner, ended } = await start(t, {
    runs: [aRun()],
    cliPath: stub(dir, 'claude', { lines: [LINES[0]], sleep: true, record }),
  })
  await until(() => records(record).length, 5000, 'the process')
  runner.shutdown(SETTINGS_CHANGED)
  assert.equal(await ended, 0)
  const finish = tuff.of(/\/finish$/)
  assert.equal(finish.length, 1)
  assert.equal(finish[0].body.outcome, 'stopped')
  const said = tuff.of(/\/steps$/).find((c) => c.body.steps.some((s) => s.title === SETTINGS_CHANGED))
  assert.ok(said, 'the step reached Tuff')
  assert.ok(said.at <= finish[0].at, 'before the finish')
  assert.equal(SETTINGS_CHANGED, 'Stopped: the agent settings changed')
  assert.ok(!alive(records(record)[0].pid))
})

test('a plain shutdown says no reason of its own', async (t) => {
  const dir = tmp()
  const record = join(dir, 'record.jsonl')
  const { tuff, runner, ended } = await start(t, {
    runs: [aRun()],
    cliPath: stub(dir, 'claude', { lines: [LINES[0]], sleep: true, record }),
  })
  await until(() => records(record).length, 5000, 'the process')
  runner.shutdown()
  assert.equal(await ended, 0)
  assert.equal(tuff.of(/\/finish$/)[0].body.outcome, 'stopped')
  assert.ok(!tuff.of(/\/steps$/).some((c) => c.body.steps.some((s) => s.title === SETTINGS_CHANGED)))
})

/*
 * Nothing starts once the way out has begun: a run handed over
 * and not started goes back to Tuff's queue, before the goodbye.
 */

const takesBack = (path) => (/\/back$/.test(path) ? { status: 200, body: { became: 'queued' } } : null)

/** A login shell that answers the search for the CLIs, and then keeps the run waiting for as long as the test does. */
function slowShell() {
  let asked
  const waiting = new Promise((r) => {
    asked = r
  })
  let hold = false
  return {
    waiting,
    hold: () => {
      hold = true
    },
    shell: async () => {
      if (!hold) return null
      asked()
      return new Promise(() => {})
    },
  }
}

for (const way of ['shutdown', 'drain']) {
  test(`${way} while a run waits for the login shell: it never starts, goes back once, and the exit does not wait for the shell`, async (t) => {
    const dir = tmp()
    const record = join(dir, 'record.jsonl')
    const slow = slowShell()
    const { tuff, runner, ended } = await start(t, {
      runs: [aRun(), aRun({ id: RUN_2 })],
      cliPath: stub(dir, 'claude', { lines: LINES, record }),
      /* The search is over by the first claim: from here the shell keeps whoever asks waiting. */
      handle: (path) => {
        if (path === '/api/runner/claim') slow.hold()
        return takesBack(path)
      },
      deps: { shell: slow.shell },
    })
    await slow.waiting
    runner[way]()
    assert.equal(await ended, 0)
    assert.equal(records(record).length, 0, 'no process was started')
    assert.equal(runner.runs.size, 0)
    const backs = tuff.of(/\/back$/)
    assert.deepEqual(
      backs.map((c) => c.path),
      [`/api/runner/runs/${RUN_ID}/back`],
    )
    assert.equal(tuff.of(/\/finish$/).length, 0)
    assert.ok(tuff.of('/api/runner/bye')[0].at >= backs[0].at, 'the goodbye after it')
    assert.ok(!tuff.calls.some((c) => c.path.includes(RUN_2)), 'and no other was claimed')
  })

  test(`${way} as a claim is answered: the run goes back and never starts`, async (t) => {
    const dir = tmp()
    const record = join(dir, 'record.jsonl')
    let answer
    const answered = new Promise((r) => {
      answer = r
    })
    let given = false
    const { tuff, runner, ended } = await start(t, {
      runs: [],
      cliPath: stub(dir, 'claude', { lines: LINES, record }),
      handle: async (path) => {
        if (path !== '/api/runner/claim' || given) return takesBack(path)
        given = true
        await answered
        return { status: 200, body: { run: aRun() } }
      },
      /* The whole answer was here before the abort: the abort cuts nothing. */
      deps: { fetch: (url, init) => fetch(url, url.endsWith('/claim') ? { ...init, signal: undefined } : init) },
    })
    await until(() => tuff.of('/api/runner/claim').length, 5000, 'a claim')
    runner[way]()
    answer()
    assert.equal(await ended, 0)
    assert.equal(records(record).length, 0, 'no process was started')
    assert.equal(tuff.of(/\/back$/).length, 1)
    assert.ok(tuff.of('/api/runner/bye')[0].at >= tuff.of(/\/back$/)[0].at, 'the goodbye after it')
  })
}

test('a Tuff from before `back`: the run is finished as stopped rather than left going', async (t) => {
  const dir = tmp()
  const record = join(dir, 'record.jsonl')
  const slow = slowShell()
  const { tuff, runner, ended } = await start(t, {
    runs: [aRun()],
    cliPath: stub(dir, 'claude', { lines: LINES, record }),
    handle: (path) => {
      if (path === '/api/runner/claim') slow.hold()
      return null
    },
    deps: { shell: slow.shell },
  })
  await slow.waiting
  runner.shutdown()
  assert.equal(await ended, 0)
  assert.equal(records(record).length, 0)
  assert.deepEqual(
    tuff.of(/\/finish$/).map((c) => c.body),
    [{ outcome: 'stopped' }],
  )
})

test('a `back` that fails is not asked again: it may have been taken by somebody else since', async (t) => {
  const slow = slowShell()
  const { tuff, runner, ended } = await start(t, {
    runs: [aRun()],
    cliPath: stub(tmp(), 'claude', { lines: LINES }),
    handle: (path) => {
      if (path === '/api/runner/claim') slow.hold()
      return /\/back$/.test(path) ? { status: 502, body: {} } : null
    },
    deps: { shell: slow.shell },
  })
  await slow.waiting
  runner.shutdown()
  assert.equal(await ended, 0)
  assert.equal(tuff.of(/\/back$/).length, 1)
  assert.equal(tuff.of(/\/finish$/).length, 0)
})

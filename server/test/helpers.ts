import { RIGHTS_ON_JOINING } from '@tracker/shared-schema'
import { v7 as uuidv7 } from 'uuid'
import postgres from 'postgres'
import { asAuth, asAuthEverywhere, asWorker, withActor, withActorEverywhere, withoutActor, closeDb as closeAppDb } from '../src/db.js'
import { registerUser } from '../src/auth/flows.js'
import { authenticate, type AuthContext } from '../src/auth/context.js'
import { issueAccessToken } from '../src/auth/tokens.js'
import type { Role } from '@tracker/shared-schema'
import { edition } from '../src/edition.js'
import { outbox } from '../src/mail.js'
import { LETTERS, lettersSettled } from '../src/letters.js'

/*
 * The core's rules, in either tree. In the public repository `edition.ts`
 * is the community edition, whose server is claimed by one owner and then
 * closed to sign-up — and every test here signs somebody up. Here it is
 * the service's, which never had the switch on. So it is off for the
 * tests in both, and `instance.test.ts`, which is about that switch, turns
 * the community edition on itself, on a database of its own.
 */
edition.instance = false

/*
 * The tests ask their questions of the actor, not of a session: most of them
 * are about what row-level security lets one person see, and several make two
 * workspaces on purpose. So `withActor` here is the unbounded one, and a test
 * that is about the session's workspace says so with `inWorkspace`.
 */
export { withActorEverywhere as withActor, withoutActor, asWorker, uuidv7 }

/*
 * The sign-in role's connection (migration 308),
 * for a fixture that calls a definer only it may run — a ticket made by
 * hand, a factor turned on without the screens. `asAuthEverywhere` is the
 * unbounded one, as `withActor` is above.
 */
export { asAuth, asAuthEverywhere }

/*
 * The tables' owner, for the fixtures the application may not write: a
 * membership of any role, for anybody. The application role adds only a
 * plain member, as somebody already inside, under their own name
 * (migration 228) — which is what an import does and nothing a test needs
 * to put a person in place. Opened when first asked for.
 */
let tableOwner: postgres.Sql | null = null
export const asTableOwner = (): postgres.Sql => (tableOwner ??= postgres(process.env.DATABASE_URL!, { max: 2, onnotice: () => {} }))

/*
 * A queue the whole database shares, worked by one test file at a time.
 *
 * GitHub's events wait in one table for every workspace, and the worker's
 * claim takes whatever is waiting, whoever put it there — rightly, since
 * in production there is one worker. Test files run side by side, though,
 * and each applied the queue itself: one file's call took the other's
 * event, and the other, finding nothing left to claim, read its task
 * before the first had finished applying it — four failed-deploy notes
 * of five, a title not yet renamed. Under one lock, whatever is
 * claimed is applied before anybody else may claim or look, so an event
 * is done by the time the file that sent it holds the lock, whoever
 * applied it.
 */
export async function alone<T>(queue: string, work: () => Promise<T>): Promise<T> {
  return asTableOwner().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${`test-queue:${queue}`}, 0))`
    return work()
  }) as Promise<T>
}

/**
 * The same, for a whole file: held from the call until the answer is called,
 * in the file's `after`. For the imports: the claim takes any running import
 * in the database, and a file that took another's ran it against its own
 * stand-in for the product, ended it, and the other's next page was
 * `forbidden`. `pnpm worker` on the same database takes them too,
 * so it is stopped for the server's tests, as `pnpm check` does.
 */
export async function aloneFrom(queue: string): Promise<() => Promise<void>> {
  const db = postgres(process.env.DATABASE_URL!, { max: 1, idle_timeout: 0, onnotice: () => {} })
  await db`select pg_advisory_lock(hashtextextended(${`test-queue:${queue}`}, 0))`
  return () => db.end()
}

type Held = AsyncDisposable & {
  waitedOnBy: (n: number) => Promise<void>
  /** More of its work, once somebody waits on it: the second half of two that cross. */
  and: (work: (tx: postgres.Sql) => Promise<unknown>) => Promise<unknown>
  commit: () => Promise<void>
}

/**
 * Work of the tables' owner in a transaction not yet committed, so what it
 * writes is not seen, whoever needs the same row waits, and is refused when
 * it commits. A clash made certain — `waitedOnBy` returns once
 * that many wait on it, or on somebody who does.
 *
 * Held with `await using`: let go when the test leaves the block, by an
 * assertion too, or whoever waits on it would wait for ever.
 */
export async function held(work: (tx: postgres.Sql) => Promise<unknown>): Promise<Held> {
  /* Two connections: one holds, one watches who waits on it. Its own, so
     that letting go closes both, whatever became of the file's others. */
  const db = postgres(process.env.DATABASE_URL!, { max: 2, onnotice: () => {} })
  const tx = await db.reserve()
  let open = true
  const end = async (how: 'commit' | 'rollback') => {
    if (!open) return
    open = false
    await tx.unsafe(how)
    tx.release()
    await db.end()
  }
  try {
    await tx`begin`
    await work(tx)
    const [me] = await tx<{ pid: number }[]>`select pg_backend_pid() as pid`
    return {
      waitedOnBy: async (n) => {
        for (let i = 0; i < 500 && open; i++) {
          const [r] = await db<{ n: number }[]>`
            with recursive a as materialized (
              select pid, pg_blocking_pids(pid) as by from pg_stat_activity where datname = current_database()
            ), waiting as (
              select pid from a where ${me!.pid}::int = any(by)
              union select a.pid from a join waiting w on w.pid = any(a.by)
            ) select count(*)::int as n from waiting`
          if (r!.n >= n) return
          await new Promise((done) => setTimeout(done, 20))
        }
        throw new Error(`fewer than ${n} waited`)
      },
      and: (more) => more(tx),
      commit: () => end('commit'),
      [Symbol.asyncDispose]: () => end('rollback'),
    }
  } catch (e) {
    await end('rollback')
    throw e
  }
}

/**
 * The clock of tasks that run at a time, one test at a time. It is the
 * whole database's, as the queue above: `scheduleDue()` takes whatever is
 * due and holds it while it wakes the agents, so with two files at it one
 * test's call finds its own task in the other's hands and nothing to take.
 * Taken first in a test that turns it, and let go when the test ends.
 */
export const theClock = (): Promise<Held> => held((tx) => tx`select pg_advisory_xact_lock(${CLOCK})`)
const CLOCK = 48_379_201

/** A workspace's address somebody else is taking this instant — `held`. */
export const heldAddress = (slug: string): Promise<Held> =>
  held((tx) => tx`insert into workspace (id, name, slug) values (${uuidv7()}, ${slug}, ${slug.toLowerCase()})`)

export async function closeDb(): Promise<void> {
  if (tableOwner) await tableOwner.end()
  tableOwner = null
  await closeAppDb()
}
export const inWorkspace = withActor

/** Unique from a uuid, not from the clock: test files run in parallel. */
export function stamp(): string {
  return uuidv7().replace(/-/g, '').slice(0, 16)
}

export async function makeOwner(): Promise<{
  ctx: AuthContext
  workspaceId: string
  /** The bearer itself, for the tests that go through HTTP rather than round it. */
  token: string
}> {
  const s = stamp()
  const session = await registerUser({
    email: `owner${s}@example.com`,
    password: 'correct-horse-battery-staple',
    name: `Owner ${s.slice(0, 4)}`,
    workspace_name: `WS ${s.slice(0, 4)}`,
    workspace_slug: `ws-${s}`,
  })
  /*
   * On a plan with room in it.
   *
   * A registered workspace is `solo`, which holds two — right for somebody
   * signing up and wrong for a fixture, because most of these tests put
   * three or four people in a workspace and would spend their time being
   * refused by a ceiling they are not about. A test that is *about* the
   * ceiling sets its own plan.
   */
  await withActorEverywhere(session.actor_id, (tx) => tx`update workspace set plan = 'team' where id = ${session.workspace_id}`)
  /* Asked after, so the context says the plan it is on. */
  const ctx = await authenticate(`Bearer ${session.access_token}`)
  if (!ctx) throw new Error('the owner did not authenticate')
  return { ctx, workspaceId: session.workspace_id, token: session.access_token }
}

/** Somebody else in the same workspace, with a role and a project list. */
export async function addPerson(
  owner: AuthContext,
  workspaceId: string,
  role: Role,
  projectIds: string[] = [],
  /** What they hold on those projects. */
  rights: readonly string[] = [...RIGHTS_ON_JOINING],
): Promise<AuthContext> {
  const actorId = uuidv7()
  await withoutActor(async (tx) => {
    await tx`insert into actor (id, name) values (${actorId}, ${role})`
  })
  await asTableOwner()`
    insert into membership (id, workspace_id, actor_id, role, joined_at)
    values (${uuidv7()}, ${workspaceId}, ${actorId}, ${role}::role_kind, now())`
  await withActorEverywhere(owner.actorId, async (tx) => {
    for (const p of projectIds) {
      await tx`
        insert into project_member (id, workspace_id, project_id, actor_id, added_by, rights)
        values (${uuidv7()}, ${workspaceId}, ${p}, ${actorId}, ${owner.actorId}, ${rights})`
    }
  })
  const { DEFAULT_SETTINGS } = await import('@tracker/shared-schema')
  return {
    actorId,
    workspaceId,
    role,
    settings: DEFAULT_SETTINGS,
    rights: Object.fromEntries(projectIds.map((p) => [p, [...rights]])),
    mayCreateProjects: null,
    mayCreateChannels: true,
    maySeeMembers: null,
    mayInvitePeople: null,
    maySeeReports: null,
    mayConnectAgents: false,
    agent: false,
    operator: false,
    instanceOwner: false,
    plan: 'solo',
    viaMcp: false,
    tokenProjectIds: [],
  }
}

/**
 * A bearer for somebody `addPerson` made.
 *
 * `makeOwner` gets one from registering; everybody else exists only as an
 * actor row, so a test that has to go through HTTP as them — because the
 * thing being tested is what the endpoint refuses — had no way to.
 */
export function bearerFor(actorId: string, workspaceId: string): Promise<string> {
  return issueAccessToken({ sub: actorId, workspace_id: workspaceId })
}

/** Somebody who runs those projects — holds every permission on them. */
export function addManager(owner: AuthContext, workspaceId: string, projectIds: string[]): Promise<AuthContext> {
  return addPerson(owner, workspaceId, 'member', projectIds, [
    'task.create',
    'task.delete',
    'channel.create',
    'channel.delete',
    'edit.any',
    'manage',
  ])
}

/**
 * A project that lets a task have several people on it — off for a new one,
 * For the tests whose fixture gives a task
 * two people and are about something else.
 */
export async function severalOn(projectId: string, on = true): Promise<void> {
  await asTableOwner()`update project set several_assignees = ${on} where id = ${projectId}`
}

export async function makeProject(ctx: AuthContext, workspaceId: string, name: string): Promise<string> {
  const id = uuidv7()
  await withActorEverywhere(ctx.actorId, async (tx) => {
    await tx`
      insert into project (id, workspace_id, name) values (${id}, ${workspaceId}, ${name})`
    await tx`
      insert into project_member (id, workspace_id, project_id, actor_id, added_by)
      values (${uuidv7()}, ${workspaceId}, ${id}, ${ctx.actorId}, ${ctx.actorId})`
  })
  return id
}

/* Begun at once here: the second it may wait is for whoever measures. */
LETTERS.wait = 0

/**
 * A request, and with it the letters it left to be written after its answer:
 * signing up, a change of address, an open link.
 */
export async function withLetters<T>(asked: T | Promise<T>): Promise<T> {
  const r = await asked
  await lettersSettled()
  return r
}

/** An invitation's link in the last letter to an address. */
export function inviteLinkTo(email: string): string | undefined {
  const text = outbox.filter((m) => m.to.toLowerCase() === email.toLowerCase()).at(-1)?.text ?? ''
  const found = /\/invite\/(\S+)/.exec(text)?.[1]
  return found && decodeURIComponent(found)
}

/**
 * Joining by an open link, as a person does:
 * the page asks for an email, the letter to
 * it carries an invitation of its own, and that one is accepted.
 */
export async function joinByLink(
  link: string,
  who: { name: string; email: string; password: string },
): Promise<{ status: number; body: Record<string, any> }> {
  const { app } = await import('../src/http/routes.js')
  const accept = async (token: string, body: unknown) => {
    const r = await withLetters(
      app.request(`/auth/invite/${encodeURIComponent(token)}/accept`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    )
    return { status: r.status, body: (await r.json()) as Record<string, any> }
  }
  const asked = await accept(link, { email: who.email })
  if (asked.status !== 202) return asked
  const own = inviteLinkTo(who.email)
  if (!own) throw new Error(`no invitation was mailed to ${who.email}`)
  return accept(own, who)
}

/**
 * As on a server of one's own that sends no mail (`handsOver`): there an open
 * link still makes the account at once, for an address nobody proved. The
 * tests about such an account, and what becomes of it, make theirs so; there
 * are some from before open links asked for the proof.
 */
export async function withNoMail<T>(ask: () => T | Promise<T>): Promise<T> {
  const was = edition.instance
  edition.instance = true
  try {
    return await ask()
  } finally {
    edition.instance = was
  }
}

/**
 * The letter with a new password's link, once it is there: it is written
 * after `/auth/password/forgot` has answered, whatever the address
 * (3). `nth` for an address asked for more than once.
 */
export async function resetSent(email: string, nth = 1): Promise<void> {
  const { outbox } = await import('../src/mail.js')
  for (let i = 0; i < 250; i++) {
    if (outbox.filter((m) => m.to === email && /\/reset\//.test(m.text ?? '')).length >= nth) return
    await new Promise((r) => setTimeout(r, 20))
  }
  throw new Error('no reset letter came')
}

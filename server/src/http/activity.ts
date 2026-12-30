import { v7 as uuidv7 } from 'uuid'
import type { Tx } from '../db.js'
import { originOf, type AuthContext } from '../auth/context.js'
import { emitAll } from '../webhooks.js'
import { publishAll } from '../realtime.js'

/** What a project's Slack channel hears of. */
const SLACK_NEWS = new Set(['task.create', 'task.update', 'task.comment', 'post.create'])

/** What one line of the log is about. */
type About = {
  projectId?: string | null
  objectType?: string | null
  objectId?: string | null
  meta?: Record<string, unknown>
  /*
   * A line for the feed, and nothing sent out — not even to the screens.
   * A task copied is one event with two lines — on the copy and on the
   * original — and GitHub, Slack and the webhooks hear it once, from the
   * copy.
   */
  feedOnly?: boolean
}

/**
 * The activity log is immutable and names the author of every action,
 * including the ones that arrived through a tool.
 *
 * `origin` is taken from the context, which took it from the token — not from
 * anything the caller sends. A person must be able to tell their own action
 * from their tool's, and a tool must not be able to pretend otherwise.
 */
export async function record(tx: Tx, ctx: AuthContext, action: string, about: About = {}): Promise<void> {
  await recordAll(tx, ctx, action, [about])
}

/**
 * The same of several things one press changed, a line each and in their
 * order — written in one statement a table rather than several statements a
 * thing, so rows a transaction holds are held for as long as one takes.
 * `record` is this with one, so there is one rule for who hears of what.
 */
export async function recordAll(tx: Tx, ctx: AuthContext, action: string, abouts: readonly About[]): Promise<void> {
  if (!abouts.length) return
  const lines: { id: string; about: About; kept: boolean; feedOnly: boolean }[] = []
  for (const about of abouts) {
    /*
     * A file the project does not have — a document still its author's or
     * its chosen people's — gets its line, which the feed's own policy shows
     * only to whoever may read the file, and is told to nothing else: not
     * the project's socket, not its webhooks.
     */
    let feedOnly = about.feedOnly === true
    /* And the line itself its actor's for good: publishing a document later
       does not show what was done in it while it was kept (migration 285). */
    let kept = false
    if (about.objectType === 'file' && about.objectId) {
      /* Its own answer, or that of the document holding it — asked of the
         row, not under the asker's policies (`file_apart`, migration 284). */
      const [f] = await tx<{ apart: boolean }[]>`select file_apart(${about.objectId}) as apart`
      kept = f?.apart === true
      feedOnly = feedOnly || kept
    }
    /* And an announcement still its author's draft: its handlers write no
       line while it is one, and one written anyway is its actor's alone and
       sent nowhere (`post_apart`, migration 320). */
    if (about.objectType === 'post' && about.objectId) {
      const [p] = await tx<{ apart: boolean }[]>`select post_apart(${about.objectId}) as apart`
      kept = kept || p?.apart === true
      feedOnly = feedOnly || kept
    }
    lines.push({ id: uuidv7(), about, kept, feedOnly })
  }
  await tx`
    insert into activity_event
      (id, workspace_id, project_id, actor_id, action, object_type, object_id, origin, meta, kept)
    select x.id, ${ctx.workspaceId}, x.project_id, ${ctx.actorId}, ${action}, x.object_type, x.object_id,
           ${originOf(ctx)}::origin_kind, x.meta, x.kept
    from jsonb_to_recordset(${tx.json(
      lines.map((l) => ({
        id: l.id,
        project_id: l.about.projectId ?? null,
        object_type: l.about.objectType ?? null,
        object_id: l.about.objectId ?? null,
        meta: l.about.meta ?? {},
        kept: l.kept,
      })) as never,
    )}) as x(id uuid, project_id uuid, object_type object_kind, object_id uuid, meta jsonb, kept boolean)`

  /*
   * And owed to GitHub, when the task's project syncs its issues.
   * Here because every change to a task and to what
   * is said on it passes through here, in the same transaction; a change
   * GitHub itself caused is not sent back to it.
   */
  const owed = ctx.viaGithub
    ? []
    : lines.filter((l) => l.about.objectType === 'task' && l.about.projectId && l.about.objectId && !l.feedOnly)
  if (owed.length) {
    const kind = action === 'task.delete' ? 'gone' : 'task'
    await tx`
      insert into github_out (id, workspace_id, project_id, kind, object_id, actor_id)
      select x.id, ${ctx.workspaceId}, x.project_id, ${kind}, x.object_id, ${ctx.actorId}
      from unnest(${owed.map(() => uuidv7())}::uuid[], ${owed.map((l) => l.about.projectId!)}::uuid[],
                  ${owed.map((l) => l.about.objectId!)}::uuid[]) as x(id, project_id, object_id)
      /* Once, however many repositories the project has: which one it goes
         to is the worker's to decide (github_task_link). */
      where exists (select 1 from github_link g where g.project_id = x.project_id and g.issues and g.deleted_at is null)`
  }

  /*
   * And owed to the project's Slack channel, when it has one.
   * What is news is decided beside the rows, in
   * `slack_queue`; an import's thousand tasks are not.
   */
  for (const { about, feedOnly } of lines) {
    if (
      /* Nor what GitHub did here: it is done as whoever linked the
         repository, and a stranger's comment on a public one would be
         posted under their name. */
      about.projectId &&
      about.objectId &&
      !ctx.viaImport &&
      !ctx.viaGithub &&
      !feedOnly &&
      SLACK_NEWS.has(action) &&
      (action !== 'task.update' || about.meta?.finished === true || about.meta?.moved_to !== undefined)
    ) {
      await tx`select slack_queue(${action}, ${about.projectId}, ${about.objectId}, ${ctx.actorId})`
    }
  }

  // Webhooks fire from the same call that writes the feed, in the same
  // transaction. An event that reaches a receiver for something the feed never
  // recorded, or the other way round, is the kind of disagreement nobody can
  // debug afterwards.
  const out = lines.filter((l) => !l.feedOnly).map((l) => l.about)
  if (!out.length) return
  await emitAll(
    tx,
    ctx.workspaceId,
    action,
    out.map((about) => ({
      project_id: about.projectId ?? null,
      object_type: about.objectType ?? null,
      object_id: about.objectId ?? null,
      actor_id: ctx.actorId,
      origin: originOf(ctx),
      ...(about.meta ?? {}),
    })),
  )

  /*
   * Everyone looking at the project hears that it changed.
   *
   * Published here rather than in each handler, because every mutation
   * already comes through this call — a handler that forgot to publish would
   * be a screen that goes stale for one kind of change and not the others,
   * and nobody would find out until two people were on it at once.
   *
   * The fact travels, not the row: a client that hears "something happened"
   * fetches through the endpoint it would have used anyway, so there is one
   * path into the data rather than two that can drift apart.
   */
  /* Not a feed-only line: the copy's own event already told the screens,
     and this one would tell the original's watchers that a copy exists
     somewhere they may not be able to see. */
  await publishAll(
    tx,
    out
      .filter((about) => about.projectId)
      .map((about) => ({
        topic: `project:${about.projectId}`,
        kind: action,
        payload: {
          object_type: about.objectType ?? null,
          object_id: about.objectId ?? null,
          actor_id: ctx.actorId,
          /* The tab that did it, so that tab alone can ignore the echo. The
             same person's other device has a different one and refetches. */
          tab: ctx.tab ?? null,
        },
      })),
  )
}

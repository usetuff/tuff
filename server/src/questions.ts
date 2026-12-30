import { v7 as uuidv7 } from 'uuid'
import { z } from 'zod'
import type { Tx } from './db.js'
import { allowIn, type AuthContext } from './auth/context.js'
import { LINES, doer, notify } from './notify.js'
import { publishTo } from './realtime.js'
import { languageOf, say, type Tongue } from './words.js'

/**
 * A question with choices. A comment on a
 * task that starts a thread, carrying two to four choices and who it is
 * asked of; answered once, by a person's press.
 */
export type Choice = { label: string; recommended?: boolean | undefined }

/**
 * Who a question on this task is asked of: the people named, or the people
 * it is given to, or — given to nobody but agents — whoever connected the
 * agent asking. Never an agent, never the asker, and never somebody who
 * cannot read the task (`may_read`, the read policies' own answer).
 */
export async function whoIsAsked(tx: Tx, ctx: AuthContext, taskId: string, named: readonly string[] | null): Promise<string[]> {
  const sift = async (ids: readonly string[]) => {
    if (!ids.length) return []
    const rows = await tx<{ id: string }[]>`
      select distinct x as id from unnest(${ids as string[]}::uuid[]) x
      where x <> ${ctx.actorId}
        and not exists (select 1 from agent g where g.actor_id = x)
        and may_read(x, 'task'::object_kind, ${taskId})`
    return rows.map((r) => r.id)
  }
  if (named?.length) return sift(named)
  const [t] = await tx<{ ids: string[] | null }[]>`select assignee_ids as ids from task where id = ${taskId} and deleted_at is null`
  const given = await sift(t?.ids ?? [])
  if (given.length) return given
  const [mine] = await tx<{ created_by: string }[]>`select created_by from agent where actor_id = ${ctx.actorId} and deleted_at is null`
  return sift(mine ? [mine.created_by] : [])
}

/**
 * Writes the question and tells the people asked — the comment's own
 * subscription, notes and feed line are the caller's (`addComment`), which
 * already writes them for every comment. Answers the note's parts.
 */
export async function askedNote(tx: Tx, ctx: AuthContext, taskId: string, body: unknown, asked: string[]): Promise<void> {
  const who = await doer(tx, ctx.actorId)
  await notify(tx, ctx, {
    objectType: 'task',
    objectId: taskId,
    body,
    what: (l) => LINES(l).asked(who(l)),
    whatFor: { asked: (l) => LINES(l).askedYou(who(l)) },
    also: { ids: asked, reason: 'asked' },
    kind: 'asked',
  })
}

/**
 * An approval's own fields on a comment read as `c` — `approval`, null for
 * any other comment: its kind, what, ref; whether a standing approval
 * answered it and whose; when a run used it; and whether the reader
 * connected the agent that asks, which with `approval.answer` on the
 * project says whether the buttons are theirs.
 */
export const approvalColumn = (tx: Tx) => tx`
  case when c.approval_kind is null then null else jsonb_build_object(
    'kind', c.approval_kind, 'what', c.approval_what, 'ref', c.approval_ref,
    'standing', c.approval_allow is not null,
    'standing_by_name', allow_made(c.approval_allow) ->> 'by_name',
    'standing_at', allow_made(c.approval_allow) ->> 'at',
    'used_at', c.approval_used_at,
    'mine', exists (select 1 from agent g where g.actor_id = c.author_id and g.created_by = current_actor() and g.deleted_at is null)
  ) end as approval`

/**
 * Whether the reader may answer a question on `c` in words — "When none of
 * them fits" in the agent questions spec: only somebody the agent
 * that asks takes work from, since the
 * words reach it as work does. Null on a comment that is not a question,
 * and on an approval, which is never answered in words.
 */
export const answerTextColumn = (tx: Tx) => tx`
  case when c.choices is not null and c.approval_kind is null
       then agent_takes_from(c.author_id, current_actor()) end as can_answer_text`

/**
 * The words of an answer, as they are kept: control characters but the
 * line break, zero-width characters and direction overrides taken out —
 * a NUL would not be stored, and the rest hide what the words say from the
 * person reading them. Then trimmed.
 */
export const answerWords = (s: string): string =>
  s.replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, '').trim()

/**
 * What a trial's answer and an approval's line may not carry: control
 * characters but line breaks and tabs; every invisible format character
 * (`\p{Cf}`: zero-width ones, direction marks and overrides, the soft
 * hyphen, the byte-order mark); the tag characters, which spell hidden
 * words; and the variation selectors. An emoji stays, drawn without its
 * selector; a trial's answer keeps the zero-width joiner too (`keptJoiner`
 * in `http/runner.ts`), so a joined emoji is not split there.
 */
export const HIDDEN =
  /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u2028\u2029\p{Cf}\u{e0000}-\u{e007f}\ufe00-\ufe0f\u{e0100}-\u{e01ef}]/gu

/**
 * What an approval says, as it is kept: `answerWords`, on one line. An
 * override would show the person another line than the one the run is
 * given, and a line break push the end of it out of sight.
 */
export const oneLine = (s: string): string =>
  answerWords(s.replace(/[\t\n\v\f\r\u0085\u2028\u2029]+/g, ' '))
    .replace(HIDDEN, '')
    .replace(/ {2,}/g, ' ')
    .trim()

/**
 * Who an approval is asked of: the person
 * who connected the agent, and whoever holds `manage` on the project, each
 * only if they can read the task; at most ten. With nobody left, the
 * workspace's owner. Never an agent.
 */
export async function whoMayApprove(tx: Tx, ctx: AuthContext, taskId: string, projectId: string): Promise<string[]> {
  const rows = await tx<{ id: string }[]>`
    select x.id from (
      select g.created_by as id, 0 as o from agent g where g.actor_id = ${ctx.actorId} and g.deleted_at is null
      union all
      select pm.actor_id, 1 from project_member pm
       where pm.project_id = ${projectId} and pm.deleted_at is null and 'manage' = any (pm.rights)
    ) x
    where x.id <> ${ctx.actorId}
      and not exists (select 1 from agent g where g.actor_id = x.id)
      and may_read(x.id, 'task'::object_kind, ${taskId})
    group by x.id
    order by min(x.o), x.id
    limit 10`
  if (rows.length) return rows.map((r) => r.id)
  const owners = await tx<{ id: string }[]>`
    select m.actor_id as id from membership m
     where m.workspace_id = ${ctx.workspaceId} and m.role = 'owner' and m.deleted_at is null and m.joined_at is not null
       and may_read(m.actor_id, 'task'::object_kind, ${taskId})
     limit 10`
  return owners.map((r) => r.id)
}

/**
 * What an approval of this kind lets the agent do, in the server's own
 * words: a fixed line for the kinds the runner holds, the key itself for
 * any other — never the agent's `what`.
 */
export const kindSaid = (kind: string, l: Tongue): string =>
  kind === 'git.push'
    ? LINES(l).approvalGitPush
    : kind === 'branch.delete'
      ? LINES(l).approvalBranchDelete
      : kind === 'github.merge'
        ? LINES(l).approvalGithubMerge
        : kind

/**
 * The note for an approval: what kind it is, in the server's words — never
 * the line the agent wrote, which a push would put on a lock screen.
 */
export async function askedApprovalNote(
  tx: Tx,
  ctx: AuthContext,
  taskId: string,
  body: unknown,
  asked: string[],
  kind: string,
): Promise<void> {
  const who = await doer(tx, ctx.actorId)
  await notify(tx, ctx, {
    objectType: 'task',
    objectId: taskId,
    body,
    what: (l) => LINES(l).askedApproval(who(l), kindSaid(kind, l)),
    whatFor: { asked: (l) => LINES(l).asksYouToApprove(who(l), kindSaid(kind, l)) },
    also: { ids: asked, reason: 'asked' },
    kind: 'asked',
  })
}

const CHAIN = (l: Tongue) =>
  say(
    {
      said: [
        'Agents handed this task back and forth 3 times in a row, so I stopped here. Take a look.',
        'Des agents se sont passé cette tâche 3 fois de suite, je me suis donc arrêté ici. Jetez-y un œil.',
        'Agentes passaram esta tarefa de um para o outro 3 vezes seguidas, então parei aqui. Dê uma olhada.',
      ],
      /* A pipeline of lists going round. */
      passes: [
        'Agents passed this task between lists 8 times without anybody stepping in, so I stopped here. Take a look.',
        'Des agents se sont passé cette tâche d’une liste à l’autre 8 fois sans que personne n’intervienne, je me suis donc arrêté ici. Jetez-y un œil.',
        'Agentes moveram esta tarefa entre listas 8 vezes sem que ninguém interviesse, então parei aqui. Dê uma olhada.',
      ],
      goOn: ['Let them go on', 'Les laisser continuer', 'Deixar continuar'],
      mine: ['I’ll take it from here', 'Je m’en occupe', 'Eu assumo daqui'],
    },
    l,
  )

/**
 * The chain of agents stopped on a task:
 * a question, in the name of the
 * agent whose hand-off was stopped, to the task's people and whoever
 * connected the agents. Not a second one while a question is still open
 * on the task. Pressing either answer is a person's act on the task, which
 * starts the chain again.
 */
export async function askAboutChain(
  tx: Tx,
  ctx: AuthContext,
  taskId: string,
  connectors: string[],
  why: 'chain' | 'passes' = 'chain',
): Promise<void> {
  /* The chain's own question, still open on this task or from this agent
     anywhere: the people have it already. Any other open question is not
     this one, and does not stand in for it. */
  const [open] = await tx`
    select 1 from comment where stops_chain and answered_at is null and closed_at is null and deleted_at is null
      and ((object_type = 'task' and object_id = ${taskId}) or author_id = ${ctx.actorId})
    limit 1`
  if (open) return
  const [t] = await tx<{ project_id: string; ids: string[] | null }[]>`
    select project_id, assignee_ids as ids from task where id = ${taskId} and deleted_at is null`
  if (!t) return
  const candidates = [...(t.ids ?? []), ...connectors]
  const asked = await whoIsAsked(tx, ctx, taskId, candidates.length ? candidates : null)
  if (!asked.length) return
  const W = CHAIN(await languageOf(tx, asked[0]!))
  const said = why === 'passes' ? W.passes : W.said
  const body = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: said }] }] }
  const choices: Choice[] = [{ label: W.goOn }, { label: W.mine }]
  /* Stopping passes, its Let them go on gives the task to its list's
     agent as the person's own move (`passOnAnswered`). */
  await tx`
    insert into comment (id, workspace_id, project_id, object_type, object_id, author_id, body, origin, choices, asked, stops_chain, stops_passes)
    values (${uuidv7()}, ${ctx.workspaceId}, ${t.project_id}, 'task', ${taskId}, ${ctx.actorId},
            ${tx.json(body as never)}, ${ctx.viaMcp ? 'mcp' : 'web'}::origin_kind,
            ${tx.json(choices as never)}, ${asked}::uuid[], true, ${why === 'passes'})`
  const who = await doer(tx, ctx.actorId)
  await notify(tx, ctx, {
    objectType: 'task',
    objectId: taskId,
    watchers: false,
    whatFor: { asked: (l) => LINES(l).askedYou(who(l)) },
    also: { ids: asked, reason: 'asked' },
    kind: 'asked',
  })
}

/** The choices an agent gives with its question. */
export const QuestionChoices = z
  .array(z.object({ label: z.string().trim().min(1).max(80), recommended: z.boolean().optional() }))
  .min(2)
  .max(4)

/* ------------------------------------------------------ in a conversation */

/** Those a question in a room waited on read their Needs you again: it is answered, closed or gone. */
export async function needsYouAgain(tx: Tx, ctx: AuthContext, room: string, asked: readonly string[]): Promise<void> {
  if (!asked.length) return
  await publishTo(
    tx,
    asked.map((x) => `actor:${x}`),
    'notification',
    { reason: 'asked', object_type: 'conversation', object_id: room, workspace_id: ctx.workspaceId },
  )
}

/** The room a question is asked in, as whoever is asked is worked out from it. */
export type AskedRoom = { id: string; project_id: string | null; channel: boolean; parentId: string | null }

/** Those of these people who can open the room now (`may_read_room`): never an agent, never the asker. */
async function siftRoom(tx: Tx, ctx: AuthContext, room: string, ids: readonly string[]): Promise<string[]> {
  if (!ids.length) return []
  const rows = await tx<{ id: string }[]>`
    select x as id from unnest(${ids as string[]}::uuid[]) with ordinality u(x, o)
    where x <> ${ctx.actorId}
      and not exists (select 1 from agent g where g.actor_id = x)
      and may_read_room(x, ${room})
    group by x order by min(o)
    limit 10`
  return rows.map((r) => r.id)
}

/**
 * Who a question in a conversation is asked of:
 * the people named; or in a direct or group chat, the
 * people in it; or in a channel, whoever last called the agent there, else
 * the thread's people, else whoever connected the agent. A channel's
 * everybody is asked nothing.
 */
export async function whoIsAskedInRoom(tx: Tx, ctx: AuthContext, room: AskedRoom, named: readonly string[] | null): Promise<string[]> {
  if (named?.length) return siftRoom(tx, ctx, room.id, named)
  if (!room.channel && !room.project_id) {
    const there = await tx<{ actor_id: string }[]>`select actor_id from room_people(${room.id}) order by actor_id`
    return siftRoom(
      tx,
      ctx,
      room.id,
      there.map((r) => r.actor_id),
    )
  }
  const called = await tx<{ by_id: string }[]>`
    select by_id from notification
    where actor_id = ${ctx.actorId} and object_type = 'conversation' and object_id = ${room.id}
      and reason = 'mentioned' and by_id is not null and created_at > now() - interval '7 days'
    order by created_at desc limit 1`
  const caller = await siftRoom(
    tx,
    ctx,
    room.id,
    called.map((r) => r.by_id),
  )
  if (caller.length) return caller
  if (room.parentId) {
    const thread = await tx<{ actor_id: string }[]>`select t.actor_id from thread_people(${room.parentId}) t(actor_id) order by 1`
    const people = await siftRoom(
      tx,
      ctx,
      room.id,
      thread.map((r) => r.actor_id),
    )
    if (people.length) return people
  }
  return siftRoom(tx, ctx, room.id, await connectorsOf(tx, [ctx.actorId]))
}

/**
 * Who an approval in a conversation is asked of — those who may answer it
 * and can open the room (`may_answer_in_room`): whoever connected the agent
 * and, in a project's room, whoever runs the project, or with nobody left
 * the workspace's owner; outside a project, whoever connected it and the
 * owner. At most ten.
 */
export async function whoMayApproveInRoom(tx: Tx, ctx: AuthContext, room: AskedRoom): Promise<string[]> {
  const connector = await connectorsOf(tx, [ctx.actorId])
  const owners = async () =>
    (
      await tx<{ id: string }[]>`
        select actor_id as id from membership
        where workspace_id = ${ctx.workspaceId} and role = 'owner' and deleted_at is null and joined_at is not null
        order by actor_id`
    ).map((r) => r.id)
  if (!room.project_id) return siftRoom(tx, ctx, room.id, [...connector, ...(await owners())])
  const run = await tx<{ id: string }[]>`
    select actor_id as id from project_member
    where project_id = ${room.project_id} and deleted_at is null and 'manage' = any (rights)
    order by actor_id`
  const asked = await siftRoom(tx, ctx, room.id, [...connector, ...run.map((r) => r.id)])
  return asked.length ? asked : siftRoom(tx, ctx, room.id, await owners())
}

/**
 * A question's own fields on a message read as `m` — the names a comment
 * carries them by, under one column (`questionSaid` spreads it), null on
 * any other message. `mine` says whether the reader connected the agent
 * that asks and `project_id` where: what `approval.answer` is asked with.
 */
export const questionColumn = (tx: Tx) => tx`
  case when m.choices is null or m.deleted_at is not null then null else jsonb_build_object(
    'choices', m.choices, 'asked', m.asked, 'answer', m.answer, 'answer_text', m.answer_text,
    'answered_by', m.answered_by, 'answered_by_name', (select q.name from actor q where q.id = m.answered_by),
    'answered_at', m.answered_at,
    'can_answer_text', case when m.approval_kind is null then agent_takes_from(m.author_id, current_actor()) end,
    'approval', case when m.approval_kind is null then null else jsonb_build_object(
      'kind', m.approval_kind, 'what', m.approval_what, 'ref', m.approval_ref,
      'standing', m.approval_allow is not null,
      'standing_by_name', allow_made(m.approval_allow) ->> 'by_name',
      'standing_at', allow_made(m.approval_allow) ->> 'at',
      'used_at', m.approval_used_at,
      'mine', exists (select 1 from agent g where g.actor_id = m.author_id and g.created_by = current_actor() and g.deleted_at is null)) end,
    'closed_at', m.closed_at, 'closed_why', m.closed_why,
    'closed_by_name', (select q.name from actor q where q.id = m.closed_by),
    'project_id', (select q.project_id from conversation q where q.id = m.conversation_id)
  ) end as question`

export type QuestionOnMessage = {
  choices: Choice[]
  asked: string[]
  answer: number | null
  answer_text: string | null
  answered_by: string | null
  answered_by_name: string | null
  answered_at: string | null
  can_answer_text: boolean | null
  approval: { kind: string; what: string; ref: string | null; standing: boolean; mine: boolean } | null
  closed_at: string | null
  closed_why: 'replaced' | 'closed' | null
  closed_by_name: string | null
  project_id: string | null
}

/**
 * Whether the reader may answer it: `can()`, asked for an approval as for
 * one on a task, with the room's project or with none. Outside a project
 * nobody runs one, so whoever connected the agent and the owner are left.
 */
export const mayAnswerInRoom = (ctx: AuthContext, q: { approval: { mine: boolean } | null; project_id: string | null }): boolean =>
  q.approval
    ? allowIn(ctx, 'approval.answer', q.project_id, { inProject: true, connectedIt: !ctx.agent && q.approval.mine })
    : allowIn(ctx, 'question.answer', q.project_id, { inProject: true })

/** The fields a question message carries in an answer, and whether the reader may answer it now; nothing on any other. */
export function questionSaid(ctx: AuthContext, question: unknown): Record<string, unknown> {
  if (!question) return {}
  const { project_id, ...q } = question as QuestionOnMessage
  const open = q.answered_at === null && q.closed_at === null
  return { ...q, can_answer: open && mayAnswerInRoom(ctx, { approval: q.approval, project_id }) }
}

/** Whoever connected these agents — the people a stopped hand-off is put
    in front of beside the task's own. Not an agent's id, nor a person's. */
export async function connectorsOf(tx: Tx, agentIds: string[]): Promise<string[]> {
  const rows = await tx<{ created_by: string }[]>`
    select distinct created_by from agent where actor_id = any(${agentIds}::uuid[]) and deleted_at is null`
  return rows.map((r) => r.created_by)
}

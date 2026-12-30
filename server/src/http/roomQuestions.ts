import { Hono } from 'hono'
import { v7 as uuidv7 } from 'uuid'
import { approvalMeaning, RUNNER_HELD_KINDS } from '@tracker/shared-schema'
import { withActor, type Tx } from '../db.js'
import { allow, allowIn, type AuthContext } from '../auth/context.js'
import { publish } from '../realtime.js'
import { LINES, doer, notify } from '../notify.js'
import { type Choice, mayAnswerInRoom, needsYouAgain, questionColumn, type QuestionOnMessage, whoMayApproveInRoom } from '../questions.js'
import { AskApproval } from './approvals.js'
import { askedRoom, told, writeMessage } from './chat.js'
import { AN_ID } from './limits.js'
import { AnswerGiven, forbidden, missing, notFromHere, notTakingWords } from './objects.js'
import { notTaking } from '../intake.js'

/**
 * An agent's question in a conversation. The question is
 * a message with choices, written where every message is (`writeMessage`);
 * an approval asked, an answer and a question closed are here, each the
 * same as a comment's on a task, with the room in the task's place.
 */
type Vars = { ctx: AuthContext }
export const roomQuestions = new Hono<{ Variables: Vars }>()

type Read = QuestionOnMessage & { author_id: string; conversation_id: string }

/** The question on a message the reader can see; undefined for a message out of sight or gone, null for one that asks nothing. */
async function questionOn(tx: Tx, id: string): Promise<Read | null | undefined> {
  const [row] = await tx<{ author_id: string; conversation_id: string; question: QuestionOnMessage | null }[]>`
    select m.author_id, m.conversation_id, ${questionColumn(tx)}
    from message m
    where m.id = ${id} and m.deleted_at is null and m.conversation_id in (select visible_conversations())`
  if (!row) return undefined
  return row.question ? { ...row.question, author_id: row.author_id, conversation_id: row.conversation_id } : null
}

/** What `QuestionAnswer` says of it — a comment's answer, field for field. */
const answerOf = (q: Read | null | undefined) =>
  q
    ? {
        choices: q.choices,
        answer: q.answer,
        answer_text: q.answer_text,
        answered_by: q.answered_by,
        answered_by_name: q.answered_by_name,
        answered_at: q.answered_at,
        approval: q.approval,
        approved: q.approval && q.answered_at ? ['approve', 'always'].includes(approvalMeaning(q.choices, q.answer) ?? '') : null,
        closed_why: q.closed_why,
      }
    : {}

const notAQuestion = { error: { code: 'not_a_question', message: 'Only a question with choices is answered.' } } as const

/** The room's screens draw the message again. */
const drawnAgain = (ctx: AuthContext, room: string, id: string) =>
  publish(`conversation:${room}`, 'message', { id, conversation_id: room, tab: ctx.tab ?? null })

/*
 * An approval asked in a conversation — `POST /tasks/:id/approvals`, with a
 * room, and a thread in it, in the task's place. A standing approval is a
 * project's, so only a project's room has one; the agent's own switch
 * answers in any room, for the run it was on for when it was claimed.
 */
roomQuestions.post('/conversations/:id/approvals', async (c) => {
  const ctx = c.get('ctx')
  const roomId = c.req.param('id')
  const raw = (await c.req.json().catch(() => ({}))) as { parent_id?: unknown }
  const body = AskApproval.safeParse(raw)
  const parentId = raw?.parent_id ?? null
  if (!body.success || (parentId !== null && !(typeof parentId === 'string' && AN_ID.test(parentId))))
    return c.json({ error: { code: 'invalid', message: 'what (1–200 characters), kind (like github.merge) and ref are expected.' } }, 400)
  if (!AN_ID.test(roomId)) return c.json(missing, 404)
  const { what, kind } = body.data
  const ref = body.data.ref ?? null
  const id = uuidv7()
  const made = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    const room = await askedRoom(tx, roomId, parentId)
    if (!room) return 'missing' as const
    if (!allowIn(ctx, 'question.ask', room.project_id, { inProject: true }) || !allow(ctx, 'content.create', { inProject: true }))
      return 'forbidden' as const
    const asked = await whoMayApproveInRoom(tx, ctx, room)
    const [may] = await tx<{ switched: boolean; claimed: boolean; held: boolean }[]>`
      select g.git_without_asking and g.reach = 'runner' as switched, agent_run_goes_unasked(${roomId}) as claimed,
             agent_on_a_host_now(g.actor_id) as held
      from agent g where g.actor_id = ${ctx.actorId} and g.workspace_id = ${ctx.workspaceId} and g.deleted_at is null`
    const byItself = may !== undefined && !may.held && !ctx.trialRun
    const runners = (RUNNER_HELD_KINDS as readonly string[]).includes(kind)
    const switched = byItself && may.switched && may.claimed && runners
    if (!asked.length && !switched) return 'nobody' as const
    const [allowed] =
      switched || !room.project_id
        ? []
        : await tx<{ id: string }[]>`
      select id from agent_allow
      where agent_id = ${ctx.actorId} and project_id = ${room.project_id} and kind = ${kind} and taken_back_at is null`
    const standing = byItself ? allowed : undefined
    const held = may?.held === true && !ctx.trialRun && (allowed !== undefined || (may.switched && runners))
    const replaced = await tx<{ id: string; asked: string[] }[]>`
      update message set closed_at = now(), closed_by = ${ctx.actorId}, closed_why = 'replaced'
      where conversation_id = ${roomId} and parent_id is not distinct from ${parentId}::uuid
        and choices is not null and author_id = ${ctx.actorId} and approval_kind = ${kind} and answered_at is null and closed_at is null and deleted_at is null
      returning id, asked`
    await needsYouAgain(tx, ctx, roomId, [...new Set(replaced.flatMap((r) => r.asked))])
    const older = replaced.map((r) => r.id)
    if (switched) return { id: null, asked: [], approved: true, standing: true, replaced: older }
    /* No Approve always where a standing approval has no project to hold in. */
    const [offered] = await tx<{ choices: Choice[] }[]>`
      select approval_choices(${room.project_id ? kind : 'git.push'}) as choices`
    const wrote = await writeMessage(tx, ctx, roomId, {
      id,
      body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: what }] }] },
      parentId,
      alsoInRoom: false,
      question: { choices: offered!.choices, asked, approval: { kind, what, ref, allow: standing?.id ?? null } },
    })
    if (!wrote) return 'missing' as const
    if (wrote === 'gone') return 'nobody' as const
    return {
      id,
      asked,
      approved: standing ? true : null,
      standing: Boolean(standing),
      replaced: older,
      ...(held ? { held_by_domain: true } : {}),
    }
  })
  if (made === 'missing') return c.json(missing, 404)
  if (made === 'forbidden') return c.json({ error: { code: 'forbidden', message: 'Only an agent asks for approval.' } }, 403)
  if (made === 'nobody')
    return c.json({ error: { code: 'nobody_to_ask', message: 'No one who may approve this can see this conversation.' } }, 409)
  for (const older of made.replaced) await drawnAgain(ctx, roomId, older)
  if (made.id) await told(ctx.actorId, ctx.workspaceId, roomId, made.id, ctx.tab ?? null)
  return c.json(made, 201)
})

/*
 * Answered: `PUT /comments/:id/answer`, on a message. Who may is `can()`
 * (`mayAnswerInRoom`), and the database's own floor under it
 * (`may_answer_in_room`, asked by `answer_message` and by the trigger).
 */
roomQuestions.put('/messages/:id/answer', async (c) => {
  const ctx = c.get('ctx')
  const id = c.req.param('id')
  const body = AnswerGiven.safeParse(await c.req.json().catch(() => ({})))
  if (!body.success) return c.json({ error: { code: 'invalid' } }, 400)
  const choice = body.data.choice ?? null
  const words = body.data.text ?? null
  if (!AN_ID.test(id)) return c.json(missing, 404)
  const done = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    const q = await questionOn(tx, id)
    if (q === undefined) return { said: 'missing' as const }
    if (q === null) return { said: 'not_a_question' as const }
    if (!mayAnswerInRoom(ctx, q)) return { said: 'forbidden' as const }
    if (q.approval && choice === null) return { said: 'words_on_an_approval' as const }
    if (words !== null && (await notTaking(tx, ctx, [q.author_id])).length) return { said: 'not_taking' as const }
    /* As on a task: an answer from the workspace's own domain does not
       reach a run that may push. */
    if (ctx.host) {
      const [f] = await tx<{ ok: boolean }[]>`select answer_message_from_a_host(${id}) as ok`
      if (!f?.ok) return { said: 'not_from_here' as const }
    }
    const [r] = await tx<{ said: string }[]>`select answer_message(${id}, ${choice}::int, ${words}::text) as said`
    const said = (r?.said ?? 'missing') as 'done' | 'missing' | 'answered' | 'out_of_range' | 'closed' | 'forbidden' | 'not_taking'
    if (said !== 'done') return { said, now: answerOf(await questionOn(tx, id)) }
    /* My own note about it is read, unless another question here still waits on me. */
    await tx`
      update notification set read_at = now()
      where actor_id = ${ctx.actorId} and reason = 'asked' and object_type = 'conversation'
        and object_id = ${q.conversation_id} and read_at is null
        and not exists (select 1 from message m
                        where m.conversation_id = ${q.conversation_id} and m.choices is not null and m.answered_at is null
                          and m.closed_at is null and m.deleted_at is null and m.asked @> array[${ctx.actorId}]::uuid[])`
    /* The agent alone hears it: nobody else in a direct conversation is
       told of a press, and the room sees it on the message. */
    const who = await doer(tx, ctx.actorId)
    /* Which question, so its run is the thread's it was asked in
       (`agent_run_in_thread`, `agent_run_owes_an_answer`, migration 560). */
    await tx`select set_config('app.said_answer', ${id}, true)`
    await notify(tx, ctx, {
      objectType: 'conversation',
      objectId: q.conversation_id,
      watchers: false,
      everybodyThere: false,
      also: { ids: [q.author_id], reason: 'mentioned' },
      kind: 'answered',
      answers: q.approval !== null || (choice !== null && q.asked.includes(ctx.actorId)),
      what: (l) => LINES(l).answered(who(l)),
    })
    await tx`select set_config('app.said_answer', '', true)`
    await needsYouAgain(
      tx,
      ctx,
      q.conversation_id,
      q.asked.filter((x) => x !== ctx.actorId),
    )
    return { said, room: q.conversation_id, now: answerOf(await questionOn(tx, id)) }
  })
  if (done.said === 'missing') return c.json(missing, 404)
  if (done.said === 'forbidden') return c.json(forbidden, 403)
  if (done.said === 'words_on_an_approval')
    return c.json({ error: { code: 'invalid', message: 'An approval is answered with a choice.' } }, 400)
  if (done.said === 'not_taking') return c.json(notTakingWords, 403)
  if (done.said === 'not_from_here') return c.json(notFromHere, 403)
  if (done.said === 'closed')
    return c.json({ error: { code: 'closed', message: 'This question was closed without an answer.' }, ...done.now }, 409)
  if (done.said === 'not_a_question') return c.json(notAQuestion, 409)
  if (done.said === 'out_of_range') return c.json({ error: { code: 'invalid', message: 'No such choice.' } }, 400)
  if (done.said === 'answered')
    return c.json({ error: { code: 'answered', message: 'Someone already answered this question.' }, ...done.now }, 409)
  await drawnAgain(ctx, done.room ?? '', id)
  return c.json({ ok: true, ...done.now })
})

/* Whether it is answered, and with what — what `get_answer` asks. `object_id` is the conversation. */
roomQuestions.get('/messages/:id/answer', async (c) => {
  const ctx = c.get('ctx')
  const id = c.req.param('id')
  if (!AN_ID.test(id)) return c.json(missing, 404)
  const q = await withActor(ctx.actorId, ctx.workspaceId, (tx) => questionOn(tx, id))
  if (q === undefined) return c.json(missing, 404)
  if (q === null) return c.json(notAQuestion, 409)
  return c.json({ id, object_id: q.conversation_id, ...answerOf(q) })
})

/* The agent closes a question of its own nobody has answered — `PUT /comments/:id/closed`, on a message. */
roomQuestions.put('/messages/:id/closed', async (c) => {
  const ctx = c.get('ctx')
  const id = c.req.param('id')
  if (!AN_ID.test(id)) return c.json(missing, 404)
  const done = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    const q = await questionOn(tx, id)
    if (!q) return { said: 'missing' as const }
    if (q.author_id !== ctx.actorId || !allowIn(ctx, 'question.ask', q.project_id, { inProject: true }))
      return { said: 'forbidden' as const }
    /* Asked again in the statement: a press may have come in between. */
    const [closed] = await tx<{ id: string }[]>`
      update message set closed_at = now(), closed_by = ${ctx.actorId}, closed_why = 'closed'
      where id = ${id} and answered_at is null and closed_at is null and deleted_at is null returning id`
    if (!closed) {
      const now = await questionOn(tx, id)
      return { said: !now ? ('missing' as const) : now.answered_at ? ('answered' as const) : ('closed' as const) }
    }
    await needsYouAgain(tx, ctx, q.conversation_id, q.asked)
    return { said: 'done' as const, room: q.conversation_id }
  })
  if (done.said === 'missing') return c.json(missing, 404)
  if (done.said === 'forbidden')
    return c.json({ error: { code: 'forbidden', message: 'Only the agent that asked closes its question.' } }, 403)
  if (done.said === 'answered') return c.json({ error: { code: 'answered', message: 'Someone already answered this question.' } }, 409)
  if (done.said === 'closed') return c.json({ error: { code: 'closed', message: 'This question is closed already.' } }, 409)
  await drawnAgain(ctx, done.room ?? '', id)
  return c.json({ ok: true, closed_why: 'closed' })
})

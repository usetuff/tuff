import { z } from 'zod'
import type { Tx } from './db.js'
import type { AuthContext } from './auth/context.js'
import { edition } from './edition.js'
import { mailOn } from './mail.js'

/**
 * What every import shares besides its reader.
 * A source's own part is a reader and a turn (or, read
 * from a file, a reader in the browser); everything here is the same for
 * all eight, so the rules on people, options and the report are in one
 * place.
 *
 * Who may start one — the owner, by hand, never a token, an agent, GitHub
 * or another import — is written in each file that refuses (`mayStart`),
 * so each refusal is in the file that sends it, with its words and their
 * French (`words.test.ts` reads them there).
 */

/** The person's own session: never a token of any kind. */
export const inPerson = (ctx: AuthContext): boolean =>
  Boolean(ctx.sessionId) && !ctx.tokenId && !ctx.viaMcp && !ctx.viaGithub && !ctx.viaImport && !ctx.agent && !ctx.board && !ctx.feedbackPage

/**
 * What was chosen on the start. `attachments` on unless said off — *Bring
 * attachments*; `archived` off unless said on — Trello's *Bring archived
 * cards*. Nothing else: an unknown key is a refusal, not a field kept.
 */
export const Options = z
  .object({
    attachments: z.boolean().optional(),
    archived: z.boolean().optional(),
  })
  .strict()
export type Options = z.infer<typeof Options>
export const bringsFiles = (o: Options | null | undefined): boolean => o?.attachments !== false

/**
 * Who's who: the source's key for a person → somebody here, paired by the
 * owner by hand. A source key is the source's and nothing more; the actor
 * is checked against this workspace's members when the import starts and
 * again each time a door writes.
 */
export const Pairing = z
  .record(
    z
      .string()
      .min(1)
      .max(100)
      .regex(/^[A-Za-z0-9_.:@+-]+$/),
    z.uuid(),
  )
  .refine((p) => Object.keys(p).length <= 2000)
export type Pairing = z.infer<typeof Pairing>

/**
 * The pairings that still hold: a person who has joined this workspace,
 * is still in it, and is not an agent (an import wakes no agent). Anybody
 * else is left out — named in the task's words instead, never given it.
 */
export async function pairedOf(tx: Tx, workspaceId: string, people: Pairing): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const ids = [...new Set(Object.values(people))]
  if (!ids.length) return out
  const here = new Set(
    (
      await tx<{ actor_id: string }[]>`
      select m.actor_id from membership m
      where m.workspace_id = ${workspaceId} and m.actor_id = any(${ids}::uuid[])
        and m.deleted_at is null and m.joined_at is not null
        and not exists (select 1 from agent g where g.actor_id = m.actor_id and g.deleted_at is null)`
    ).map((r) => r.actor_id),
  )
  for (const [key, actor] of Object.entries(people)) if (here.has(actor)) out.set(key, actor)
  return out
}

/**
 * The people here an import may know by their address: joined, still here,
 * and the address **proved theirs**. An open invite link makes a member of
 * an account whose address nobody has proved (`password-after-proof.md`),
 * so whoever held one could sign up as a colleague not here yet and be
 * given that colleague's projects, tasks and closed rooms by the owner's
 * next import (1).
 *
 * An address proved only by a link somebody handed over is not proof
 * either, except on a server of one's own that sends no mail: every
 * colleague there came by such a link and there is no better proof to ask.
 *
 * An agent has no address, so none is ever here.
 */
export async function provedHere(tx: Tx, workspaceId: string): Promise<{ actor_id: string; name: string; email: string }[]> {
  const handedIsAll = edition.instance && !(await mailOn())
  return tx<{ actor_id: string; name: string; email: string }[]>`
    select m.actor_id, a.name, lower(card.email::text) as email
    from membership m join actor a on a.id = m.actor_id
    join lateral colleague_card(m.actor_id) card on card.email is not null
    where m.workspace_id = ${workspaceId} and m.deleted_at is null and m.joined_at is not null
      and auth_email_confirmed(m.actor_id)
      and (${handedIsAll} or not coalesce(auth_email_by_hand(m.actor_id), false))
      and not exists (select 1 from agent g where g.actor_id = m.actor_id and g.deleted_at is null)`
}

/** Whether every pairing names somebody who may be given work here. */
export async function pairingHolds(tx: Tx, workspaceId: string, people: Pairing): Promise<boolean> {
  return (await pairedOf(tx, workspaceId, people)).size === Object.keys(people).length
}

/**
 * What the report counts — what came, and what was left behind and why.
 * Each a number; the screen says each in words (`words/importFrom.ts`).
 */
export const REPORT_KEYS = [
  /* What came. */
  'projects',
  'tasks',
  'comments',
  'files',
  'documents',
  'folders',
  /* What stayed behind, and why. */
  'files_big',
  'files_withheld',
  'files_named',
  'comments_capped',
  'comments_older',
  'flattened',
  'named',
  /* A task the source numbered whose number a task here already had, in a
     project taken up again; and a part whose task did not come. */
  'numbers_taken',
  'parts_left',
  /* A task whose comments or attachments the source would not give — gone
     there, or out of the key's sight, between the list and the asking. */
  'items_partial',
  /* A project that lets several people on a task, as the source did. */
  'several',
] as const
export type ReportKey = (typeof REPORT_KEYS)[number]
export const ReportAdd = z.partialRecord(z.enum(REPORT_KEYS), z.number().int().min(0).max(10_000_000))

/** Added to the import's report, under its person, while it runs. */
export async function reportAdd(tx: Tx, importId: string, add: Partial<Record<ReportKey, number>>): Promise<void> {
  const kept = Object.fromEntries(Object.entries(add).filter(([, n]) => typeof n === 'number' && n > 0))
  if (!Object.keys(kept).length) return
  await tx`select import_report_add(${importId}, ${tx.json(kept as never)})`
}

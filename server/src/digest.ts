import { edition } from './edition.js'
import { keyFor, mac, rootSecret, same } from './auth/keys.js'
import { asWorker, withActor } from './db.js'
import { brandOf, type Brand } from './brand.js'
import { about, type Due } from './push.js'
import { send } from './mail.js'
import { LINES, remind, remindChosen, shortDay } from './notify.js'
import { env } from './env.js'
import { HTML_LANG, languageFor, type Tongue } from './words.js'
import { sentIn } from './sent/index.js'

/**
 * What runs on a clock rather than on a request — `docs/specs/notifications.md`.
 *
 * A reminder of a date, and one email a day with what was not read. Both
 * claim what they do before they do it, so two workers do not send twice.
 */

/* ------------------------------------------------------------- reminders */

export async function remindDue(): Promise<number> {
  const due = await asWorker(
    (tx) =>
      tx<{ workspace_id: string; actor_id: string; task_id: string; kind: 'soon' | 'late'; due_on: string | Date }[]>`
      select * from claim_due_reminders()`,
  )
  for (const r of due) {
    /* Written in the language of the person reminded, which `remind` asks
       as them. */
    const line = (l: Tongue) => (r.kind === 'soon' ? LINES(l).dueTomorrow : LINES(l).overdue(shortDay(r.due_on, l)))
    await remind(r.workspace_id, r.actor_id, r.task_id, line, r.kind === 'soon' ? 'due' : 'overdue').catch((e) =>
      console.error('worker: a reminder failed', e),
    )
  }
  return due.length
}

/**
 * Reminders people set for themselves, whose moment has come.
 * Claimed by removing them, so two workers send
 * each once; then each is asked as its person whether it is still worth
 * sending. Answers how many were sent.
 */
export async function remindChosenDue(limit = 200): Promise<number> {
  const due = await asWorker(
    (tx) =>
      tx<{ workspace_id: string; actor_id: string; task_id: string }[]>`
      select workspace_id, actor_id, task_id from claim_task_reminders(${limit})`,
  )
  /* And those on a message or an announcement. */
  const items = await asWorker(
    (tx) =>
      tx<{ workspace_id: string; actor_id: string; object_type: 'message' | 'post'; object_id: string }[]>`
      select workspace_id, actor_id, object_type, object_id from claim_item_reminders(${limit})`,
  )
  let sent = 0
  for (const r of due) {
    if (await remindChosen(r.workspace_id, r.actor_id, r.task_id)) sent += 1
  }
  for (const r of items) {
    if (await remindChosen(r.workspace_id, r.actor_id, r.object_id, r.object_type)) sent += 1
  }
  return sent
}

/* ---------------------------------------------------------------- digest */

/** The link at the foot of a digest that turns it off, for this person only. */
export function digestOffLink(actorId: string): string {
  return `${env.appUrl}/digest/off?u=${actorId}&t=${mac(keyFor('digest-off'), `digest.off.${actorId}`, 'hex')}`
}

/*
 * Its own key — `auth/keys.ts`; and, with no end date, a link from a
 * digest mailed before the split. A stop link in a mail must keep working
 * as long as the mail is kept (RFC 8058's one-click, which Gmail and
 * Yahoo hold bulk senders to), and the old secret is safe to keep here
 * alone: the message is fixed as `digest.off.<uuid>`, which nothing else
 * the secret signed could be, and a file link's expiry must be a number,
 * so this signature is no file link either.
 */
export function digestOffValid(actorId: string, token: string): boolean {
  const message = `digest.off.${actorId}`
  if (same(mac(keyFor('digest-off'), message, 'hex'), token)) return true
  return /^[0-9a-f-]{36}$/i.test(actorId) && same(mac(rootSecret(), message, 'hex'), token)
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

type Item = { workspace: string; title: string; line: string; url: string }
/** What one project did in the day behind the letter. */
export type Did = { workspace: string; project: string; url: string; finished: number; posts: number; docs: number }

/** Projects listed under a letter: the busiest, and the rest are in Tuff. */
const PROJECTS = 5

/**
 * What happened in the last day in the projects somebody is on, in one
 * workspace — `docs/specs/notifications.md`, "What the projects did".
 * Read as them, so what they may not open is not counted. Tasks
 * and not steps, as everywhere work is counted; announcements and documents
 * other people made, since your own are no news.
 */
export async function projectsDid(actorId: string, workspaceId: string): Promise<Did[]> {
  return withActor(
    actorId,
    workspaceId,
    (tx) => tx<Did[]>`
      select w.name as workspace, p.name as project, '/' || w.slug || '/' || p.slug || '/activity' as url,
             t.n as finished, o.n as posts, f.n as docs
      from project p join workspace w on w.id = p.workspace_id
      cross join lateral (
        select count(*)::int as n from task x
        where x.workspace_id = ${workspaceId} and x.project_id = p.id and x.deleted_at is null and x.parent_id is null
          and x.template_at is null and x.completed_at > now() - interval '24 hours') t
      cross join lateral (
        select count(*)::int as n from post x
        where x.workspace_id = ${workspaceId} and x.project_id = p.id and x.deleted_at is null and x.audience = 'project'
          and x.author_id <> ${actorId} and coalesce(x.published_at, x.created_at) > now() - interval '24 hours') o
      cross join lateral (
        select count(*)::int as n from file x
        where x.workspace_id = ${workspaceId} and x.project_id = p.id and x.deleted_at is null and x.audience = 'project'
          and x.body is not null and x.template_at is null and x.held_by is null and x.conversation_id is null
          and not x.for_agents and not exists (select 1 from agent_memory m where m.file_id = x.id)
          and x.author_id <> ${actorId} and x.created_at > now() - interval '24 hours') f
      where p.workspace_id = ${workspaceId} and p.deleted_at is null and p.archived_at is null and not p.sample
        and exists (select 1 from project_member m
                    where m.project_id = p.id and m.actor_id = ${actorId} and m.deleted_at is null)
        and t.n + o.n + f.n > 0
      order by t.n + o.n + f.n desc, lower(p.name), p.id
      limit ${PROJECTS}`,
  )
}

/**
 * The letter. `brand` is a branded workspace's name, when every note in it
 * is that workspace's (`brandOfDigest`): it heads the letter and signs it,
 * the subject says no product, and "more" is in the workspace. Without it,
 * the letter is Tuff's, as it always was.
 */
export function digestLetter(
  name: string,
  items: Item[],
  more: number,
  off: string,
  language: Tongue = 'en',
  brand: string | null = null,
  did: Did[] = [],
): { subject: string; text: string; html: string } {
  const w = sentIn(language).digest
  const subject = (brand ? w.subjectBranded : w.subject)(items.length + more)
  const signed = brand ?? 'Tuff'
  const groups = new Map<string, Item[]>()
  for (const i of items) groups.set(i.workspace, [...(groups.get(i.workspace) ?? []), i])
  /* The number after its word, so nothing has to agree with it. */
  const line = (d: Did) =>
    [
      d.finished ? `${w.finished}${w.colon} ${d.finished}` : '',
      d.posts ? `${w.posts}${w.colon} ${d.posts}` : '',
      d.docs ? `${w.docs}${w.colon} ${d.docs}` : '',
    ]
      .filter(Boolean)
      .join(' · ')
  /* A project says its workspace only where there is more than one. */
  const several = new Set([...items, ...did].map((x) => x.workspace)).size > 1
  const named = (d: Did) => (several ? `${d.project} · ${d.workspace}` : d.project)
  const text = [
    w.hi(name),
    '',
    ...[...groups].flatMap(([ws, xs]) => [ws, ...xs.map((x) => `- ${x.title} — ${x.line}: ${x.url}`), '']),
    ...(more ? [w.more(more, signed), ''] : []),
    ...(did.length ? [w.did, ...did.map((d) => `- ${named(d)} — ${line(d)}: ${d.url}`), ''] : []),
    `${w.stop}${w.colon} ${off}`,
    '',
    `— ${signed}`,
  ].join('\n')
  const html = `<!doctype html><html${language === 'en' ? '' : ` lang="${HTML_LANG[language]}"`}><body style="margin:0;background:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:40px 16px">
<table width="480" cellpadding="0" cellspacing="0" style="max-width:480px;background:#fff;border-radius:16px;padding:32px">
<tr><td style="font-size:17px;font-weight:600;color:#1d1d1f;padding-bottom:16px">${esc(signed)}</td></tr>
<tr><td style="font-size:15px;line-height:1.5;color:#3a3a3c;padding-bottom:8px">${esc(w.hi(name))}</td></tr>
${[...groups]
  .map(
    ([ws, xs]) =>
      `<tr><td style="font-size:12px;font-weight:600;color:#8e8e93;padding:16px 0 4px">${esc(ws)}</td></tr>` +
      xs
        .map(
          (x) =>
            `<tr><td style="padding:8px 0;border-bottom:1px solid #e5e5ea"><a href="${esc(x.url)}" style="font-size:15px;color:#1d1d1f;text-decoration:none;font-weight:500">${esc(x.title)}</a><div style="font-size:13px;color:#8e8e93;padding-top:2px">${esc(x.line)}</div></td></tr>`,
        )
        .join(''),
  )
  .join('')}
${more ? `<tr><td style="font-size:13px;color:#8e8e93;padding-top:12px">${esc(w.more(more, signed))}</td></tr>` : ''}${
  did.length
    ? `\n<tr><td style="font-size:12px;font-weight:600;color:#8e8e93;padding:24px 0 4px">${esc(w.did)}</td></tr>` +
      did
        .map(
          (d) =>
            `<tr><td style="padding:8px 0;border-bottom:1px solid #e5e5ea"><a href="${esc(d.url)}" style="font-size:15px;color:#1d1d1f;text-decoration:none;font-weight:500">${esc(named(d))}</a><div style="font-size:13px;color:#8e8e93;padding-top:2px">${esc(line(d))}</div></td></tr>`,
        )
        .join('')
    : ''
}
<tr><td style="font-size:12px;color:#8e8e93;padding-top:24px">${esc(w.daily)} <a href="${esc(off)}" style="color:#8e8e93">${esc(w.stop)}</a>.</td></tr>
</table></td></tr></table></body></html>`
  return { subject, text, html }
}

/**
 * A digest's brand: only when every note it claimed — those it lists and
 * those it counts as more — is one workspace's, and that workspace wears
 * its own name. A letter from "Acme" listing another company's work would
 * be Acme speaking for somebody else.
 */
export async function brandOfDigest(workspaceIds: string[]): Promise<Brand | null> {
  const places = new Set(workspaceIds)
  if (places.size !== 1) return null
  const [only] = places
  return asWorker((tx) => brandOf(tx, only!))
}

export async function sendDigests(): Promise<number> {
  if (!env.appUrl) return 0
  const owed = await asWorker((tx) => tx<{ actor_id: string; email: string; name: string }[]>`select * from digest_due()`)
  let sent = 0
  for (const person of owed) {
    try {
      const notes = await asWorker(
        (tx) => tx<(Due & { workspace_name: string; workspace_slug: string })[]>`select * from digest_claim(${person.actor_id})`,
      )
      /* Each read as the person, as a push is: what they may no longer see
         is not mailed to them. And in their language, as a push is. */
      const language = await languageFor(person.actor_id)
      const items: Item[] = []
      let more = 0
      for (const n of notes) {
        const told = await about({ ...n, actor_id: person.actor_id }, language)
        if (!told) continue
        if (items.length >= 10) {
          more += 1
          continue
        }
        items.push({ workspace: n.workspace_name, title: told.title, line: told.body ?? '', url: `${env.appUrl}${told.url}` })
      }
      if (!items.length) continue
      const off = digestOffLink(person.actor_id)
      const brand = await brandOfDigest(notes.map((n) => n.workspace_id))
      /* Only one workspace's notes, and it wears its own name: its links go
         to its own domain when it has one. */
      const own = brand && edition.hosts ? await asWorker((tx) => edition.hosts!.originOf(tx, notes[0]!.workspace_id)) : null
      if (own) for (const it of items) if (it.url.startsWith(`${env.appUrl}/`)) it.url = own + it.url.slice(env.appUrl.length)
      /* And what the projects did, for the workspaces already in the letter
         and no other: a branded one speaks for itself alone. */
      const did: Did[] = []
      for (const ws of new Set(notes.map((n) => n.workspace_id))) did.push(...(await projectsDid(person.actor_id, ws)))
      did.sort((a, b) => b.finished + b.posts + b.docs - (a.finished + a.posts + a.docs))
      const lately = did.slice(0, PROJECTS).map((d) => ({ ...d, url: (own ?? env.appUrl) + d.url }))
      const mail = digestLetter(person.name, items, more, off, language, brand?.name ?? null, lately)
      /* From "Acme" alone, where branded: a digest goes only to the
         workspace's own members, who chose to be mailed it. */
      /* The mail client's own "Unsubscribe" beside the sender, which it
         presses with a POST — RFC 8058 — rather than opening the link. */
      const headers = { 'List-Unsubscribe': `<${off}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
      if (await send({ to: person.email, ...mail, headers, ...(brand ? { via: brand.name, bare: true } : {}) })) sent += 1
    } catch (e) {
      console.error('worker: a digest failed', e)
    }
  }
  return sent
}

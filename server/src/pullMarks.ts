import type { Tx } from './db.js'
import { publish } from './realtime.js'

/**
 * The pull request a task's row and card say:
 * where it is read from, and who is told it changed.
 */

/*
 * Where a task's pull requests are read from, GitHub's and the other hosts'.
 * The task's own read
 * and the list's both read from here, under the same policies, so a list
 * never says one the task would not.
 */
export const pullsFrom = (tx: Tx) => tx`github_pull_task pt
      join github_pull p on p.id = pt.pull_id
      join github_link l on l.id = p.link_id`
export const changesFrom = (tx: Tx) => tx`forge_change_task ct
      join forge_change c on c.id = ct.change_id
      join forge_link l on l.id = c.link_id`

/*
 * The one a row says and how many there are: open, then draft, then merged,
 * then closed, the last changed first among the same. Two probes of an index
 * a row, by the task. No title, branch or name: only what the mark draws.
 * No backticks in here.
 */
export const pullColumn = (tx: Tx) => tx`
             (select json_build_object('host', m.host, 'number', m.number, 'url', m.url,
                                       'state', m.state, 'draft', m.draft, 'count', m.n)
              from (select u.*, (count(*) over ())::int as n
                    from (select 'github' as host, p.number, p.url, p.state, p.draft, p.updated_at
                          from ${pullsFrom(tx)}
                          where pt.task_id = t.id
                          union all
                          select l.host, c.number, c.url, c.state, c.draft, c.updated_at
                          from ${changesFrom(tx)}
                          where ct.task_id = t.id) u
                    order by case when u.state = 'open' and not u.draft then 0
                                  when u.state = 'open' then 1
                                  when u.state = 'merged' then 2
                                  else 3 end,
                             u.updated_at desc, u.number desc
                    limit 1) m) as pull`

/* What a row and a card say of a pull request, and the tasks it names. */
export type Marked = { state: string; draft: boolean; url: string; tasks: string[] }

/**
 * The screens read again when what a task's row says of its pull request
 * changed. A change of
 * state often moves no card (closed without merging, a task already further
 * on), and then nothing else would tell them. A new commit or an edited
 * title changes no mark, and is not said: each word is every open window on
 * the project reading its list again.
 *
 * Every task it named or names when the mark itself changed, and otherwise
 * only those it began or stopped naming. In the caller's transaction, so
 * nobody hears before it is there to read.
 */
export async function tellMarks(tx: Tx, was: Marked | null, now: Marked): Promise<void> {
  const before = was?.tasks ?? []
  const same = was !== null && was.state === now.state && was.draft === now.draft && was.url === now.url
  const every = [...new Set([...before, ...now.tasks])]
  const told = same ? every.filter((id) => before.includes(id) !== now.tasks.includes(id)) : every
  if (!told.length) return
  /* Its project now: a task may have been moved since it was named. */
  const rows = await tx<{ id: string; project_id: string }[]>`
    select id, project_id from task where id = any(${told}::uuid[]) and deleted_at is null`
  for (const t of rows) {
    await publish(`project:${t.project_id}`, 'task.update', { object_type: 'task', object_id: t.id, actor_id: null, tab: null }, tx)
  }
}

/*
 * A comment an agent wrote during a run says which run.
 *
 * - `comment.run_id` — the run it was written in: the agent's own, going on
 *   that task at that moment. Not a key: a run's row may go before the
 *   comment does, and every read goes through the run, so one that has
 *   gone, or that the reader may not see, is answered as none.
 * - `comment_knows_its_run` — the database's to say and nobody else's.
 *   Written on the way in from the agent's running run on the task,
 *   whatever the insert said, and never changed after. None for a person's
 *   comment, one brought from elsewhere (a copy, an import, a host) and one
 *   written with no run going.
 *
 * Rows: none changed; a comment from before says no run. Locks: `comment`,
 * for a column with no default and a trigger, and no longer than it takes
 * to add them.
 */

set local lock_timeout = '3s';

alter table comment add column run_id uuid;

create function comment_knows_its_run() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' then
    new.run_id := old.run_id;
    return new;
  end if;
  new.run_id := null;
  if new.object_type::text = 'task' and new.author_id = current_actor()
     and new.said_as is null and new.copied_from is null then
    select r.id into new.run_id from agent_run r
    where r.object_id = new.object_id and r.object_type::text = 'task'
      and r.workspace_id = new.workspace_id and r.agent_id = new.author_id and r.state = 'running'
    order by r.started_at desc nulls last, r.id desc
    limit 1;
  end if;
  return new;
end $$;
revoke all on function comment_knows_its_run() from public;

create trigger comment_knows_its_run
  before insert or update of run_id on comment
  for each row execute function comment_knows_its_run();

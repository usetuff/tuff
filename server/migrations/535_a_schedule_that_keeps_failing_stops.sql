/*
 * A schedule whose runs fail five times in a row stops, and says so once.
 *
 * - `task.repeat_set_at` — when the schedule was last set or widened, by
 *   the trigger that says who set it. What failed before is not counted.
 *   Null for a schedule from before this: all its runs count.
 * - `task.repeat_stopped_at` — when it was stopped for failing. The task
 *   says why it is paused by this; cleared when it runs again.
 * - `task_schedule_failures` — how many of its times in a row failed,
 *   read off the runs rather than counted beside them: a counter would
 *   take the task's lock as a run ends, and a wake holds that lock while
 *   it takes the run's.
 * - `task_schedules_failing`, `task_schedule_stop` — the worker's: which
 *   have reached five, and the stop, as whoever set the time.
 *
 * Rows: none changed; the two columns are null on every row there is.
 * Locks: ACCESS EXCLUSIVE on `task` for the columns, no default and no
 * rewrite, and SHARE on `agent_run` while the small index of scheduled
 * failures is built, both until this commits.
 */

set local lock_timeout = '3s';

alter table task
  add column repeat_set_at timestamptz,
  add column repeat_stopped_at timestamptz;
comment on column task.repeat_stopped_at is
  'When its schedule was stopped after five failed runs in a row; null while it runs.';

create index agent_run_failed_on_time on agent_run (finished_at)
  where state = 'failed' and scheduled_for is not null and not run_now;

/* ------------------------------------------------- who set it, and when */

/* 378's, and the moment it was set; one that runs again is not stopped. */
create or replace function task_schedule_by() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  widened boolean;
begin
  if new.repeat is null or new.parent_id is not null then
    new.repeat_at := null;
  end if;
  if new.repeat_at is null then
    new.repeat_by := null;
    new.repeat_run_at := null;
    new.repeat_retry_for := null;
    new.repeat_tries := 0;
    new.repeat_set_at := null;
    new.repeat_stopped_at := null;
    return new;
  end if;
  widened := tg_op = 'INSERT'
    or new.repeat_at is distinct from old.repeat_at
    or new.repeat is distinct from old.repeat
    /* One that waited, started again: the same time set again is its setter's. */
    or (old.repeat_run_at is null and new.repeat_run_at is not null)
    or exists (
      select 1 from unnest(new.assignee_ids) x
      where not (x = any(old.assignee_ids))
        and exists (select 1 from agent g where g.actor_id = x));
  if widened then
    if current_actor() is null or via_tool()
       or exists (select 1 from agent g where g.actor_id = current_actor()) then
      raise exception 'task: a time on a repeat is a person''s to set' using errcode = 'insufficient_privilege';
    end if;
    new.repeat_by := current_actor();
    new.repeat_retry_for := null;
    new.repeat_tries := 0;
    new.repeat_set_at := now();
    /* Another agent put on a stopped one starts nothing: it still says why. */
    if tg_op = 'INSERT' or new.repeat_run_at is not null then
      new.repeat_stopped_at := null;
    end if;
  elsif new.repeat_by is not null then
    /* Not the writer's to say: who set it stays who set it — unless that
       actor is gone, and the key itself lets go of them. */
    new.repeat_by := old.repeat_by;
  end if;
  return new;
end $$;

/* --------------------------------------------------------- what counts */

/* In a row, and no more. `SCHEDULE_FAILURES_MOST` in `shared-schema`. */
create function task_schedule_failures_most() returns int
language sql immutable set search_path = public, pg_temp as $$ select 5 $$;
revoke all on function task_schedule_failures_most() from public;

/*
 * How many of a task's times in a row ended in failure, since the
 * schedule was set and since any run on the task ended otherwise — done,
 * or stopped by a person. A time counts once, however many agents failed
 * at it. Not counted, and not a break in the row either: a run its runner
 * never took (`missed`) or went away from (`runner_lost`), one ended
 * because the agent is reached another way or was disconnected, Run now,
 * which somebody is watching, and a trial. Nobody's to run.
 */
create function task_schedule_failures(p_task uuid, p_since timestamptz) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select count(distinct r.scheduled_for)::int
  from agent_run r
  where r.object_id = p_task and r.object_type::text = 'task'
    and r.state = 'failed' and r.scheduled_for is not null and not r.run_now and not r.trial
    and coalesce(r.error_code, '') not in ('missed', 'runner_lost', 'reach_changed', 'disconnected')
    and (p_since is null or r.queued_at > p_since)
    and r.finished_at > coalesce((
      select max(o.finished_at) from agent_run o
      where o.object_id = p_task and o.object_type::text = 'task'
        and o.state in ('done', 'stopped') and not o.trial), '-infinity')
$$;
revoke all on function task_schedule_failures(uuid, timestamptz) from public;

/* ------------------------------------------------------------ the worker */

/*
 * The schedules that have reached five, to be stopped. Looked for among
 * the tasks a scheduled run failed on in the last two days, which is a
 * short list, rather than among every schedule there is.
 */
create function task_schedules_failing(p_limit int)
returns table (id uuid, workspace_id uuid, project_id uuid, repeat_by uuid)
language sql stable security definer set search_path = public, pg_temp as $$
  select t.id, t.workspace_id, t.project_id, t.repeat_by
  from task t join project p on p.id = t.project_id
  where t.id in (
      select r.object_id from agent_run r
      where r.state = 'failed' and r.scheduled_for is not null and not r.run_now
        and r.finished_at > now() - interval '2 days')
    and t.repeat_at is not null and t.repeat_run_at is not null and t.repeat_by is not null
    and t.deleted_at is null and p.deleted_at is null and p.archived_at is null
    and task_schedule_failures(t.id, t.repeat_set_at) >= task_schedule_failures_most()
  order by t.id
  limit least(greatest(p_limit, 1), 200)
$$;
revoke all on function task_schedules_failing(int) from public;
grant execute on function task_schedules_failing(int) to tracker_worker;

/*
 * Stopped, by the one who set it: as a schedule whose setter is gone is
 * paused, and it stays so until a person sets it again. Asked again under
 * the task's lock — a time set or a run done meanwhile stops nothing — and
 * true for the one call that stopped it, which writes the note.
 */
create function task_schedule_stop(p_task uuid) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  since timestamptz;
begin
  select t.repeat_set_at into since from task t
  where t.id = p_task and t.workspace_id = current_workspace() and t.repeat_by = current_actor()
    and t.repeat_at is not null and t.repeat_run_at is not null and t.deleted_at is null
  for update;
  if not found or task_schedule_failures(p_task, since) < task_schedule_failures_most() then
    return false;
  end if;
  perform set_config('app.schedule_tick', '1', true);
  update task set repeat_run_at = null, repeat_retry_for = null, repeat_tries = 0, repeat_stopped_at = now()
  where id = p_task;
  perform set_config('app.schedule_tick', '', true);
  return true;
end $$;
revoke all on function task_schedule_stop(uuid) from public;
grant execute on function task_schedule_stop(uuid) to tracker_app;

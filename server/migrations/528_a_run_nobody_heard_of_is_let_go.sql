/*
 * A run taken and never heard of goes back, or is closed.
 *
 * A claim cut off as its run was taken left the run `running` with nobody
 * to finish it, and `agent_runs_lost` closes a run only when its agent has
 * said no hello for five minutes: a runner started again says one at once,
 * so the run stood for good, and an agent that runs one thing at a time
 * took nothing more.
 *
 * - `agent_run.heard_at` — when a runner first said it is running this
 *   run: named it in a hello, or sent steps of it. Once set, the run never
 *   goes back to the queue: it may have pushed code or written to people.
 * - `agent_run.unnamed_since`, `unnamed_at` — the first and the last of an
 *   unbroken line of hellos of its agent that did not name it. The hello
 *   that makes that line five minutes long closes the run (`runner.ts`);
 *   one that names it, or a step of it, starts the count again. Null on
 *   every run that is going as it should, so a hello writes nothing.
 * - `agent_run_put_back` — a run whose answer never left the server, or
 *   which its runner says it never started, waits again where it stood.
 *
 * Rows: none changed. A run going now has none of the three, and its count
 * starts at the first hello the new server hears.
 * Locks: ACCESS EXCLUSIVE on `agent_run` for the columns, briefly — no
 * default, so no rewrite and no scan.
 */

set local lock_timeout = '3s';

alter table agent_run
  add column heard_at timestamptz,
  add column unnamed_since timestamptz,
  add column unnamed_at timestamptz;
comment on column agent_run.heard_at is
  'When a runner first said it is running it. Once set, the run never goes back to the queue.';
comment on column agent_run.unnamed_since is
  'Since when no hello of its agent''s runner has named it, without a gap.';

grant update (heard_at, unnamed_since, unnamed_at) on agent_run to tracker_app;

/* 344's, and one step back: a definer may put a run nobody has heard of in
   the queue again. The API's own role still may not. */
create or replace function agent_run_moves_on() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare
  agent_writes boolean := current_user in ('tracker_app', 'tracker_worker');
begin
  if agent_writes and old.state in ('done', 'failed', 'stopped') then
    raise exception 'agent_run: a finished run is not changed' using errcode = 'insufficient_privilege';
  end if;
  if new.state is distinct from old.state
     and not ((old.state = 'queued' and new.state in ('running', 'stopped'))
              or (old.state = 'running' and new.state in ('done', 'failed', 'stopped'))
              or (old.state = 'running' and new.state = 'queued' and old.heard_at is null and not agent_writes)
              or (old.state = 'queued' and new.state = 'failed' and not agent_writes)) then
    raise exception 'agent_run: % cannot become %', old.state, new.state using errcode = 'insufficient_privilege';
  end if;
  if agent_writes then
    new.started_at := case when old.state = 'queued' and new.state = 'running' then now() else old.started_at end;
    new.finished_at := case when new.state in ('done', 'failed', 'stopped') and old.state <> new.state then now()
                            else old.finished_at end;
    /* Heard once is heard for good. */
    new.heard_at := coalesce(old.heard_at, new.heard_at);
  end if;
  return new;
end $$;
revoke all on function agent_run_moves_on() from public;

/*
 * A run of the agent asking, taken and never started, back where it stood
 * in the queue — its `queued_at` as it was. Says what became of it:
 *
 * - `queued`  — waiting again; the approvals it was given stay its own;
 * - `stopped` — somebody pressed Stop or Pause on it meanwhile;
 * - `failed`  — it cannot wait again: another run is queued on the same
 *   thing, which does its work and takes the messages that waited for it,
 *   or it is a trial whose one token was made already;
 * - null      — not this agent's, not running, or heard of: left alone.
 */
create function agent_run_put_back(p_run uuid) returns text
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  x agent_run;
  behind uuid;
begin
  select r.* into x from agent_run r
  where r.id = p_run and r.agent_id = current_actor() and r.workspace_id = current_workspace() and r.via = 'runner'
  for update;
  if not found or x.state <> 'running' or x.heard_at is not null
     or exists (select 1 from agent_run_step s where s.run_id = p_run) then
    return null;
  end if;
  if x.stop_asked_at is not null then
    update agent_run set state = 'stopped', finished_at = now() where id = p_run;
    return 'stopped';
  end if;
  /* The queue's lock: a wake that comes now is folded into this run, or is found below. */
  perform pg_advisory_xact_lock(hashtext('agent_run:' || x.agent_id::text));
  select r.id into behind from agent_run r
  where r.agent_id = x.agent_id and r.object_id = x.object_id and r.state = 'queued';
  if behind is not null or (x.trial and exists (select 1 from api_token k where k.run_id = p_run)) then
    if behind is not null then
      update agent_run_message h set run_id = behind
      where h.id in (
        select y.id from agent_run_message y
        where y.run_id = p_run and y.mode in ('next', 'restart')
          and y.taken_at is null and y.fell_back_at is null and y.removed_at is null
          and not exists (
            select 1 from agent_run_message z
            where z.run_id = behind and (z.message_id = y.message_id or z.comment_id = y.comment_id))
        order by y.handed_at, y.id
        /* No more than ten wait on one run, as a pause carries them. */
        limit greatest(0, 10 - agent_run_waiting(behind)));
    end if;
    update agent_run set state = 'failed', finished_at = now(), error_code = 'runner_lost' where id = p_run;
    return 'failed';
  end if;
  update agent_run
  set state = 'queued', started_at = null, machine = null, cli = null, cli_version = null, listening = false,
      git_without_asking = false, unnamed_since = null, unnamed_at = null
  where id = p_run;
  perform pg_notify('realtime', json_build_object(
    'topic', 'runner:' || x.agent_id, 'kind', 'run.queued', 'payload', json_build_object('run_id', p_run))::text);
  return 'queued';
end $$;
revoke all on function agent_run_put_back(uuid) from public;
grant execute on function agent_run_put_back(uuid) to tracker_app;

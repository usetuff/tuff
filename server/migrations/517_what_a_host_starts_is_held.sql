/*
 * What a session on a workspace's own domain starts is held to what that
 * session may do — the weekly audit of 20 December 2026, findings 2 and 7.
 *
 * Whoever controls that domain's DNS can read the session kept there, so it
 * answers no approval and turns no agent's switch on. It could still wake
 * an agent whose switch to push, merge and delete branches a person had
 * turned on, and write that agent's instructions: the same thing done
 * through somebody else's hands.
 *
 * - `on_a_host()` — whether the request came with such a session, said with
 *   the actor in every transaction (`app.on_a_host`, `db.ts`), whoever the
 *   transaction is made as. `host_work()` — that, or an agent whose run is
 *   held so itself, or the mark would be washed off by asking a second
 *   agent.
 * - `agent_run.on_a_host` — a run a host's session woke, joined or wrote
 *   into. It starts without the agent's switch and is given no approval
 *   (`approvals_for_run`, 379's). Set and never cleared: a person off the
 *   domain who wakes the same waiting run does not lift it, since the words
 *   it reads are still the host's.
 * - `agent_run.after_a_host` — a run that goes on from one of those: it
 *   resumes its session, or is what Continue queued. No switch and no
 *   standing approval either; an approval a person pressed for it is used
 *   once as ever, which is how such work is let through.
 * - `agent_run_held_by_a_host`, before a run is written: keeps both marks,
 *   sets the first on a waiting run a host's request touches, and the
 *   second as a run is taken.
 * - `agent_run_message.on_a_host` — words a host's session wrote to a run;
 *   the mark goes with the message when it is moved or copied to another
 *   run, and holds the run it waits on.
 * - `agent_wake_wait.on_a_host` — a wake that waits for the task to be
 *   written, given or written on a host. `agent_wake_let_go` (401's) says
 *   so to the transaction that wakes the agent, and `agent_wake_woken`
 *   (410's) hands the mark to the run that wake became part of.
 * - `task.on_a_host` — a task whose title, description or people were
 *   written on a host. Read only for a wake nobody presses: its time, and a
 *   blocker clearing. Setting the time anew off the domain, in person,
 *   takes the task as it stands and clears it.
 * - A comment or a message written on a host, and a task changed there,
 *   hold every run waiting on that thing.
 * - `agent_hears` — 455's; a message from a host is not handed to a run
 *   going that no host started, but waits for the next one.
 * - `agent_on_a_host_now` — whether a run of this agent's that is held so
 *   is going: asked by `ask_approval`, and by `approval_born_answered`
 *   (379's), so a standing approval does not answer it.
 * - `comment.changed_on_a_host` — whether the last change of a comment's
 *   words was made on a host. The GitHub sync writes a comment with its
 *   author's own GitHub only when it was not: that token is the account's,
 *   which the host's session does not reach. Rows from before read false,
 *   as they behaved.
 *
 * Rows: none changed — each new column has a default that is a constant
 * for the rows there are. Locks: ACCESS EXCLUSIVE on `agent_run`,
 * `agent_run_message`, `agent_wake_wait`, `task` and `comment` for their
 * columns and triggers, until this file commits.
 */

set local lock_timeout = '3s';

/* ------------------------------------------------------------- the marks */

create function on_a_host() returns boolean
language sql stable set search_path = public, pg_temp as $$
  select coalesce(current_setting('app.on_a_host', true), '') = 'on'
$$;
revoke all on function on_a_host() from public;
grant execute on function on_a_host() to tracker_app, tracker_worker;

alter table agent_run
  add column on_a_host boolean not null default false,
  add column after_a_host boolean not null default false;
alter table agent_run_message add column on_a_host boolean not null default false;
alter table agent_wake_wait add column on_a_host boolean not null default false;
alter table task add column on_a_host boolean not null default false;
alter table comment add column changed_on_a_host boolean not null default false;

comment on column agent_run.on_a_host is
  'Woken, joined or written into by a session on the workspace''s own domain: no approval and no switch.';
comment on column agent_run.after_a_host is
  'Goes on from a run that was on_a_host: no switch, no standing approval.';

create function host_work() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select on_a_host() or exists (
    select 1 from agent_run r
    where r.agent_id = current_actor() and r.state = 'running' and (r.on_a_host or r.after_a_host))
$$;
revoke all on function host_work() from public;
grant execute on function host_work() to tracker_app, tracker_worker;

create function agent_on_a_host_now(p_agent uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from agent_run r
    where r.agent_id = p_agent and r.state = 'running'
      and (current_workspace() is null or r.workspace_id = current_workspace())
      and (r.on_a_host or r.after_a_host))
$$;
revoke all on function agent_on_a_host_now(uuid) from public;
grant execute on function agent_on_a_host_now(uuid) to tracker_app;

/* ------------------------------------------------------------- the runs */

create function agent_run_held_by_a_host() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  before_it record;
begin
  if tg_op = 'INSERT' then
    new.on_a_host := new.on_a_host or host_work();
    return new;
  end if;
  new.on_a_host := old.on_a_host or new.on_a_host;
  new.after_a_host := old.after_a_host or new.after_a_host;
  if old.state = 'queued' and new.state = 'queued' and not new.on_a_host then
    new.on_a_host := host_work();
  end if;
  /* Taken: what it goes on from. A scheduled run and a trial start afresh,
     as the claim says (`takeRun`), which resumes the same session. */
  if old.state = 'queued' and new.state = 'running' and not new.trial and new.scheduled_for is null then
    select x.on_a_host or x.after_a_host as held into before_it from agent_run x
    where x.agent_id = new.agent_id and x.object_id = new.object_id and x.id <> new.id and not x.trial
      and x.state in ('done', 'failed', 'stopped')
      and (new.reason = 'continue' or (x.session_id is not null and x.cli = new.cli))
    order by x.finished_at desc nulls last
    limit 1;
    if found and before_it.held then
      new.after_a_host := true;
    end if;
  end if;
  return new;
end $$;
revoke all on function agent_run_held_by_a_host() from public;
create trigger agent_run_held_by_a_host
  before insert or update on agent_run
  for each row execute function agent_run_held_by_a_host();

/* Every run waiting on a thing, and every wake waiting to become one. */
create function agent_work_from_a_host(p_workspace uuid, p_object uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  update agent_run set on_a_host = true
  where object_id = p_object and workspace_id = p_workspace and state = 'queued' and not on_a_host;
  update agent_wake_wait set on_a_host = true
  where workspace_id = p_workspace and task_id = p_object and not on_a_host;
end $$;
revoke all on function agent_work_from_a_host(uuid, uuid) from public;

/* --------------------------------------------------------- the messages */

/* A message moved to another run, or copied to one, is the same words. */
create function agent_run_message_held() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.on_a_host := new.on_a_host or host_work() or exists (
    select 1 from agent_run_message x
    where x.workspace_id = new.workspace_id and x.on_a_host
      and (x.message_id = new.message_id or x.comment_id = new.comment_id));
  return new;
end $$;
revoke all on function agent_run_message_held() from public;
create trigger agent_run_message_held
  before insert on agent_run_message
  for each row execute function agent_run_message_held();

create function agent_run_message_holds() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update agent_run set on_a_host = true where id = new.run_id and state = 'queued' and not on_a_host;
  return null;
end $$;
revoke all on function agent_run_message_holds() from public;
create trigger agent_run_message_holds
  after insert or update of run_id, on_a_host on agent_run_message
  for each row when (new.on_a_host)
  execute function agent_run_message_holds();

/* ------------------------------------------------------ what is written */

create function said_on_a_host() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not host_work() then
    return null;
  end if;
  if tg_table_name = 'comment' then
    perform agent_work_from_a_host(new.workspace_id, new.object_id);
    update agent_run_message set on_a_host = true
    where workspace_id = new.workspace_id and comment_id = new.id and taken_at is null and not on_a_host;
  else
    perform agent_work_from_a_host(new.workspace_id, new.conversation_id);
    update agent_run_message set on_a_host = true
    where workspace_id = new.workspace_id and message_id = new.id and taken_at is null and not on_a_host;
  end if;
  return null;
end $$;
revoke all on function said_on_a_host() from public;
create trigger said_on_a_host after insert or update of body on comment
  for each row execute function said_on_a_host();
create trigger said_on_a_host after insert or update of body on message
  for each row execute function said_on_a_host();

create function task_written_on_a_host() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    new.on_a_host := new.on_a_host or host_work();
    /* A step written there is part of the task a run waits on. */
    if new.on_a_host and new.parent_id is not null then
      perform agent_work_from_a_host(new.workspace_id, new.parent_id);
    end if;
    return new;
  end if;
  if (new.title is distinct from old.title or new.body is distinct from old.body
      or new.assignee_ids is distinct from old.assignee_ids) and host_work() then
    new.on_a_host := true;
    perform agent_work_from_a_host(new.workspace_id, new.id);
    if new.parent_id is not null then
      perform agent_work_from_a_host(new.workspace_id, new.parent_id);
    end if;
  elsif new.on_a_host and new.repeat_at is not null and new.repeat_at is distinct from old.repeat_at
        and current_actor() is not null and not host_work() and not via_tool() then
    /* Its time set by a person off the domain: the task as it stands. */
    new.on_a_host := false;
  end if;
  return new;
end $$;
revoke all on function task_written_on_a_host() from public;
create trigger task_written_on_a_host
  before insert or update of title, body, assignee_ids, repeat_at on task
  for each row execute function task_written_on_a_host();

/* ------------------------------------------------- a wake that waits */

create function agent_wake_wait_held() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.on_a_host := new.on_a_host or host_work();
  if tg_op = 'UPDATE' then
    new.on_a_host := new.on_a_host or old.on_a_host;
  end if;
  return new;
end $$;
revoke all on function agent_wake_wait_held() from public;
create trigger agent_wake_wait_held
  before insert or update on agent_wake_wait
  for each row execute function agent_wake_wait_held();

/* 401's, and a wake given or written on a host is woken as one: the rest
   of this transaction is that wake alone (`settle.ts`). */
create or replace function agent_wake_let_go(p_agent uuid, p_task uuid) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  held boolean;
begin
  delete from agent_wake_wait
  where agent_id = p_agent and task_id = p_task
    and by_id = current_actor() and workspace_id = current_workspace()
  returning on_a_host into held;
  if held is null then
    return false;
  end if;
  if held then
    perform set_config('app.on_a_host', 'on', true);
  end if;
  return true;
end $$;

/* 410's, and the mark of the wait goes to the run it became part of. Fires
   after `agent_hears`, by name, which has queued that run. */
create or replace function agent_wake_woken() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  held boolean;
begin
  delete from agent_wake_wait w
  where w.workspace_id = new.workspace_id and w.agent_id = new.actor_id and w.task_id = new.object_id
  returning w.on_a_host into held;
  if held then
    update agent_run set on_a_host = true
    where agent_id = new.actor_id and object_id = new.object_id and workspace_id = new.workspace_id
      and state = 'queued' and not on_a_host;
  end if;
  return null;
end $$;

/* ------------------------------------------------------------- the wake */

/* 455's, and a host's words and wakes are held (above). Everything else is
   as it was. */
create or replace function agent_hears() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  project uuid;
  handle text;
  title text;
  path text;
  ws text;
  queued uuid;
  fresh boolean;
  said_id text;
  said_comment text;
  said_msg uuid;
  said_cmt uuid;
  delivery text;
  going uuid;
  going_listens boolean;
  record_mode text;
  waiting uuid;
  paused uuid;
  said_sched text;
  sched jsonb;
  s_for timestamptz;
  s_until timestamptz;
  s_now boolean := false;
  going_held boolean;
  held boolean;
begin
  if new.reason not in ('assigned', 'mentioned') or new.chain is null then
    return new;
  end if;
  if exists (select 1 from workspace w where w.id = new.workspace_id and w.plan = 'solo') then
    return new;
  end if;
  project := case new.object_type::text
    when 'task' then (select t.project_id from task t where t.id = new.object_id)
    when 'post' then (select p.project_id from post p where p.id = new.object_id)
    when 'file' then (select f.project_id from file f where f.id = new.object_id)
    when 'conversation' then (select c.project_id from conversation c where c.id = new.object_id)
  end;
  if project is null and new.object_type::text = 'conversation' then
    if not exists (
      select 1 from conversation c
      join conversation_member cm on cm.conversation_id = c.id
      where c.id = new.object_id and c.workspace_id = new.workspace_id and c.deleted_at is null
        and cm.actor_id = new.actor_id and cm.deleted_at is null and cm.joined_at is not null) then
      return new;
    end if;
  elsif project is null or not exists (
    select 1 from project_member pm
    where pm.project_id = project and pm.actor_id = new.actor_id and pm.deleted_at is null) then
    return new;
  end if;
  handle := case when new.object_type::text = 'task' then (
    select pr.key || '-' || t.number from task t join project pr on pr.id = t.project_id where t.id = new.object_id) end;
  select w.slug::text into ws from workspace w where w.id = new.workspace_id;
  if new.object_type::text = 'task' then
    select t.title, '/' || ws || '/' || pr.slug || '/tasks/' || t.number into title, path
    from task t join project pr on pr.id = t.project_id where t.id = new.object_id;
  elsif new.object_type::text = 'post' then
    select p.title, '/' || ws || '/' || pr.slug || '/posts/' || p.number into title, path
    from post p join project pr on pr.id = p.project_id where p.id = new.object_id;
  elsif new.object_type::text = 'file' then
    select f.name, '/' || ws || '/' || pr.slug || '/files/' || f.number into title, path
    from file f join project pr on pr.id = f.project_id where f.id = new.object_id;
  else
    select c.name, '/' || ws || '/chat/' || c.id into title, path
    from conversation c where c.id = new.object_id
      and (not c.chosen or exists (
        select 1 from conversation_member cm
        where cm.conversation_id = c.id and cm.actor_id = new.actor_id
          and cm.deleted_at is null and cm.joined_at is not null));
    if not found then
      return new;
    end if;
  end if;

  said_sched := nullif(current_setting('app.wake_scheduled', true), '');
  if said_sched is not null and new.object_type::text = 'task' and new.reason = 'assigned' then
    begin
      sched := said_sched::jsonb;
    exception when others then
      sched := null;
    end;
    if sched is not null and jsonb_typeof(sched) = 'object' and sched->>'task' = new.object_id::text then
      begin
        s_for := (sched->>'for')::timestamptz;
        s_until := (sched->>'until')::timestamptz;
        s_now := coalesce((sched->>'now')::boolean, false);
      exception when others then
        s_for := null;
        s_until := null;
        s_now := false;
      end;
    end if;
  end if;

  if exists (select 1 from agent_stop s where s.agent_id = new.actor_id and s.object_id = new.object_id)
     and not exists (
       select 1 from agent g
       where g.actor_id = new.actor_id and g.workspace_id = new.workspace_id and g.reach = 'runner') then
    if new.chain = 0 and not new.handed_by_token
       and not (sched is not null and jsonb_typeof(sched) = 'object'
                and sched->>'task' = new.object_id::text and not s_now) then
      delete from agent_stop s where s.agent_id = new.actor_id and s.object_id = new.object_id;
    else
      update notification n set read_at = now(), kept_unread = false where n.id = new.id;
      return new;
    end if;
  end if;

  /* Reached by runner: a run, not a delivery. */
  if exists (
    select 1 from agent g
    where g.actor_id = new.actor_id and g.workspace_id = new.workspace_id and g.deleted_at is null
      and g.stopped_at is null and g.reach = 'runner') then

    /* What is being written, by whoever the note is from: a message in this
       room, or a comment on this thing. */
    if new.reason = 'mentioned' then
      said_id := nullif(current_setting('app.said_message', true), '');
      said_comment := nullif(current_setting('app.said_comment', true), '');
      if new.object_type::text = 'conversation'
         and said_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         and exists (
           select 1 from message m
           where m.id = said_id::uuid and m.conversation_id = new.object_id and m.workspace_id = new.workspace_id
             and m.author_id is not distinct from new.by_id and m.deleted_at is null) then
        said_msg := said_id::uuid;
      elsif new.object_type::text <> 'conversation'
         and said_comment ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         and exists (
           select 1 from comment c
           where c.id = said_comment::uuid and c.object_id = new.object_id and c.workspace_id = new.workspace_id
             and c.author_id is not distinct from new.by_id and c.deleted_at is null) then
        said_cmt := said_comment::uuid;
      end if;
    end if;

    if said_msg is not null or said_cmt is not null then
      delivery := coalesce(nullif(current_setting('app.said_delivery', true), ''), 'now');
      if delivery not in ('now', 'next', 'restart') then
        delivery := 'now';
      end if;
      select r.id, r.listening, r.on_a_host into going, going_listens, going_held from agent_run r
      where r.agent_id = new.actor_id and r.workspace_id = new.workspace_id and r.object_id = new.object_id
        and r.state = 'running' and r.stop_asked_at is null
      order by r.started_at
      limit 1
      for update of r;
      if going is not null then
        /* Said from a workspace's own domain to a run nobody there started:
           not handed to it, which may push and merge without asking or hold
           an approval — it waits for the next run, which may not. */
        if delivery = 'now' and not going_held and host_work() then
          delivery := 'next';
        end if;
        if delivery = 'now' and going_listens
           and (select count(*) from agent_run_message h where h.run_id = going) < 20
           and not exists (
             select 1 from agent_run q
             where q.agent_id = new.actor_id and q.object_id = new.object_id and q.state = 'queued') then
          insert into agent_run_message (id, workspace_id, run_id, message_id, comment_id, by_id, chain, mode)
          values (gen_random_uuid(), new.workspace_id, going, said_msg, said_cmt, new.by_id, new.chain, 'now')
          on conflict do nothing;
          perform agent_run_said(going);
          return new;
        end if;
        /* Anything not handed now waits for the next run, a restart too
           until the stop below is taken. */
        record_mode := case when delivery = 'restart' then 'restart' else 'next' end;
      end if;
    end if;

    perform pg_advisory_xact_lock(hashtext('agent_run:' || new.actor_id::text));

    /* Paused here by a person: nothing wakes
       it on this task until Continue. A comment or a message to it waits
       on the run the pause ended, for the run Continue queues — ten at
       most, as a claim carries; anything else — given the task again, a
       mention, a list's pipeline, the task's time, a blocker clearing —
       wakes nothing here. Its note is read, so a mention after Continue
       is a note of its own.

       Asked for here, under the queue's lock, which Pause and Continue
       hold to their commit: a wake that came as Pause was pressed waited
       for it and is held now, rather than queueing a run behind the
       pause; one that came as Continue was pressed finds the pause gone
       and joins the run it queued. With a pause standing no run here is
       going, so nothing above was handed to one. */
    select p.run_id into paused from agent_pause p
    where p.workspace_id = new.workspace_id and p.agent_id = new.actor_id and p.object_id = new.object_id;
    if found then
      if (said_msg is not null or said_cmt is not null) and agent_run_waiting(paused) < 10 then
        insert into agent_run_message (id, workspace_id, run_id, message_id, comment_id, by_id, chain, mode)
        values (gen_random_uuid(), new.workspace_id, paused, said_msg, said_cmt, new.by_id, new.chain, 'next')
        on conflict do nothing;
        perform agent_run_said(paused);
      end if;
      update notification n set read_at = now(), kept_unread = false where n.id = new.id;
      return new;
    end if;
    update agent_run set state = 'failed', finished_at = now(), error_code = 'missed'
    where agent_id = new.actor_id and object_id = new.object_id and state = 'queued'
      and expires_at is not null and expires_at <= now();
    if (select count(*) from agent_run r
        where r.agent_id = new.actor_id and r.queued_at > now() - interval '1 hour') >= 30
       or (select count(*) from agent_run r
           where r.agent_id = new.actor_id and r.state = 'queued') >= 20 then
      return new;
    end if;

    /* A restart: a person's own note, and the run going marked as Stop
       marks it — `agent_run_stop` asks again who the caller is and
       whether they may. Refused, it waits for the next run. */
    /* No more than ten wait on a run: past them the message is a mention
       like any, which the run reads in the thread — nothing queued, so
       nothing is said to wait and then dropped, and no restart. */
    if record_mode is not null and agent_run_waiting((
         select r.id from agent_run r
         where r.agent_id = new.actor_id and r.object_id = new.object_id and r.state = 'queued')) >= 10 then
      record_mode := null;
    end if;

    if record_mode = 'restart' then
      if not (new.chain = 0 and not new.handed_by_token
              and exists (select 1 from agent_run_stop(going) s where s.changed)) then
        record_mode := 'next';
      end if;
    end if;

    insert into agent_run (id, workspace_id, agent_id, project_id, object_type, object_id, reason,
                           by_id, chain, handle, title, path, scheduled_for, run_now, expires_at, for_messages)
    values (gen_random_uuid(), new.workspace_id, new.actor_id, project, new.object_type, new.object_id,
            case when new.kind = 'answered' then 'answered' else new.reason::text end,
            new.by_id, new.chain, handle, title, path, s_for, s_for is not null and s_now,
            case when s_for is not null then s_until end, record_mode is not null)
    on conflict (agent_id, object_id) where state = 'queued'
      do update set expires_at = null, scheduled_for = null, run_now = false
      where s_for is null and agent_run.scheduled_for is not null
    returning id, (xmax = 0) into queued, fresh;
    /* Woken from a workspace's own domain — by this note, or by the clock
       or a blocker clearing for a task that was written or given there —
       the run waiting is held so, whoever else woke it. */
    held := host_work() or (new.object_type::text = 'task'
      and ((s_for is not null and not s_now) or new.kind = 'unblocked')
      and exists (select 1 from task t where t.id = new.object_id and t.on_a_host));
    if held then
      update agent_run set on_a_host = true
      where agent_id = new.actor_id and object_id = new.object_id and state = 'queued' and not on_a_host;
    end if;
    if queued is not null then
      perform pg_notify('realtime', json_build_object(
        'topic', 'runner:' || new.actor_id, 'kind', 'run.queued', 'payload', json_build_object('run_id', queued))::text);
      if new.object_type::text = 'task' and project is not null then
        perform pg_notify('realtime', json_build_object(
          'topic', 'project:' || project, 'kind', 'agent.run',
          'payload', json_build_object('run_id', queued, 'task_id', new.object_id, 'agent_id', new.actor_id))::text);
      end if;
    end if;

    if record_mode is not null then
      /* The message waits on the run queued — this one, or the one it
         folded into — and is carried into its prompt. */
      select r.id into waiting from agent_run r
      where r.agent_id = new.actor_id and r.object_id = new.object_id and r.state = 'queued';
      if waiting is not null and agent_run_waiting(waiting) < 10 then
        insert into agent_run_message (id, workspace_id, run_id, message_id, comment_id, by_id, chain, mode)
        values (gen_random_uuid(), new.workspace_id, waiting, said_msg, said_cmt, new.by_id, new.chain, record_mode)
        on conflict do nothing;
        perform agent_run_said(waiting);
      end if;
    elsif not coalesce(fresh, false) then
      /* Folded into a run queued for messages: it is for this wake now too. */
      update agent_run set for_messages = false
      where agent_id = new.actor_id and object_id = new.object_id and state = 'queued' and for_messages;
    end if;
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext(w.id::text))
  from webhook w
  where w.agent_id = new.actor_id and w.workspace_id = new.workspace_id
    and w.shape = 'claude_routine' and w.enabled and w.deleted_at is null;

  insert into webhook_delivery (id, workspace_id, webhook_id, event, payload)
  select gen_random_uuid(), new.workspace_id, w.id,
         case new.reason when 'assigned' then 'agent.assigned' else 'agent.mentioned' end,
         jsonb_build_object('agent_id', g.actor_id, 'reason', new.reason::text,
                            'object_type', new.object_type::text, 'object_id', new.object_id,
                            'handle', handle, 'what', new.what, 'chain', new.chain,
                            'by_name', (select a.name from actor a where a.id = new.by_id),
                            'title', title, 'path', path)
         || case when s_for is not null
                 then jsonb_build_object('scheduled_for', s_for, 'run_now', s_now)
                 else '{}'::jsonb end
  from agent g
  join webhook w on w.agent_id = g.actor_id and w.workspace_id = g.workspace_id
    and w.enabled and w.deleted_at is null
  where g.actor_id = new.actor_id and g.workspace_id = new.workspace_id and g.deleted_at is null
    and g.reach = 'webhook'
    and (w.shape <> 'claude_routine' or (
      select count(*) from webhook_delivery d
      where d.webhook_id = w.id and d.created_at > now() - interval '1 hour') < 30);
  return new;
end $$;

/* --------------------------------------------------------- the approvals */

/* 379's, and a run held by a host is given none, and spends none. */
create or replace function approvals_for_run(p_run uuid, p_held text[]) returns text[]
  language plpgsql security definer set search_path = public, pg_temp
  as $$
declare
  r_row agent_run%rowtype;
  kinds text[];
begin
  select r.* into r_row from agent_run r
   where r.id = p_run and r.agent_id = current_actor() and r.workspace_id = current_workspace()
     and r.state = 'running' and agent_is_runner(r.agent_id);
  if not found or r_row.object_type <> 'task' or r_row.on_a_host then
    return '{}';
  end if;
  /* A press on this run's task, by its agent, in its project, used now. */
  with used as (
    update comment c set approval_used_by = r_row.id, approval_used_at = now()
     where c.object_type = 'task' and c.object_id = r_row.object_id
       and c.workspace_id = r_row.workspace_id
       and c.project_id = r_row.project_id
       and c.author_id = r_row.agent_id
       and c.approval_kind = any (p_held)
       and c.answered_at is not null and c.approval_used_at is null
       and c.closed_at is null and c.deleted_at is null
       and approval_meaning(c.choices, c.answer) = 'approve'
       and exists (select 1 from task t where t.id = c.object_id and t.deleted_at is null
                     and t.project_id = r_row.project_id)
    returning c.approval_kind
  )
  select coalesce(array_agg(distinct k order by k), '{}') into kinds from (select approval_kind as k from used) s;
  return kinds;
end $$;

/* 379's, and a standing approval answers nothing for an agent whose run is
   held by a host. */
create or replace function approval_born_answered() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.object_type = 'task' and not exists (
       select 1 from task t where t.id = new.object_id and t.project_id = new.project_id
         and t.workspace_id = new.workspace_id) then
    raise exception 'a question is on the project its task is on'
      using errcode = 'check_violation';
  end if;
  if new.closed_at is not null or new.approval_used_at is not null or new.approval_used_by is not null then
    raise exception 'a question is born open'
      using errcode = 'check_violation';
  end if;
  if new.answered_at is null and new.answer is null and new.answered_by is null and new.approval_allow is null then
    return new;
  end if;
  if new.approval_kind is null or new.approval_allow is null or new.answered_by is not null
     or agent_on_a_host_now(new.author_id)
     or approval_meaning(new.choices, new.answer) is distinct from 'approve'
     or not exists (
       select 1 from agent_allow a
       where a.id = new.approval_allow and a.taken_back_at is null
         and a.agent_id = new.author_id and a.project_id = new.project_id
         and a.kind = new.approval_kind and a.workspace_id = new.workspace_id) then
    raise exception 'a question is answered by a press, or at once by a standing approval of its agent, project and kind'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

/* ---------------------------------------------------------- a comment's */

/* 292's, and where the last change was made. */
create or replace function comment_changed_by() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT'
     or new.body is distinct from old.body
     or new.deleted_at is distinct from old.deleted_at then
    new.changed_by := current_actor();
    new.changed_on_a_host := on_a_host();
  else
    new.changed_by := old.changed_by;
    new.changed_on_a_host := old.changed_on_a_host;
  end if;
  return new;
end $$;

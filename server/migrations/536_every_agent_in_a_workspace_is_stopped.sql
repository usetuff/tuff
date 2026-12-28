/*
 * Every agent in a workspace stopped by one press, and turned back on by
 * another.
 *
 * - `workspace.agents_held_at`, `agents_held_by` — since when and by whom.
 *   Null is on. Written by `agents_hold` alone: the application's update of
 *   `workspace` is granted by column (193), and these are not granted.
 * - `agents_are_stopped(workspace)` — whether they are stopped, asked by whatever
 *   starts an agent's work: a claim, a schedule, a hook opening a run. It
 *   takes the workspace's hold, shared, for the rest of the transaction,
 *   unless they are stopped already.
 * - `agents_may_write(workspace)` — the same question for a write made as an
 *   agent or through a token, refused with `agents_held`. `db.ts` sends it
 *   first in every transaction of such a request, as it sends
 *   `auth_still_in` (317), so it is asked in one place and in the
 *   transaction of the write.
 * - `agents_hold(on)` — the press, either way: the owner, in person, never
 *   through a tool or on a workspace's own domain, asked again here. It
 *   writes the flag and a line in the Activity of each project an agent is
 *   on. No row for anybody else.
 * - `agents_hold_quiet()` — the workspace's hold, exclusive, if nobody has
 *   it now. Asked again and again after the press is committed: once it is
 *   given, every write that began before the press has landed or failed,
 *   and every later one reads the flag. Tried and never waited for, because
 *   a waiter would stop a request that holds the hold in one transaction
 *   from getting it in the next, and the press would wait on that request.
 * - `agents_hold_stop()` — the runs going: a runner's is asked to stop, as
 *   Stop asks it; one its CLI's hooks said ends at once. No `agent_stop` is
 *   written, so no agent is left stopped on a task once they are on again.
 * - `agents_hold_hush()` — what agents say they are doing goes, since
 *   nothing they send now can change it.
 * - `agents_hold_waiting()` — the runs waiting, for the screens and the
 *   runners to be told.
 * - `due_webhook_deliveries` — 456's, leaving an agent's wakes in the queue
 *   while they are stopped. `agent.stopped` still goes.
 * - `agent_hears` — 522's, with no limit on what may wait for an agent
 *   while they are stopped: the twenty-first task was given and never told.
 * - `audit_page` — 508's, with the two lines this writes.
 *
 * Rows: none changed. Locks: ACCESS EXCLUSIVE on `workspace` for the two
 * columns — nullable, no default, so no rewrite — and SHARE ROW EXCLUSIVE
 * on `actor` for the reference.
 */

set local lock_timeout = '3s';

alter table workspace
  add column agents_held_at timestamptz,
  add column agents_held_by uuid references actor(id) on delete set null;
comment on column workspace.agents_held_at is
  'Since when every agent here is stopped; null while they are on. Written by agents_hold alone.';

/* ------------------------------------------------------------ the question */

/*
 * The flag is read before the hold is asked for, and again under it. Before,
 * so that while agents are stopped nobody takes the hold and the press is
 * never kept waiting by writes that are being refused; under it, because the
 * press may have been committed in between. Each statement of a volatile
 * function reads what is committed by then.
 *
 * The two-number form with 53600 first is a key space of its own, as 317's
 * 31800 is.
 */
create function agents_are_stopped(p_workspace uuid) returns boolean
language plpgsql volatile strict security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from workspace w where w.id = p_workspace and w.agents_held_at is not null) then
    return true;
  end if;
  perform pg_advisory_xact_lock_shared(53600, hashtext(p_workspace::text));
  return exists (select 1 from workspace w where w.id = p_workspace and w.agents_held_at is not null);
end $$;
revoke all on function agents_are_stopped(uuid) from public;
grant execute on function agents_are_stopped(uuid) to tracker_app;

create function agents_may_write(p_workspace uuid) returns void
language plpgsql volatile strict security definer set search_path = public, pg_temp as $$
begin
  if agents_are_stopped(p_workspace) then
    raise exception 'agents_held';
  end if;
end $$;
revoke all on function agents_may_write(uuid) from public;
grant execute on function agents_may_write(uuid) to tracker_app;

/* --------------------------------------------------------------- the press */

/* Whoever may stop every agent here, as `can('agents.hold')` says it: the
   owner at a proved address, in person. Nobody's to run but the functions
   below. */
create function agents_hold_mine() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select current_actor() is not null and current_workspace() is not null
    and not via_tool() and not on_a_host()
    and role_in(current_workspace()) = 'owner'
    and auth_email_confirmed(current_actor()) is not false
    and not exists (select 1 from agent g where g.actor_id = current_actor())
$$;
revoke all on function agents_hold_mine() from public;

create function agents_hold(p_on boolean) returns table (changed boolean, project_ids uuid[])
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  ws uuid := current_workspace();
  me uuid := current_actor();
  v_projects uuid[];
begin
  if p_on is null or agents_hold_mine() is not true then
    return;
  end if;
  update workspace w
  set agents_held_at = case when p_on then now() end,
      agents_held_by = case when p_on then me end
  where w.id = ws and w.deleted_at is null and (w.agents_held_at is not null) <> p_on;
  if not found then
    return query select false, '{}'::uuid[];
    return;
  end if;
  with said as (
    insert into activity_event (id, workspace_id, project_id, actor_id, action, origin, meta)
    select gen_random_uuid(), ws, p.id, me,
           case when p_on then 'project.agents.hold' else 'project.agents.release' end, 'web', '{}'::jsonb
    from project p
    where p.workspace_id = ws and p.deleted_at is null
      and exists (
        select 1 from project_member pm join agent g on g.actor_id = pm.actor_id and g.deleted_at is null
        where pm.project_id = p.id and pm.deleted_at is null)
    returning activity_event.project_id
  )
  select coalesce(array_agg(said.project_id), '{}') into v_projects from said;
  return query select true, v_projects;
end $$;
revoke all on function agents_hold(boolean) from public;
grant execute on function agents_hold(boolean) to tracker_app;

create function agents_hold_quiet() returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if agents_hold_mine() is not true then
    return false;
  end if;
  return pg_try_advisory_xact_lock(53600, hashtext(current_workspace()::text));
end $$;
revoke all on function agents_hold_quiet() from public;
grant execute on function agents_hold_quiet() to tracker_app;

/*
 * The workspace's row is held shared while this runs, so agents are not
 * turned on halfway through it; turned on before it, it stops nothing.
 */
create function agents_hold_stop()
returns table (run_id uuid, agent_id uuid, project_id uuid, object_type text, object_id uuid)
language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  ws uuid := current_workspace();
  me uuid := current_actor();
  v_agent uuid;
begin
  if agents_hold_mine() is not true then
    return;
  end if;
  perform 1 from workspace w where w.id = ws and w.agents_held_at is not null for share;
  if not found then
    return;
  end if;
  /* A hooked run's agent's hook lock before its row's, in the order
     `agent_hook_heard` and `agent_run_stop` (451) take them. */
  for v_agent in
    select distinct r.agent_id from agent_run r
    where r.workspace_id = ws and r.via = 'hooks' and r.state = 'running'
    order by r.agent_id
  loop
    perform pg_advisory_xact_lock(hashtext('agent_hook:' || v_agent::text));
  end loop;
  return query
    with going as (
      select r.id from agent_run r
      where r.workspace_id = ws and r.state = 'running' and (r.stop_asked_at is null or r.via = 'hooks')
      order by r.id
      for update
    )
    update agent_run r
    set stopped_by = me, stop_asked_at = now(),
        state = case when r.via = 'hooks' then 'stopped' else r.state end,
        finished_at = case when r.via = 'hooks' then now() else r.finished_at end
    from going
    where r.id = going.id
    returning r.id, r.agent_id, r.project_id, r.object_type::text, r.object_id;
end $$;
revoke all on function agents_hold_stop() from public;
grant execute on function agents_hold_stop() to tracker_app;

create function agents_hold_hush()
returns table (agent_id uuid, project_id uuid, conversation_id uuid)
language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if agents_hold_mine() is not true then
    return;
  end if;
  /* Turned on meanwhile: what they say they are doing is true again. */
  perform 1 from workspace w where w.id = current_workspace() and w.agents_held_at is not null for share;
  if not found then
    return;
  end if;
  return query
    with said as (
      delete from agent_doing d where d.workspace_id = current_workspace()
      returning d.agent_id, d.task_id, d.conversation_id
    ), woke as (
      delete from agent_woken w where w.workspace_id = current_workspace()
      returning w.agent_id, w.conversation_id
    )
    select said.agent_id, (select t.project_id from task t where t.id = said.task_id), said.conversation_id from said
    union
    select woke.agent_id, null::uuid, woke.conversation_id from woke;
end $$;
revoke all on function agents_hold_hush() from public;
grant execute on function agents_hold_hush() to tracker_app;

create function agents_hold_waiting()
returns table (run_id uuid, agent_id uuid, project_id uuid, object_type text, object_id uuid)
language sql stable security definer set search_path = public, pg_temp as $$
  select r.id, r.agent_id, r.project_id, r.object_type::text, r.object_id
  from agent_run r
  where agents_hold_mine() and r.workspace_id = current_workspace() and r.state = 'queued'
$$;
revoke all on function agents_hold_waiting() from public;
grant execute on function agents_hold_waiting() to tracker_app;

/* ----------------------------------------------------------- what may wait */

/* As 522 has it, but for the two limits. */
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
    /* These stop agents setting each other going. While every agent here is
       stopped only people give them work, and it was promised to wait. */
    if not exists (select 1 from workspace w where w.id = new.workspace_id and w.agents_held_at is not null)
       and ((select count(*) from agent_run r
             where r.agent_id = new.actor_id and r.queued_at > now() - interval '1 hour') >= 30
            or (select count(*) from agent_run r
                where r.agent_id = new.actor_id and r.state = 'queued') >= 20) then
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
       or a blocker clearing for a task that was written or given there, or
       by the task before it in its series being finished —
       the run waiting is held so, whoever else woke it. */
    held := host_work() or (new.object_type::text = 'task'
      and ((s_for is not null and not s_now) or coalesce(new.kind, '') = 'unblocked'
           or coalesce(current_setting('app.series_wake', true), '') = new.object_id::text)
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

/* --------------------------------------------------------------- the wakes */

/* As 456 has it, with an agent's wakes left where they are while every
   agent of the workspace is stopped: not counted as tried, and due the
   moment they are on again. */
create or replace function due_webhook_deliveries(p_limit int, p_workspace uuid default null, p_each int default 10)
returns table (
  id uuid, url text, secret text, auth_enc text, shape text, event text, payload jsonb, attempts int
)
language sql volatile security definer set search_path = public, pg_temp as $$
  with spaces as (
    select distinct w.workspace_id, s.agents_held_at is not null as held
    from webhook w join workspace s on s.id = w.workspace_id
    where w.enabled and w.deleted_at is null
      and (p_workspace is null or w.workspace_id = p_workspace)
  ), chosen as (
    select x.id, x.deliver_after, x.turn
    from spaces s
    cross join lateral (
      select d.id, d.deliver_after, row_number() over (order by d.deliver_after) as turn
      from webhook_delivery d join webhook w on w.id = d.webhook_id and w.workspace_id = d.workspace_id
      where d.workspace_id = s.workspace_id and d.delivered_at is null
        and d.deliver_after <= now() and d.attempts < 10 and w.enabled
        and not (s.held and d.event in ('agent.assigned', 'agent.mentioned'))
      order by d.deliver_after
      limit greatest(p_each, 1)
    ) x
    order by x.turn, x.deliver_after
    limit p_limit
  ), picked as (
    select d.id, c.turn, c.deliver_after
    from webhook_delivery d join chosen c on c.id = d.id
    where d.delivered_at is null and d.deliver_after <= now()
    for update of d skip locked
  ), claimed as (
    update webhook_delivery d set deliver_after = now() + interval '5 minutes'
    from picked where d.id = picked.id
    returning d.id, d.workspace_id, d.webhook_id, d.event, d.payload, d.attempts
  )
  select c.id, w.url, w.secret_enc, w.authorization_enc, w.shape, c.event, c.payload, c.attempts
  from claimed c
  join picked p on p.id = c.id
  join webhook w on w.id = c.webhook_id and w.workspace_id = c.workspace_id
  order by p.turn, p.deliver_after
$$;
revoke all on function due_webhook_deliveries(int, uuid, int) from public;
grant execute on function due_webhook_deliveries(int, uuid, int) to tracker_app;

/* ----------------------------------------------------------- the audit log */

/* 508's, with every agent stopped and turned back on among the lines. */
create or replace function audit_page(p_kinds text[], p_who uuid, p_at timestamptz, p_id uuid, p_limit int)
returns table (
  id uuid, kind text, at timestamptz, ip text, user_agent text, meta jsonb, origin text,
  actor_id uuid, actor_name text, subject_id uuid, subject_name text,
  project_id uuid, project_name text
)
language sql stable security definer set search_path = public, pg_temp as $$
  with here as (
    select current_workspace() as ws where role_in(current_workspace()) = 'owner'
  ),
  lines as (
    (select s.id, s.kind, s.at, s.ip, s.user_agent, s.meta, null::text as origin, s.actor_id,
            null::uuid as project_id
     from security_event s, here
     where s.workspace_id = here.ws
       and (p_kinds is null or s.kind = any(p_kinds))
       and (p_who is null or s.actor_id = p_who
            or s.meta->>'actor_id' = p_who::text or s.meta->>'to' = p_who::text)
       and (p_at is null or s.at <= p_at)
       and (p_at is null or (s.at, s.id) < (p_at, p_id))
     order by s.at desc, s.id desc
     limit p_limit)
    union all
    (select a.id, a.action, a.at, null, null, a.meta, a.origin::text, a.actor_id, a.project_id
     from activity_event a, here
     where a.workspace_id = here.ws
       and a.action in (
         'people.remove', 'people.leave', 'people.rights',
         'project.member.add', 'project.member.remove', 'project.member.rights', 'project.leave',
         'workspace.settings',
         'project.delete', 'project.restore',
         'project.public.on', 'project.public.off', 'project.public.password',
         'slack.connect', 'slack.disconnect', 'github.install', 'github.remove',
         'agent.connect', 'agent.disconnect', 'webhook.create', 'webhook.remove',
         'webhook.update', 'agent.reach', 'agent.git_without_asking',
         'agents.hold', 'agents.release',
         'import.start', 'import.stop', 'import.end'
       )
       and (p_kinds is null or a.action = any(p_kinds))
       and (p_who is null or a.actor_id = p_who or a.meta->>'actor_id' = p_who::text)
       and (p_at is null or a.at <= p_at)
       and (p_at is null or (a.at, a.id) < (p_at, p_id))
     order by a.at desc, a.id desc
     limit p_limit)
  )
  select l.id, l.kind, l.at, l.ip, l.user_agent, l.meta, l.origin,
         l.actor_id, who.name,
         them.id, them.name,
         l.project_id, pr.name
  from (select * from lines order by at desc, id desc limit p_limit) l
  left join actor who on who.id = l.actor_id
  left join actor them on them.id = case
      when coalesce(l.meta->>'actor_id', l.meta->>'to') ~ '^[0-9a-f-]{36}$'
      then coalesce(l.meta->>'actor_id', l.meta->>'to')::uuid end
  left join project pr on pr.id = l.project_id
  order by l.at desc, l.id desc
$$;
revoke all on function audit_page(text[], uuid, timestamptz, uuid, int) from public;
grant execute on function audit_page(text[], uuid, timestamptz, uuid, int) to tracker_app;

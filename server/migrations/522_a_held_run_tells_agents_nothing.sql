/*
 * 521, after its second review.
 *
 * - `agent_wake_wait_held`, `agent_hears` — 521's, with `app.series_wake`
 *   read as the empty string where nobody set it. Unset, it is null, and
 *   null or false is null: the wait of a task written to on a host refused
 *   its row (`on_a_host` is not null), so giving that task to an agent in
 *   person, while it settles, answered 500 on a connection that never made
 *   the next of a series.
 * - `file_told_by_a_held_run`, `agent_memory_by_a_held_run` — the floor
 *   under `can()`: an agent whose run is held by a host changes no document
 *   for agents and no memory, its own included. Later runs that are not
 *   held read both before anything else. The words are known by the
 *   document's version and revision: a comment's mark in the body moves
 *   neither, and a held agent may still comment.
 * - `agent_switch_went_off` — the agent's switch turned off takes the leave
 *   from its runs going (`agent_run.git_without_asking`), as the runner
 *   does, which does not give it back when the switch goes on again. When
 *   is `git_held_again_at`; the runner is told in its next hello, so
 *   `agent_run_let_push` counts such a run as let push until its machine
 *   has said hello since, and ten seconds more.
 *
 * Rows: none changed; the new column is null for the rows there are. Runs
 * claimed before 521 read as claimed without leave until they end. Locks:
 * ACCESS EXCLUSIVE on `agent_run`, SHARE ROW EXCLUSIVE on `agent`, `file`
 * and `agent_memory` for the triggers, until this file commits.
 */

set local lock_timeout = '3s';

/* ------------------------------------------------- a wake that waits */

create or replace function agent_wake_wait_held() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.on_a_host := coalesce(new.on_a_host, false) or host_work()
    or (coalesce(current_setting('app.series_wake', true), '') = new.task_id::text
        and exists (select 1 from task t where t.id = new.task_id and t.on_a_host));
  if tg_op = 'UPDATE' then
    new.on_a_host := new.on_a_host or old.on_a_host;
  end if;
  return new;
end $$;

/* ------------------------------------------------- the switch turned off */

alter table agent_run add column git_held_again_at timestamptz;
comment on column agent_run.git_held_again_at is
  'When its agent''s switch went off under it: held again from the runner''s next hello.';

create or replace function agent_run_held_by_a_host() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  before_it record;
begin
  if tg_op = 'INSERT' then
    new.on_a_host := new.on_a_host or host_work();
    new.git_without_asking := false;
    new.git_held_again_at := null;
    return new;
  end if;
  new.on_a_host := old.on_a_host or new.on_a_host;
  new.after_a_host := old.after_a_host or new.after_a_host;
  /* Lowered while it goes and never raised: `agent_switch_went_off`. */
  new.git_without_asking := old.git_without_asking and new.git_without_asking;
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
  /* And whether it goes without asking, once and for the whole run. */
  if old.state = 'queued' and new.state = 'running' then
    new.git_without_asking := not new.trial and not new.on_a_host and not new.after_a_host and exists (
      select 1 from agent g
      where g.actor_id = new.agent_id and g.workspace_id = new.workspace_id and g.deleted_at is null
        and g.git_without_asking);
  end if;
  return new;
end $$;

create function agent_switch_went_off() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update agent_run set git_without_asking = false, git_held_again_at = now()
  where agent_id = new.actor_id and workspace_id = new.workspace_id and state = 'running' and git_without_asking;
  return null;
end $$;
revoke all on function agent_switch_went_off() from public;
create trigger agent_switch_went_off after update of git_without_asking on agent
  for each row when (old.git_without_asking and not new.git_without_asking)
  execute function agent_switch_went_off();

create or replace function agent_run_let_push(p_workspace uuid, p_agent uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from agent_run r
    where r.agent_id = p_agent and r.workspace_id = p_workspace and r.state = 'running' and not r.trial and not r.on_a_host
      and (r.git_without_asking
           or (r.git_held_again_at is not null and not exists (
                 select 1 from agent_runner p
                 where p.agent_id = r.agent_id and p.hello_at > r.git_held_again_at + interval '10 seconds'))
           or exists (select 1 from comment u where u.approval_used_by = r.id and u.workspace_id = p_workspace)))
$$;

/* --------------------------------------------------- what agents are told */

create function file_told_by_a_held_run() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if (new.name, new.version, new.rev, new.for_agents, new.audience, new.deleted_at)
       is distinct from (old.name, old.version, old.rev, old.for_agents, old.audience, old.deleted_at)
     and agent_on_a_host_now(current_actor())
     and (old.for_agents or new.for_agents
          or exists (select 1 from agent_memory m where m.workspace_id = new.workspace_id and m.file_id = new.id)) then
    raise exception 'a run held by a workspace''s own domain does not change what agents are told'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
revoke all on function file_told_by_a_held_run() from public;
create trigger file_told_by_a_held_run
  before update of name, body, version, rev, for_agents, audience, deleted_at on file
  for each row execute function file_told_by_a_held_run();

create function agent_memory_by_a_held_run() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if agent_on_a_host_now(current_actor()) then
    raise exception 'a run held by a workspace''s own domain does not change what agents are told'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
revoke all on function agent_memory_by_a_held_run() from public;
create trigger agent_memory_by_a_held_run before insert or update on agent_memory
  for each row execute function agent_memory_by_a_held_run();

/* ------------------------------------------------------------- the wake */

/* 521's, and a setting nobody made is no series. */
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

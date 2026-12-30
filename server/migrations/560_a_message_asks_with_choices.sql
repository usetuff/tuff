/*
 * An agent asks in a conversation, and a person answers with one press, the agent questions spec, and
 *
 * What a comment has had since 254, 374 and 472, on a message: its choices,
 * who it was asked of, the answer, an approval's own fields, and a question
 * folded without an answer. Nothing else about a message changes.
 *
 * The one check of who may answer is `may_answer_in_room`; the trigger asks
 * it of every write of an answer, not only of `answer_message`, because
 * `msg_update` lets whoever is in a room write to its rows.
 *
 * Rows: none written — every column is added empty. Locks: ACCESS EXCLUSIVE
 * on `message` for the columns and the constraint, asked for no longer than
 * three seconds; the constraint is `not valid`, so nothing is scanned (every
 * row there is has none of these). The index is 561's, `concurrently`. The
 * same lock on `agent_run`, for two columns with no rewrite.
 *
 * No foreign keys: `on delete` for a person, a run or a standing approval
 * would read a million messages for each one deleted. The four ids are
 * written only through the trigger below, which holds them to the caller, a
 * run going and a live standing approval; one that is gone reads as nobody.
 */
set local lock_timeout = '3s';

alter table message
  add column choices jsonb,
  add column asked uuid[],
  add column answer smallint,
  add column answer_text text,
  add column answered_by uuid,
  add column answered_at timestamptz,
  add column approval_kind text,
  add column approval_what text,
  add column approval_ref text,
  add column approval_allow uuid,
  add column approval_used_by uuid,
  add column approval_used_at timestamptz,
  add column closed_at timestamptz,
  add column closed_by uuid,
  add column closed_why text;

alter table message add constraint message_question_shape check (
  (choices is null
   and num_nonnulls(asked, answer, answer_text, answered_by, answered_at, approval_kind, approval_what, approval_ref,
                    approval_allow, approval_used_by, approval_used_at, closed_at, closed_by, closed_why) = 0)
  or (
    choices is not null
    /* Somebody's own words, said once: not a forward, a line about the
       group, a webhook's, one brought across, or a reply shown twice. */
    and forwarded is null and notice is null and hook_id is null and said_as is null and not also_in_room
    and jsonb_typeof(choices) = 'array'
    and jsonb_array_length(choices) between 2 and 4
    and asked is not null and cardinality(asked) between 1 and 10
    and ((answer is null and answer_text is null and answered_at is null and answered_by is null)
         or (answered_at is not null and (answer is null) <> (answer_text is null)
             and (answer is null or (answer >= 0 and answer < jsonb_array_length(choices)))))
    and (answer_text is null or (approval_kind is null and char_length(answer_text) between 1 and 500))
    and ((approval_kind is null and num_nonnulls(approval_what, approval_ref, approval_allow, approval_used_by, approval_used_at) = 0)
         or (approval_kind is not null
             and char_length(approval_kind) <= 60
             and approval_kind ~ '^[a-z][a-z0-9_-]{0,29}(\.[a-z0-9_-]{1,30}){0,3}$'
             and approval_what is not null and char_length(approval_what) between 1 and 200
             and (approval_ref is null or approval_ref ~ '^[A-Za-z0-9._/:@+-]{1,100}$')
             and (approval_used_at is null) = (approval_used_by is null)
             and (approval_used_at is null or answered_at is not null)))
    and (closed_at is null) = (closed_why is null)
    and (closed_why is null or closed_why in ('replaced', 'closed'))
    and (closed_at is null or answered_at is null)
  )
) not valid;

/*
 * Where in a room a run was started from: the thread, by its first message;
 * the room's own id for its line; null for anything else, and for a run
 * nobody can say it of, which is then given no approval. And the answers
 * given in other threads while this run waited: one run waits for an agent
 * in a room, so those start theirs when it is over
 * (`agent_run_next_answer`) — `[{ "id": message, "held": given on the
 * workspace's own domain }]`.
 */
alter table agent_run
  add column room_thread uuid,
  add column owed jsonb not null default '[]';

/* ------------------------------------------------- who may be asked, answer */

/*
 * Whether somebody else can open a room the person asking can open — as
 * `visible_conversations` would answer them, so an agent asks nobody who
 * could not see the question. False for a room out of the asker's sight.
 */
create function may_read_room(p_actor uuid, p_room uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_room in (select visible_conversations()) and exists (
    select 1 from conversation c
    join membership m on m.workspace_id = c.workspace_id and m.actor_id = p_actor
      and m.deleted_at is null and m.joined_at is not null
    where c.id = p_room
      and (c.project_id is null or m.role = 'owner'
           or exists (select 1 from project_member pm
                      where pm.project_id = c.project_id and pm.actor_id = p_actor and pm.deleted_at is null))
      and ((c.project_id is not null and not c.chosen)
           or exists (select 1 from conversation_member cm
                      where cm.conversation_id = c.id and cm.actor_id = p_actor
                        and cm.deleted_at is null and cm.joined_at is not null)))
$$;
revoke all on function may_read_room(uuid, uuid) from public;
grant execute on function may_read_room(uuid, uuid) to tracker_app;

/*
 * Whether the person asking may answer this agent's approvals in this room
 * — a task's rule (`may_answer_approval`), asked of a room they can open
 * now. In a project's room: whoever connected the agent, or runs that
 * project. In a direct or group chat, or a channel outside every project,
 * nobody runs a project: whoever connected the agent, or the workspace's
 * owner — the two who answer its approvals in every project. Never an
 * agent, never a tool's request.
 */
create function may_answer_in_room(p_agent uuid, p_room uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select current_actor() is not null
    and not via_tool()
    and not exists (select 1 from agent g where g.actor_id = current_actor())
    and p_room in (select visible_conversations())
    and (agent_may_be_managed(p_agent)
         or exists (select 1 from conversation c
                    where c.id = p_room
                      and case when c.project_id is null then role_in(c.workspace_id) = 'owner'
                               else manages_project(c.project_id) end))
$$;
revoke all on function may_answer_in_room(uuid, uuid) from public;
grant execute on function may_answer_in_room(uuid, uuid) to tracker_app;

/* ---------------------------------------------------- what a question is */

/*
 * Written: only by an agent, open — or an approval answered at once by a
 * live standing approval of its agent, its room's project and its kind,
 * never while its work is held by the workspace's own domain (517). An
 * approval's choices are the server's: outside a project there is no Approve
 * always, a standing approval being a project's.
 */
create function message_asks() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  p uuid;
begin
  select c.project_id into p from conversation c
   where c.id = new.conversation_id and c.workspace_id = new.workspace_id;
  if not found then
    raise exception 'a question is in a room of its workspace';
  end if;
  if not exists (select 1 from agent g where g.actor_id = new.author_id and g.workspace_id = new.workspace_id) then
    raise exception 'only an agent asks a question with choices';
  end if;
  if new.approval_kind is not null and new.choices is distinct from
       (case when p is null then approval_choices('git.push') else approval_choices(new.approval_kind) end) then
    raise exception 'an approval has the choices the server gives it';
  end if;
  if new.closed_at is not null or new.approval_used_at is not null then
    raise exception 'a question is born open';
  end if;
  if new.answered_at is null and new.approval_allow is null then
    return new;
  end if;
  if new.approval_kind is null or new.approval_allow is null or new.answered_by is not null
     or agent_on_a_host_now(new.author_id)
     or approval_meaning(new.choices, new.answer) is distinct from 'approve'
     or not exists (
       select 1 from agent_allow a
       where a.id = new.approval_allow and a.taken_back_at is null
         and a.agent_id = new.author_id and a.project_id = p
         and a.kind = new.approval_kind and a.workspace_id = new.workspace_id) then
    raise exception 'a question is answered by a press, or at once by a standing approval of its agent, project and kind';
  end if;
  return new;
end $$;
create trigger message_asks
  before insert on message
  for each row
  when (new.choices is not null)
  execute function message_asks();

/*
 * Whether a run ended just now, in this very transaction, without its
 * runner ever having been heard of on it: put back with nowhere to go
 * (`agent_run_put_back`). The one time an approval used is given back.
 */
create function agent_run_never_started(p_run uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from agent_run r
    where r.id = p_run and r.agent_id = current_actor() and r.workspace_id = current_workspace()
      and r.state in ('failed', 'stopped') and r.finished_at = now() and r.started_at < now() and r.heard_at is null
      and not exists (select 1 from agent_run_step s where s.run_id = r.id))
$$;
revoke all on function agent_run_never_started(uuid) from public;

/*
 * Kept as it was asked, answered once by a person who may, closed once by
 * the agent that asked, and used once by a run of that agent in its thread.
 * Deleted, none of the three.
 */
create function message_question_stays() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.choices is null then
    raise exception 'a message does not become a question';
  end if;
  if new.choices is distinct from old.choices
     or new.asked is distinct from old.asked
     or new.author_id is distinct from old.author_id
     or new.conversation_id is distinct from old.conversation_id
     or new.parent_id is distinct from old.parent_id
     or new.approval_kind is distinct from old.approval_kind
     or new.approval_what is distinct from old.approval_what
     or new.approval_ref is distinct from old.approval_ref
     or new.approval_allow is distinct from old.approval_allow
     or (old.approval_kind is not null and new.body is distinct from old.body) then
    raise exception 'a question keeps what it asked, of whom and where';
  end if;

  if new.answer is distinct from old.answer
     or new.answer_text is distinct from old.answer_text
     or new.answered_by is distinct from old.answered_by
     or new.answered_at is distinct from old.answered_at then
    if old.answered_at is not null or old.closed_at is not null or old.deleted_at is not null or new.answered_at is null then
      raise exception 'a question is answered once, while it is open';
    end if;
    if current_actor() is null or new.answered_by is distinct from current_actor() or via_tool()
       or exists (select 1 from agent g where g.actor_id = current_actor())
       or old.conversation_id not in (select visible_conversations()) then
      raise exception 'a question is answered by a person in its room, pressing it themselves' using errcode = '42501';
    end if;
    if old.approval_kind is not null and not may_answer_in_room(old.author_id, old.conversation_id) then
      raise exception 'an approval is answered by whoever connected the agent or runs the project, in person'
        using errcode = '42501';
    end if;
    if new.answer_text is not null and not agent_takes_from(old.author_id, current_actor()) then
      raise exception 'an answer in words is from somebody the agent takes work from' using errcode = '42501';
    end if;
  end if;

  if new.approval_used_by is distinct from old.approval_used_by
     or new.approval_used_at is distinct from old.approval_used_at then
    if new.approval_used_by is null and new.approval_used_at is null and agent_run_never_started(old.approval_used_by) then
      /* Given back by a run that never started. */
      null;
    elsif old.approval_used_at is not null or old.deleted_at is not null
       or new.approval_used_by is null or new.approval_used_at is null
       or current_actor() is distinct from old.author_id
       or approval_meaning(old.choices, old.answer) is null
       or approval_meaning(old.choices, old.answer) not in ('approve', 'always')
       or not exists (
         select 1 from agent_run r
         where r.id = new.approval_used_by and r.agent_id = old.author_id
           and r.object_type = 'conversation' and r.object_id = old.conversation_id and r.state = 'running'
           and r.room_thread = coalesce(old.parent_id, old.conversation_id)) then
      raise exception 'an approval is used once, by a run of the agent that asked, in its thread';
    end if;
  end if;

  if new.closed_at is distinct from old.closed_at
     or new.closed_by is distinct from old.closed_by
     or new.closed_why is distinct from old.closed_why then
    if old.closed_at is not null or old.answered_at is not null or old.deleted_at is not null
       or current_actor() is distinct from old.author_id
       or new.closed_by is distinct from old.author_id then
      raise exception 'a question is closed once, by whoever asked it, before it is answered';
    end if;
  end if;
  return new;
end $$;
create trigger message_question_stays
  before update on message
  for each row
  when (old.choices is not null or new.choices is not null)
  execute function message_question_stays();

/* -------------------------------------------------------------- answering */

/*
 * An answer to a question in a room, an approval's or any other's: a choice,
 * or words when it is not an approval. The question is the agent's message,
 * so a definer writes the answer's four columns and nothing else; which rule
 * holds is read here from the row, never said by the caller. The application
 * has asked `can()` first.
 *
 * Answers 'done', 'answered', 'closed', 'out_of_range', 'not_taking' (words
 * from somebody the agent takes no work from), 'forbidden' for somebody in
 * the room who may not answer an approval, and 'missing' for anything else.
 */
create function answer_message(q uuid, pick int, said text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  m message%rowtype;
  p uuid;
  words text := nullif(btrim(said), '');
begin
  if current_actor() is null or via_tool() or exists (select 1 from agent g where g.actor_id = current_actor()) then
    return 'missing';
  end if;
  select x.* into m from message x
   where x.id = q and x.deleted_at is null and x.choices is not null
     and x.workspace_id = current_workspace()
     and x.conversation_id in (select visible_conversations())
   for update;
  if not found then
    return 'missing';
  end if;
  if m.approval_kind is not null and not may_answer_in_room(m.author_id, m.conversation_id) then
    return 'forbidden';
  end if;
  if m.answered_at is not null then
    return 'answered';
  end if;
  if m.closed_at is not null then
    return 'closed';
  end if;
  if (pick is null) = (words is null)
     or (pick is not null and (pick < 0 or pick >= jsonb_array_length(m.choices)))
     or (words is not null and (m.approval_kind is not null or char_length(words) > 500)) then
    return 'out_of_range';
  end if;
  if words is not null and not agent_takes_from(m.author_id, current_actor()) then
    return 'not_taking';
  end if;
  update message set answer = pick, answer_text = words, answered_by = current_actor(), answered_at = now()
   where id = q;
  if m.approval_kind is not null and approval_meaning(m.choices, pick) = 'always' then
    select c.project_id into p from conversation c where c.id = m.conversation_id;
    /* `question_id` names a comment; this one is found by who and when. */
    insert into agent_allow (id, workspace_id, agent_id, project_id, kind, made_by)
    values (gen_random_uuid(), m.workspace_id, m.author_id, p, m.approval_kind, current_actor())
    on conflict (agent_id, project_id, kind) where taken_back_at is null do nothing;
  end if;
  return 'done';
end $$;
revoke all on function answer_message(uuid, int, text) from public;
grant execute on function answer_message(uuid, int, text) to tracker_app;

/* ------------------------------------------------------- what a run may do */

/*
 * The thread a run in a room was started from, read from what was said as
 * it was queued: the message its note is about, or the question answered
 * (`sayingTo`, `app.said_answer`).
 */
create function agent_run_in_thread() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_said text := coalesce(nullif(current_setting('app.said_answer', true), ''), nullif(current_setting('app.said_message', true), ''));
begin
  if new.room_thread is null and v_said ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select coalesce(m.parent_id, m.conversation_id) into new.room_thread from message m
    where m.id = v_said::uuid and m.conversation_id = new.object_id and m.workspace_id = new.workspace_id;
  end if;
  return new;
end $$;
create trigger agent_run_in_thread
  before insert on agent_run
  for each row
  when (new.object_type = 'conversation')
  execute function agent_run_in_thread();

/*
 * An answer whose wake met a run waiting for another thread: it is owed a
 * run of its own after that one. Fires after `agent_hears` on the same note,
 * which queued one for this thread when none was waiting, under the queue's
 * lock.
 */
create function agent_run_owes_an_answer() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_said text := nullif(current_setting('app.said_answer', true), '');
begin
  if v_said is null or v_said !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return null;
  end if;
  perform pg_advisory_xact_lock(hashtext('agent_run:' || new.actor_id::text));
  update agent_run r
  set owed = r.owed || jsonb_build_array(jsonb_build_object('id', m.id, 'held', host_work()))
  from message m
  where m.id = v_said::uuid and m.conversation_id = new.object_id and m.workspace_id = new.workspace_id
    and m.author_id = new.actor_id and m.answered_at is not null
    and r.agent_id = new.actor_id and r.object_id = new.object_id and r.state = 'queued'
    and r.room_thread is distinct from coalesce(m.parent_id, m.conversation_id);
  return null;
end $$;
create trigger agent_run_owes_an_answer
  after insert on notification
  for each row
  when (new.kind = 'answered' and new.object_type = 'conversation')
  execute function agent_run_owes_an_answer();

/*
 * That run is over — done, failed, or stopped before it was taken: the
 * oldest answer it owed starts one, which owes the rest. Not one deleted
 * since, nor an approval used by then; nothing for an agent that is no
 * runner any more or is out of the room, and no more an hour than any wake
 * (`agent_hears`), past which the approval stays unspent for the thread's
 * next run.
 */
create function agent_run_next_answer() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  waits jsonb;
  first_ record;
  project uuid;
  queued uuid;
  its_thread uuid;
begin
  if new.error_code in ('disconnected', 'reach_changed')
     or exists (select 1 from workspace w where w.id = new.workspace_id and w.plan = 'solo')
     or not exists (
       select 1 from agent g
       where g.actor_id = new.agent_id and g.workspace_id = new.workspace_id and g.deleted_at is null
         and g.stopped_at is null and g.reach = 'runner') then
    return null;
  end if;
  select c.project_id into project from conversation c
  where c.id = new.object_id and c.workspace_id = new.workspace_id and c.deleted_at is null
    and (c.project_id is null or exists (
      select 1 from project_member pm
      where pm.project_id = c.project_id and pm.actor_id = new.agent_id and pm.deleted_at is null))
    and ((c.project_id is not null and not c.chosen) or exists (
      select 1 from conversation_member cm
      where cm.conversation_id = c.id and cm.actor_id = new.agent_id and cm.deleted_at is null and cm.joined_at is not null));
  if not found then
    return null;
  end if;
  /* The queue's lock, as `agent_run_messages_fall_back` takes it. Not for a
     run that never started: `agent_run_stop` holds its row already, and a
     wake holding the lock may be waiting for that. */
  if old.state = 'running' then
    perform pg_advisory_xact_lock(hashtext('agent_run:' || new.agent_id::text));
  end if;
  select r.id, r.room_thread into queued, its_thread from agent_run r
  where r.agent_id = new.agent_id and r.object_id = new.object_id and r.state = 'queued';

  select coalesce(jsonb_agg(o.x order by o.n), '[]') into waits
  from jsonb_array_elements(new.owed) with ordinality o(x, n)
  join message m on m.id = (o.x->>'id')::uuid
  where m.deleted_at is null and m.answered_at is not null and m.approval_used_at is null
    and (queued is null or its_thread is distinct from coalesce(m.parent_id, m.conversation_id));
  if waits = '[]' then
    return null;
  end if;
  if queued is not null then
    update agent_run set owed = owed || waits where id = queued;
    return null;
  end if;
  if (select count(*) from agent_run r
      where r.agent_id = new.agent_id and r.queued_at > now() - interval '1 hour') >= 30
     or (select count(*) from agent_run r
         where r.agent_id = new.agent_id and r.state = 'queued') >= 20 then
    return null;
  end if;

  select m.answered_by, coalesce(m.parent_id, m.conversation_id) as thread into first_
  from message m where m.id = (waits->0->>'id')::uuid;
  insert into agent_run (id, workspace_id, agent_id, project_id, object_type, object_id, reason,
                         by_id, chain, title, path, room_thread, on_a_host, owed)
  select gen_random_uuid(), new.workspace_id, new.agent_id, project, new.object_type, new.object_id, 'answered',
         first_.answered_by, 0, new.title, new.path, first_.thread,
         /* Held when an answer it starts for was given on the workspace's own domain. */
         coalesce(bool_or((o.x->>'held')::boolean) filter (where coalesce(m.parent_id, m.conversation_id) = first_.thread), false),
         coalesce(jsonb_agg(o.x order by o.n) filter (where coalesce(m.parent_id, m.conversation_id) <> first_.thread), '[]')
  from jsonb_array_elements(waits) with ordinality o(x, n)
  join message m on m.id = (o.x->>'id')::uuid
  on conflict (agent_id, object_id) where state = 'queued' do update set owed = agent_run.owed || waits
  returning id into queued;
  perform pg_notify('realtime', json_build_object(
    'topic', 'runner:' || new.agent_id, 'kind', 'run.queued', 'payload', json_build_object('run_id', queued))::text);
  return null;
end $$;
create trigger agent_run_next_answer
  after update of state on agent_run
  for each row
  when (old.state in ('queued', 'running') and new.state in ('done', 'failed', 'stopped') and new.owed <> '[]')
  execute function agent_run_next_answer();

/*
 * As migration 517's, and a run started from a room takes what was approved
 * in the thread it was started from, or on the room's own line when it was
 * started there: by its agent, not used before. A run on a task takes
 * nothing approved in a room, nor the other way about.
 */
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
  if not found or r_row.object_type not in ('task', 'conversation') or r_row.on_a_host then
    return '{}';
  end if;
  if r_row.object_type = 'conversation' then
    with used as (
      update message m set approval_used_by = r_row.id, approval_used_at = now()
       where m.conversation_id = r_row.object_id
         and coalesce(m.parent_id, m.conversation_id) = r_row.room_thread
         and m.workspace_id = r_row.workspace_id
         and m.author_id = r_row.agent_id
         and m.choices is not null
         and m.approval_kind = any (p_held)
         and m.answered_at is not null and m.approval_used_at is null
         and m.closed_at is null and m.deleted_at is null
         and approval_meaning(m.choices, m.answer) = 'approve'
         and exists (select 1 from conversation c where c.id = m.conversation_id and c.deleted_at is null
                       and c.project_id is not distinct from r_row.project_id)
      returning m.approval_kind
    )
    select coalesce(array_agg(distinct k order by k), '{}') into kinds from (select approval_kind as k from used) s;
    return kinds;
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

/*
 * What people wrote in other threads and was waiting on a run that turned
 * out to hold an approval: moved to a run of its own behind it, so nobody's
 * words but its own thread's are in the prompt of a run that may push.
 * Asked by the claim, for the run it is taking.
 */
create function agent_run_sets_aside(p_run uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  x agent_run;
  other uuid[];
  behind uuid;
begin
  select r.* into x from agent_run r
  where r.id = p_run and r.agent_id = current_actor() and r.workspace_id = current_workspace()
    and r.state = 'running' and r.object_type = 'conversation';
  if not found then
    return;
  end if;
  select array_agg(h.id order by h.handed_at, h.id) into other
  from agent_run_message h join message m on m.id = h.message_id
  where h.run_id = p_run and h.taken_at is null and h.removed_at is null and h.fell_back_at is null
    and coalesce(m.parent_id, m.conversation_id) is distinct from x.room_thread;
  if other is null then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtext('agent_run:' || x.agent_id::text));
  /* Not counted against the hour's thirty: these messages were let in already. */
  insert into agent_run (id, workspace_id, agent_id, project_id, object_type, object_id, reason,
                         by_id, chain, title, path, room_thread, for_messages, on_a_host)
  select gen_random_uuid(), x.workspace_id, x.agent_id, x.project_id, x.object_type, x.object_id, 'mentioned',
         h.by_id, h.chain, x.title, x.path, coalesce(m.parent_id, m.conversation_id), true,
         exists (select 1 from agent_run_message o where o.id = any (other) and o.on_a_host)
  from agent_run_message h join message m on m.id = h.message_id
  where h.id = other[1]
  on conflict (agent_id, object_id) where state = 'queued' do nothing;
  select r.id into behind from agent_run r
  where r.agent_id = x.agent_id and r.object_id = x.object_id and r.state = 'queued';
  update agent_run_message set run_id = behind
  where id = any (other)
    and not exists (select 1 from agent_run_message z where z.run_id = behind and z.message_id = agent_run_message.message_id);
  perform pg_notify('realtime', json_build_object(
    'topic', 'runner:' || x.agent_id, 'kind', 'run.queued', 'payload', json_build_object('run_id', behind))::text);
  perform agent_run_said(behind);
end $$;
revoke all on function agent_run_sets_aside(uuid) from public;
grant execute on function agent_run_sets_aside(uuid) to tracker_app;

/*
 * The approvals a run took and never had the chance to use, unspent again:
 * the person who pressed is not asked twice for work that never began. In a
 * room, a run of another thread waiting there owes them one of their own.
 */
create function agent_run_gives_back(p_run uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not agent_run_never_started(p_run) then
    return;
  end if;
  update comment set approval_used_by = null, approval_used_at = null
  where approval_used_by = p_run and deleted_at is null;
  with back as (
    update message m set approval_used_by = null, approval_used_at = null
    from agent_run x
    where x.id = p_run and x.object_type = 'conversation' and m.conversation_id = x.object_id
      and m.choices is not null and m.approval_used_by = p_run and m.deleted_at is null
    returning m.id, m.conversation_id, coalesce(m.parent_id, m.conversation_id) as thread, m.answered_at
  )
  update agent_run r
  set owed = r.owed || (select jsonb_agg(jsonb_build_object('id', b.id, 'held', false) order by b.answered_at) from back b)
  from agent_run x
  where x.id = p_run and x.state = 'failed'
    and r.agent_id = x.agent_id and r.object_id = x.object_id and r.state = 'queued'
    and r.room_thread is distinct from x.room_thread
    and exists (select 1 from back);
end $$;
revoke all on function agent_run_gives_back(uuid) from public;

/* As migration 528's, and what the run was approved is given back when it
   ends here, having never started. */
create or replace function agent_run_put_back(p_run uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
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
    perform agent_run_gives_back(p_run);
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
    /* What it was approved goes to the run behind, or in a room, when that
       one is another thread's, to a run of its own after it. */
    perform agent_run_gives_back(p_run);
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

/* As migration 453's, and an approval is given back by a run that never
   started. */
create or replace function approval_stays_as_asked() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.approval_kind is not null and (
       new.body is distinct from old.body
       or new.approval_kind is distinct from old.approval_kind
       or new.approval_what is distinct from old.approval_what
       or new.approval_ref is distinct from old.approval_ref
       or (new.approval_allow is distinct from old.approval_allow and new.approval_allow is not null)) then
    raise exception 'an approval keeps what it asked'
      using errcode = 'check_violation';
  end if;
  if old.approval_kind is null and new.approval_kind is not null then
    raise exception 'a comment does not become an approval'
      using errcode = 'check_violation';
  end if;
  /* The run it was used by, deleted: the use stays, said by its time. */
  if new.approval_used_by is null and old.approval_used_by is not null
     and new.approval_used_at is not distinct from old.approval_used_at then
    null;
  /* Given back by a run that never started. */
  elsif new.approval_used_by is null and new.approval_used_at is null and agent_run_never_started(old.approval_used_by) then
    null;
  elsif new.approval_used_by is distinct from old.approval_used_by
     or new.approval_used_at is distinct from old.approval_used_at then
    if old.approval_used_at is not null
       or new.approval_used_by is null or new.approval_used_at is null
       or current_actor() is distinct from old.author_id
       or approval_meaning(old.choices, old.answer) not in ('approve', 'always')
       or old.closed_at is not null
       or not exists (
         select 1 from agent_run r
         where r.id = new.approval_used_by and r.agent_id = old.author_id
           and r.object_type = 'task' and r.object_id = old.object_id and r.state = 'running') then
      raise exception 'an approval is used once, by a run of the agent that asked, on its task'
        using errcode = 'check_violation';
    end if;
  end if;
  /* Who closed it, gone: it stays closed. */
  if new.closed_by is null and old.closed_by is not null
     and new.closed_at is not distinct from old.closed_at and new.closed_why is not distinct from old.closed_why
     and new.closed_pull is not distinct from old.closed_pull
     and new.closed_login is not distinct from old.closed_login then
    null;
  elsif new.closed_at is distinct from old.closed_at
     or new.closed_by is distinct from old.closed_by
     or new.closed_why is distinct from old.closed_why
     or new.closed_pull is distinct from old.closed_pull
     or new.closed_login is distinct from old.closed_login then
    if new.closed_why = 'merged' and new.closed_by is null then
      /* Merged on GitHub: the worker's alone, on a pull request GitHub said
         is merged, of the approval's task, under its project's live link. */
      if session_user <> 'tracker_worker'
         or old.closed_at is not null
         or (old.answered_at is not null and old.approval_used_at is not null)
         or old.approval_kind is distinct from 'github.merge'
         or old.object_type <> 'task'
         or new.closed_at is null
         or new.closed_pull is null
         or not exists (
           select 1 from github_pull_task pt
           join github_pull p on p.id = pt.pull_id
           join task t on t.id = pt.task_id
           join github_link l on l.id = p.link_id
           where pt.task_id = old.object_id and p.state = 'merged' and p.number = new.closed_pull
             and l.project_id = t.project_id and l.workspace_id = t.workspace_id
             and l.deleted_at is null and l.stopped_at is null) then
        raise exception 'a merge approval is folded by GitHub only by the worker, after GitHub said that pull request of its task merged'
          using errcode = 'check_violation';
      end if;
    elsif new.closed_why = 'merged' then
      if old.closed_at is not null
         or (old.answered_at is not null and old.approval_used_at is not null)
         or old.approval_kind is distinct from 'github.merge'
         or old.object_type <> 'task'
         or new.closed_at is null
         or new.closed_pull is null
         or new.closed_login is not null
         or current_actor() is null
         or new.closed_by is distinct from current_actor()
         or via_tool()
         or exists (select 1 from agent g where g.actor_id = current_actor())
         or not exists (
           select 1 from github_pull_task pt join github_pull p on p.id = pt.pull_id
           where pt.task_id = old.object_id and p.state = 'merged' and p.merged_by = current_actor()
             and p.number = new.closed_pull) then
        raise exception 'a merge approval is folded only by the person who merged a pull request of its task here'
          using errcode = 'check_violation';
      end if;
    elsif old.closed_at is not null or old.answered_at is not null
       or new.closed_pull is not null
       or new.closed_login is not null
       or current_actor() is distinct from old.author_id
       or new.closed_by is distinct from old.author_id then
      raise exception 'a question is closed once, by whoever asked it, before it is answered'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;

/* As migration 536's, and what is said in another thread than its own to a
   run holding an approval waits for the next run. */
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
  going_thread uuid;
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
      select r.id, r.listening, r.on_a_host, r.room_thread into going, going_listens, going_held, going_thread from agent_run r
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
        /* Nor what is said in another thread of the room to a run holding an
           approval: that was given in its own, by somebody else. */
        if delivery = 'now' and going_thread is not null and said_msg is not null
           and going_thread is distinct from (
             select coalesce(m.parent_id, m.conversation_id) from message m where m.id = said_msg)
           and exists (
             select 1 from message u
             where u.conversation_id = new.object_id and u.choices is not null and u.approval_used_by = going) then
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

/* As migration 524's, and a run that took an approval given in its room may
   push as one that took it on its task. */
create or replace function agent_run_let_push(p_workspace uuid, p_agent uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from agent_run r
    where r.agent_id = p_agent and r.workspace_id = p_workspace and r.state = 'running' and not r.trial and not r.on_a_host
      and (r.git_without_asking
           or r.git_held_again_at is not null
           or exists (select 1 from comment u where u.approval_used_by = r.id and u.workspace_id = p_workspace)
           or (r.object_type = 'conversation' and exists (
                 select 1 from message u
                 where u.conversation_id = r.object_id and u.choices is not null and u.approval_used_by = r.id))))
$$;

/* An answer given on the workspace's own domain — `answer_from_a_host` (521)
   for a question in a room: refused while the agent has a run that may push,
   and otherwise its work is held from here on. */
create function answer_message_from_a_host(p_message uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  asker uuid;
  ws uuid;
  room uuid;
begin
  select m.author_id, m.workspace_id, m.conversation_id into asker, ws, room from message m
  where m.id = p_message and m.workspace_id = current_workspace() and m.choices is not null
    and m.deleted_at is null and m.answered_at is null and m.closed_at is null
    and m.conversation_id in (select visible_conversations());
  if not found or not on_a_host() then
    return true;
  end if;
  if agent_run_let_push(ws, asker) then
    return false;
  end if;
  perform agent_work_from_a_host(ws, room);
  perform 1 from agent_run r
  where r.agent_id = asker and r.workspace_id = ws and r.state = 'running' and not r.trial
  order by r.id for update;
  /* One claimed since the question above. */
  if agent_run_let_push(ws, asker) then
    return false;
  end if;
  update agent_run set on_a_host = true
  where agent_id = asker and workspace_id = ws and state = 'running' and not trial and not on_a_host;
  return true;
end $$;
revoke all on function answer_message_from_a_host(uuid) from public;
grant execute on function answer_message_from_a_host(uuid) to tracker_app;

/*
 * A task given to an agent in the moment it is disconnected,
 *
 * Whoever ends an agent takes it off the open tasks they can see. One being
 * written then was not among them: it was committed a moment later, on an
 * agent nobody can reach. Under load that was two tasks in three.
 */

/*
 * The two are told apart at the end of each, where neither waits for anything
 * more. Whoever gives a task says at its commit who is on it, by a lock it
 * shares and never waits for (`assignee_left_meanwhile`). Whoever leaves
 * says so as the last thing it does (`actors_leaving`), waits for those who
 * are committing, and takes itself off what they wrote. Whichever is first
 * is seen by the other.
 *
 * Said any earlier, the lock is held while its holder waits for a row, a
 * project's counter or an agent's queue, and the one that has those waits
 * for the lock: a hand-over and somebody making a task ended each other so.
 *
 * In the order of their ids. The first number is a key space of its own, as
 * 31800 and 53600 are.
 */
create function actors_leaving(p_ws uuid, p_actors uuid[]) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  x uuid;
begin
  for x in select distinct u from unnest(p_actors) u order by u loop
    perform pg_advisory_xact_lock(54200, hashtext(p_ws::text || x::text));
  end loop;
  /* A statement of its own, so it sees what was committed while it waited. */
  perform tasks_hold(p_ws, p_actors);
  update task set assignee_ids = array(select u from unnest(assignee_ids) with ordinality t(u, n) where u <> all (p_actors) order by n),
                  updated_at = now()
  where workspace_id = p_ws and assignee_ids && p_actors
    and completed_at is null and deleted_at is null;
  /* And what was said to them of those, or set waiting. */
  update notification set deleted_at = now()
  where workspace_id = p_ws and actor_id = any(p_actors) and deleted_at is null;
  update agent_run set state = 'failed', finished_at = now(), error_code = 'disconnected'
  where workspace_id = p_ws and agent_id = any(p_actors) and state = 'queued';
end $$;
revoke all on function actors_leaving(uuid, uuid[]) from public;

/* Somebody who was in the workspace and is not now. One with no membership at
   all is not this file's to judge. */
create function has_left(p_ws uuid, p_actor uuid) returns boolean
language sql volatile security definer set search_path = public, pg_temp as $$
  select exists (select 1 from membership m where m.workspace_id = p_ws and m.actor_id = p_actor)
     and not exists (select 1 from membership m where m.workspace_id = p_ws and m.actor_id = p_actor and m.deleted_at is null)
$$;
revoke all on function has_left(uuid, uuid) from public;

/*
 * Whoever an open task is given to is somebody still here. One who has left,
 * or is at the end of leaving, is left off as the task is written, so what is
 * said of it afterwards does not name them: the refusal for somebody who is
 * gone already is the endpoint's. A task opened again, or brought back, is
 * asked about everybody on it: a finished one keeps the names of those who
 * did it, and an open one is somebody's to do.
 *
 * The lock is tried and let go at once: this is only a look, and it holds
 * nobody up.
 */
create function assignee_still_here() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  x uuid;
  k int;
  leaving boolean;
begin
  for x in
    select unnest(new.assignee_ids)
    except
    select unnest(case when tg_op = 'UPDATE' and old.completed_at is null and old.deleted_at is null
                       then old.assignee_ids else '{}'::uuid[] end)
  loop
    k := hashtext(new.workspace_id::text || x::text);
    leaving := not pg_try_advisory_lock_shared(54200, k);
    if not leaving then
      perform pg_advisory_unlock_shared(54200, k);
    end if;
    if leaving or has_left(new.workspace_id, x) then
      new.assignee_ids := array_remove(new.assignee_ids, x);
    end if;
  end loop;
  return new;
end $$;
revoke all on function assignee_still_here() from public;
/* By its name after `task_finished_follows_list`, which is what says whether the
   task is open once it is in its list, and before the triggers that judge who
   is on it (`task_given_by_whom_it_takes_from`, `task_one_assignee`,
   `task_schedule_by`), which judge those who are left. */
create trigger task_for_those_still_here before insert or update of assignee_ids, list_id, completed_at, deleted_at on task
  for each row
  when (new.completed_at is null and new.deleted_at is null and cardinality(new.assignee_ids) > 0)
  execute function assignee_still_here();

/* The same at the commit, for whoever left while the rest of it was written. */
create function assignee_left_meanwhile() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  x uuid;
  gone uuid[] := '{}';
begin
  for x in
    select u from task t cross join lateral unnest(t.assignee_ids) u
    where t.id = new.id and t.completed_at is null and t.deleted_at is null and u = any(new.assignee_ids)
    except
    select unnest(case when tg_op = 'UPDATE' and old.completed_at is null and old.deleted_at is null
                       then old.assignee_ids else '{}'::uuid[] end)
  loop
    if not pg_try_advisory_xact_lock_shared(54200, hashtext(new.workspace_id::text || x::text))
      /* Asked after the lock: whoever let go of it has committed. */
      or has_left(new.workspace_id, x)
    then
      gone := gone || x;
    end if;
  end loop;
  if cardinality(gone) > 0 then
    update task set assignee_ids = array(select u from unnest(assignee_ids) with ordinality t(u, n) where u <> all (gone) order by n),
                    updated_at = now()
    where id = new.id;
    /* Only what this transaction wrote, by its own moment: a row somebody
       leaving holds is not waited for here. */
    update notification set deleted_at = now()
    where workspace_id = new.workspace_id and object_id = new.id and actor_id = any(gone)
      and created_at = now() and deleted_at is null;
    update agent_run set state = 'failed', finished_at = now(), error_code = 'disconnected'
    where workspace_id = new.workspace_id and object_id = new.id and agent_id = any(gone)
      and queued_at = now() and state = 'queued';
  end if;
  return null;
end $$;
revoke all on function assignee_left_meanwhile() from public;
create constraint trigger task_left_meanwhile after insert or update of assignee_ids, list_id, completed_at, deleted_at on task
  deferrable initially deferred
  for each row
  when (new.completed_at is null and new.deleted_at is null and cardinality(new.assignee_ids) > 0)
  execute function assignee_left_meanwhile();

/* 539's two, which take those who leave off what they can see, and say last
   that they are leaving. */
create or replace function agent_end(p_agent uuid, p_ws uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  update agent set deleted_at = now() where actor_id = p_agent and workspace_id = p_ws and deleted_at is null;
  update membership set deleted_at = now()
  where workspace_id = p_ws and actor_id = p_agent and deleted_at is null;
  update project_member set deleted_at = now()
  where workspace_id = p_ws and actor_id = p_agent and deleted_at is null;
  update api_token set revoked_at = now(), refresh_hash = null, updated_at = now()
  where workspace_id = p_ws and actor_id = p_agent and revoked_at is null;
  update webhook set enabled = false, deleted_at = now()
  where workspace_id = p_ws and agent_id = p_agent and deleted_at is null;
  update notification set deleted_at = now()
  where workspace_id = p_ws and actor_id = p_agent and deleted_at is null;
  update conversation_member set joined_at = null, updated_at = now()
  where workspace_id = p_ws and actor_id = p_agent and joined_at is not null and deleted_at is null;
  perform tasks_hold(p_ws, array[p_agent]);
  update task set assignee_ids = array_remove(assignee_ids, p_agent), updated_at = now()
  where workspace_id = p_ws and assignee_ids @> array[p_agent]
    and completed_at is null and deleted_at is null;
  perform actors_leaving(p_ws, array[p_agent]);
end $function$;

create or replace function workspace_member_end(ws uuid, p_target uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_agents uuid[];
begin
  -- Never the owner's row, whoever called: a workspace is not left with
  -- nobody to run it, by a leave racing a hand-over or by anything else.
  update membership set deleted_at = now()
  where workspace_id = ws and actor_id = p_target and deleted_at is null and role <> 'owner';
  if not found then
    return false;
  end if;
  update project_member set deleted_at = now()
  where workspace_id = ws and actor_id = p_target and deleted_at is null;

  -- What they handed out: nobody walks back in on a link of theirs.
  update invite set deleted_at = now()
  where workspace_id = ws and created_by = p_target and used_at is null and deleted_at is null;

  -- What they hold for this workspace: its sessions on their devices, their
  -- tokens and an agent's OAuth pair, its pushes, what they followed.
  update refresh_session set revoked_at = coalesce(revoked_at, now()), ended_at = now()
  where workspace_id = ws and actor_id = p_target and ended_at is null;
  update subscription set deleted_at = now()
  where workspace_id = ws and actor_id = p_target and deleted_at is null;
  update api_token set revoked_at = now(), refresh_hash = null, updated_at = now()
  where workspace_id = ws and actor_id = p_target and revoked_at is null;
  delete from push_subscription where workspace_id = ws and actor_id = p_target;
  update notification set deleted_at = now()
  where workspace_id = ws and actor_id = p_target and deleted_at is null;

  -- Out of its channels, and out of a group's direct conversation, which
  -- goes on without them. A conversation of two keeps them (`others_gone`).
  update conversation_member cm set joined_at = null, updated_at = now()
  from conversation cv
  where cv.id = cm.conversation_id
    and cm.workspace_id = ws and cm.actor_id = p_target
    and cm.joined_at is not null and cm.deleted_at is null
    and (cv.channel or (
      select count(*) from conversation_member o
      where o.conversation_id = cv.id and o.actor_id <> p_target
        and o.joined_at is not null and o.deleted_at is null) > 1);

  -- The agents they connected, and then every open task of theirs and of
  -- those agents, held together before any of them changes.
  v_agents := array(
    select g.actor_id from agent g
    where g.workspace_id = ws and g.created_by = p_target and g.deleted_at is null
    order by g.actor_id for no key update);
  perform tasks_hold(ws, v_agents || p_target);

  -- Off every open task; a finished one keeps their name.
  update task set assignee_ids = array_remove(assignee_ids, p_target), updated_at = now()
  where workspace_id = ws and assignee_ids @> array[p_target]
    and completed_at is null and deleted_at is null;

  -- The agents they connected act with their rights; those go with them.
  perform agent_end(g.actor_id, ws) from agent g
  where g.workspace_id = ws and g.created_by = p_target and g.deleted_at is null;

  -- A Slack channel they chose stops being posted to.
  update slack_link set stopped_at = now(), stopped = 'linker_removed'
  where workspace_id = ws and linked_by = p_target and stopped_at is null;

  -- A GitLab or Gitea repository they linked stops, and the token they gave
  -- is forgotten now; the webhook stays on the host, and is refused here.
  update forge_link set stopped_at = coalesce(stopped_at, now()), stopped_why = coalesce(stopped_why, 'linker_removed'),
                        token_enc = null, secret_enc = null
  where workspace_id = ws and linked_by = p_target and deleted_at is null
    and (stopped_at is null or token_enc is not null or secret_enc is not null);

  perform actors_leaving(ws, array[p_target]);
  return true;
end $function$;

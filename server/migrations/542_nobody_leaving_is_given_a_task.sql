/*
 * A task given to an agent in the moment it is disconnected,
 *
 * Whoever ends an agent takes it off the open tasks they can see. One being
 * written then was not among them: it was committed a moment later, on an
 * agent nobody can reach. Under load that was two tasks in three.
 */

/*
 * These are leaving the workspace, until the transaction ends. Whoever has
 * put one of them on a task already is waited for, and the task is there to
 * be found; whoever comes after is told by `assignee_still_here`.
 *
 * Every one in a single call, in the order of their ids. Taken before
 * anything of theirs is written, so that whoever this waits for never waits
 * for a row of its holder's: a task, or the run a mention had queued. Two who
 * end the same one meet at its own row first, which is why that is held
 * before. The first number is a key space of its own, as 31800 and 53600 are.
 */
create function actors_leaving(p_ws uuid, p_actors uuid[]) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  x uuid;
begin
  for x in select distinct u from unnest(p_actors) u order by u loop
    perform pg_advisory_xact_lock(54200, hashtext(p_ws::text || x::text));
  end loop;
end $$;
revoke all on function actors_leaving(uuid, uuid[]) from public;

/*
 * Whoever a task is given to is somebody still here. One who has left, or is
 * leaving at this moment, is left off it, and the task is written without
 * them: the refusal for somebody who is gone already is the endpoint's.
 *
 * It never waits. The one giving may hold a task the one leaving needs, and
 * the two would stop each other; finding the lock taken is the answer.
 * Only an open task, and only somebody it did not have: a finished one keeps
 * the names of those who did it. Somebody with no membership at all is not
 * this trigger's to judge.
 */
create function assignee_still_here() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  x uuid;
begin
  if new.completed_at is not null or new.deleted_at is not null then
    return new;
  end if;
  for x in
    select unnest(new.assignee_ids)
    except
    select unnest(case when tg_op = 'UPDATE' then old.assignee_ids else '{}'::uuid[] end)
  loop
    if not pg_try_advisory_xact_lock_shared(54200, hashtext(new.workspace_id::text || x::text))
      /* Asked after the lock: whoever let go of it has committed. */
      or (exists (select 1 from membership m where m.workspace_id = new.workspace_id and m.actor_id = x)
        and not exists (
          select 1 from membership m
          where m.workspace_id = new.workspace_id and m.actor_id = x and m.deleted_at is null))
    then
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
create trigger task_for_those_still_here before insert or update of assignee_ids on task
  for each row execute function assignee_still_here();

/* 539's two, saying first who is leaving. A handover does not say it while it
   works: it can still be taken back, and whatever was given to the agent
   meanwhile would have been lost for nothing. It is said by the disconnecting
   at its end, which finds those tasks and leaves them with nobody. */
create or replace function agent_end(p_agent uuid, p_ws uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  perform 1 from agent where actor_id = p_agent and workspace_id = p_ws and deleted_at is null for no key update;
  perform actors_leaving(p_ws, array[p_agent]);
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
  -- Held in the order a handover holds them: the membership, the agents, and
  -- then who is leaving. Nothing of theirs is written before that.
  perform 1 from membership
  where workspace_id = ws and actor_id = p_target and deleted_at is null and role <> 'owner'
  for no key update;
  if not found then
    return false;
  end if;
  v_agents := array(
    select g.actor_id from agent g
    where g.workspace_id = ws and g.created_by = p_target and g.deleted_at is null
    order by g.actor_id for no key update);
  perform actors_leaving(ws, v_agents || p_target);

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

  -- Every open task of theirs and of the agents they connected, held together
  -- before any of them changes.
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

  return true;
end $function$;

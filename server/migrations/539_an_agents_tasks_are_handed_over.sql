/*
 * An agent disconnected may leave its open tasks to somebody,
 * The tasks are given by the ordinary change
 * of assignee, under the presser's own policies; what this adds is the order
 * in which everybody who takes somebody out of a workspace holds the rows
 * they change: memberships of people, then agents, then tasks, each in the
 * order of their ids. Two of them after the same rows then wait for one
 * another, where in two orders each would hold what the other waits for.
 */

/*
 * The open tasks these people and agents are on, held until the transaction
 * ends, for whoever is about to change them. All of them in one call and in
 * the order of their ids: an update takes rows in the order it finds them,
 * which is another one for every statement. Writes nothing, and is no
 * role's to call.
 */
create function tasks_hold(p_ws uuid, p_actors uuid[]) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform 1 from task t
  where t.workspace_id = p_ws and t.assignee_ids && p_actors
    and t.completed_at is null and t.deleted_at is null
  order by t.id for no key update;
end $$;
revoke all on function tasks_hold(uuid, uuid[]) from public;

/*
 * The agent leaving and whoever takes over, kept where they are until the
 * transaction ends. Without it, the one taking over could be disconnected or
 * removed while the tasks are being given to them, and would be left on
 * tasks nobody can be reached about: `agent_end` and `remove_from_workspace`
 * take somebody off the tasks they can see at that moment. They wait now, and
 * find the tasks.
 *
 * A person's membership first: removing somebody (`workspace_member_end`)
 * ends their membership and then each agent they connected, so the one taking
 * over, when a person, is held before either agent, and so is whoever
 * connected either of them. An agent's own membership last, as `agent_end`
 * takes it.
 *
 * With `p_tasks`, the agent's open tasks too: every one `agent_end` will take
 * it off, and not only those that are given. Called without it first, so that
 * what is asked before anything is written is asked with no task held.
 *
 * Asks what `agent_disconnect` asks, of the same row: the owner, or whoever
 * connected it. False, and nothing held, for anybody else, or an agent that
 * is not one of this workspace. It writes nothing.
 */
create function agent_handover_hold(p_agent uuid, p_to uuid, p_tasks boolean) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  ws uuid := current_workspace();
begin
  if ws is null or not exists (
    select 1 from agent g where g.actor_id = p_agent and g.workspace_id = ws and g.deleted_at is null
      and (g.created_by = current_actor() or exists (
        select 1 from membership m
        where m.workspace_id = ws and m.actor_id = current_actor() and m.role = 'owner' and m.deleted_at is null))
  ) then
    return false;
  end if;
  perform 1 from membership m
  where m.workspace_id = ws and m.deleted_at is null
    and ((m.actor_id = p_to and not exists (select 1 from agent g where g.actor_id = p_to))
      or m.actor_id in (
        select g.created_by from agent g
        where g.workspace_id = ws and g.actor_id in (p_agent, p_to) and g.deleted_at is null))
  order by m.actor_id for share;
  perform 1 from agent g
  where g.workspace_id = ws and g.actor_id in (p_agent, p_to) and g.deleted_at is null
  order by g.actor_id for no key update;
  perform 1 from membership m
  where m.workspace_id = ws and m.actor_id = p_to and m.deleted_at is null for share;
  /* Asked again now that it is held: somebody else may have disconnected it
     while this waited. */
  if not exists (
    select 1 from agent g where g.actor_id = p_agent and g.workspace_id = ws and g.deleted_at is null) then
    return false;
  end if;
  if p_tasks then
    perform tasks_hold(ws, array[p_agent]);
  end if;
  return true;
end $$;
revoke all on function agent_handover_hold(uuid, uuid, boolean) from public;
grant execute on function agent_handover_hold(uuid, uuid, boolean) to tracker_app;

/*
 * The three that take somebody out, as they are but for the order. Replaced,
 * so each keeps its owner and who may call it.
 */

/* 173's, its settings 298's: the agent's tasks held in the one order. */
create or replace function agent_end(p_agent uuid, p_ws uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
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
end $$;

/* 490's: the agents this person connected, and everybody's tasks, held
   before the first of them changes. */
create or replace function workspace_member_end(ws uuid, p_target uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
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

  return true;
end $$;

/* 337's: the memberships before the agents. */
create or replace function put_out(p_actor uuid, p_row boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_actor is null then
    return;
  end if;
  /* First (each caller has already, before writing the row): every
     transaction of the holder's still running — a request, a refresh, a
     sign-in — finishes before anything below reads, and none starts until
     this one has committed (`auth_still_in`). */
  perform account_hold(p_actor, true);

  /* Their memberships before the agents they connected, as whoever hands an
     agent's tasks over or removes them takes the two (539). */
  perform 1 from membership m
  where m.actor_id = p_actor and m.deleted_at is null
  order by m.workspace_id for no key update;

  delete from recovery_code where actor_id = p_actor;
  update refresh_session set revoked_at = coalesce(revoked_at, now()), ended_at = now()
  where actor_id = p_actor and ended_at is null;
  update api_token set revoked_at = now(), refresh_hash = null, updated_at = now()
  where actor_id = p_actor and revoked_at is null;
  delete from push_subscription where actor_id = p_actor;
  delete from auth_identity where actor_id = p_actor;
  delete from github_person where actor_id = p_actor;
  update auth_ticket set used_at = now() where actor_id = p_actor and used_at is null;
  /* An agent's or its own OAuth code, given to the account and not yet
     exchanged, would become a token after this. */
  update oauth_code set used_at = now() where actor_id = p_actor and used_at is null;

  /* The agents it connected: stopped, every token of theirs revoked. */
  update agent set stopped_at = now()
  where created_by = p_actor and deleted_at is null and stopped_at is null;
  update api_token t set revoked_at = now(), refresh_hash = null, updated_at = now()
  from agent g
  where g.created_by = p_actor and g.deleted_at is null
    and t.actor_id = g.actor_id and t.workspace_id = g.workspace_id and t.revoked_at is null;
  /* The webhooks it made, off and marked, without the receiver's key it
     gave; an agent's without its secret either — only its reach set again
     sends anything, with a new one. The address is kept, to be shown. */
  update webhook set enabled = false, stopped_at = now(), authorization_enc = null,
                     secret_enc = case when agent_id is not null then '' else secret_enc end,
                     updated_at = now()
  where created_by = p_actor and deleted_at is null and stopped_at is null;
  /* Its room hooks: stopped, kept. */
  update room_hook set stopped_at = now()
  where created_by = p_actor and stopped_at is null and deleted_at is null;
  /* The messages it scheduled: gone. Kept, the real owner would send them,
     as themselves, the moment they joined again (336). */
  delete from scheduled_message where actor_id = p_actor;

  perform before_proof_held(p_actor);

  /* Last, so it is later than everything above began. */
  if p_row then
    update app_user
    set totp_enabled = false, totp_secret_enc = null, totp_enabled_at = null, totp_begun_at = null,
        sessions_after = clock_timestamp(), updated_at = now()
    where actor_id = p_actor;
  end if;
end $$;

/*
 * What an independent reading of the group chats (migration 550) found.
 */

/*
 * Removed from the workspace, somebody is out of every group they were in.
 * A group two are left in was taken for a conversation of two and kept them:
 * once somebody could be added to it, they came back to the workspace and
 * read what was said there without them.
 */
CREATE OR REPLACE FUNCTION public.workspace_member_end(ws uuid, p_target uuid)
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
  -- goes on without them, however few are left in it. A conversation of two
  -- keeps them (`others_gone`).
  update conversation_member cm set joined_at = null, updated_at = now()
  from conversation cv
  where cv.id = cm.conversation_id
    and cm.workspace_id = ws and cm.actor_id = p_target
    and cm.joined_at is not null and cm.deleted_at is null
    and (cv.channel or is_group_chat(cv.id) or (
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

/* And whoever was kept that way before now. Nobody in the workspace loses
   anything: only places of people who are not in it end. */
update conversation_member cm set joined_at = null, updated_at = now()
where cm.joined_at is not null and cm.deleted_at is null
  and exists (select 1 from conversation c where c.id = cm.conversation_id and not c.channel and c.project_id is null)
  and not exists (select 1 from membership m
                  where m.workspace_id = cm.workspace_id and m.actor_id = cm.actor_id and m.deleted_at is null)
  and is_group_chat(cm.conversation_id);

/* The line about a group is not a message to take back. */
CREATE OR REPLACE FUNCTION public.message_unsend(p_message uuid)
 RETURNS uuid[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  me uuid := current_actor();
  ws uuid := current_workspace();
  m record;
  gone uuid[];
begin
  if me is null or ws is null or not is_member(ws) then
    return null;
  end if;
  select conversation_id, created_at into m from message
  where id = p_message and workspace_id = ws and author_id = me and said_as is null and notice is null
    and deleted_at is null and created_at > now() - interval '20 seconds'
    and can_see_conversation(conversation_id)
  for update;
  if not found then
    return null;
  end if;
  update message set deleted_at = now() where id = p_message;
  update file set origin_type = null, origin_id = null
  where workspace_id = ws and origin_type = 'message' and origin_id = p_message and author_id = me
    and conversation_id = m.conversation_id and held_by is null and deleted_at is null;
  with went as (
    update notification n set deleted_at = now()
    where n.workspace_id = ws and n.object_type = 'conversation' and n.object_id = m.conversation_id
      and n.by_id = me and n.created_at = m.created_at and n.read_at is null and n.deleted_at is null
      /* The first twelve digits of a v7 id are its millisecond. */
      and to_timestamp((('x' || left(replace(n.id::text, '-', ''), 12))::bit(48)::bigint) / 1000.0) > m.created_at - interval '5 seconds'
      and not exists (select 1 from agent g where g.actor_id = n.actor_id)
    returning n.actor_id)
  select coalesce(array_agg(distinct actor_id), '{}') into gone from went;
  return gone;
end $function$;

CREATE OR REPLACE FUNCTION public.room_notice(p_id uuid, p_conversation uuid, p_kind text, p_people uuid[] DEFAULT NULL::uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  me uuid := current_actor();
  ws uuid := current_workspace();
  called text;
  names text;
  said text;
begin
  if me is null or ws is null or not is_group_chat(p_conversation) or not exists (
    select 1 from conversation_member cm join conversation c on c.id = cm.conversation_id
    where cm.conversation_id = p_conversation and cm.actor_id = me and c.workspace_id = ws
      and cm.joined_at is not null and cm.deleted_at is null) then
    raise exception 'not in this group' using errcode = '42501';
  end if;
  if p_kind in ('added', 'removed') then
    if coalesce(cardinality(p_people), 0) = 0 or exists (
      select 1 from unnest(p_people) x
      where not exists (
        select 1 from conversation_member cm
        where cm.conversation_id = p_conversation and cm.actor_id = x and cm.deleted_at is null
          and (cm.joined_at is not null) = (p_kind = 'added'))) then
      raise exception 'not what the group says' using errcode = '22023';
    end if;
    select string_agg(a.name, ', ' order by a.name) into names from actor a where a.id = any(p_people);
  end if;
  select c.name into called from conversation c where c.id = p_conversation;
  said := case p_kind
    when 'added' then 'Added ' || names || ' to the chat'
    when 'removed' then 'Removed ' || names || ' from the chat'
    when 'left' then 'Left the chat'
    when 'renamed' then case when called is null then 'Removed the chat’s name' else 'Named the chat ' || called end
  end;
  if said is null then
    raise exception 'no such notice' using errcode = '22023';
  end if;
  insert into message (id, workspace_id, conversation_id, author_id, body, notice)
  values (p_id, ws, p_conversation, me,
          jsonb_build_object('type', 'doc', 'content', jsonb_build_array(jsonb_build_object(
            'type', 'paragraph', 'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', said))))),
          jsonb_strip_nulls(jsonb_build_object('kind', p_kind, 'people', to_jsonb(p_people),
                                               'name', case when p_kind = 'renamed' then called end)));
  /* Said and done as one, so nobody says they left and stays. */
  if p_kind = 'left' then
    update conversation_member set joined_at = null, hidden_at = null, surfaced_at = null, updated_at = now()
    where conversation_id = p_conversation and actor_id = me and deleted_at is null;
  end if;
end $function$;

/*
 * Which of these people are in the workspace, held so that none of them is
 * removed between being asked about and being added: a removal waits, or is
 * waited for and seen.
 */
create function members_held(p_people uuid[]) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if current_actor() is null or not is_member(current_workspace()) then
    return 0;
  end if;
  perform 1 from membership
  where workspace_id = current_workspace() and actor_id = any(p_people) and deleted_at is null and joined_at is not null
  order by actor_id for share;
  return (select count(*) from membership
          where workspace_id = current_workspace() and actor_id = any(p_people) and deleted_at is null and joined_at is not null);
end $$;
revoke all on function members_held(uuid[]) from public;
grant execute on function members_held(uuid[]) to tracker_app;

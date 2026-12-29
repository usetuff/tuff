/*
 * An agent disconnected may leave its open tasks to somebody,
 * The tasks are given by the ordinary change
 * of assignee, under the presser's own policies; all this adds is a hold.
 *
 * The agent leaving and whoever takes over are kept where they are until the
 * transaction ends. Without it, the one taking over could be disconnected or
 * removed while the tasks are being given to them, and would be left on
 * tasks nobody can be reached about: `agent_end` and `remove_from_workspace`
 * take somebody off the tasks they can see at that moment. They wait now, and
 * find the tasks.
 *
 * In the order everything else takes the same rows. A person's membership
 * first, and then agents: removing somebody (`workspace_member_end`) ends
 * their membership and then each agent they connected, so the one taking
 * over, when a person, is held before either agent, and so is whoever
 * connected either of them. The two agents in the order of their ids, and an
 * agent's own membership last, as `agent_end` takes it.
 *
 * Asks what `agent_disconnect` asks, of the same row: the owner, or whoever
 * connected it. False, and nothing held, for anybody else, or an agent that
 * is not one of this workspace. It writes nothing.
 */
create function agent_handover_hold(p_agent uuid, p_to uuid) returns boolean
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
  return exists (
    select 1 from agent g where g.actor_id = p_agent and g.workspace_id = ws and g.deleted_at is null);
end $$;
revoke all on function agent_handover_hold(uuid, uuid) from public;
grant execute on function agent_handover_hold(uuid, uuid) to tracker_app;

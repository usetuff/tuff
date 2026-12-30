/*
 * Quick actions. A request
 * somebody sends again and again, kept with its name and the agent it is
 * for: a project's on the project, a person's own on their place in the
 * workspace. A field on each and nothing of its own:
 * `[{ id, name, text, agent_id }]`, twenty at most.
 *
 * Rows: none rewritten; the defaults are constants. Locks: ACCESS EXCLUSIVE
 * on `project` and `membership` for a moment; the checks are `not valid`,
 * since every row there holds the default.
 */
alter table project add column quick_actions jsonb not null default '[]';
alter table membership add column quick_actions jsonb not null default '[]';
alter table project add constraint project_quick_actions_few
  check (jsonb_typeof(quick_actions) = 'array' and jsonb_array_length(quick_actions) <= 20) not valid;
alter table membership add constraint membership_quick_actions_few
  check (jsonb_typeof(quick_actions) = 'array' and jsonb_array_length(quick_actions) <= 20) not valid;

/* The list with one of its own put, changed where it stands or, for a null,
   taken away. */
create function quick_actions_with(p_list jsonb, p_id uuid, p_action jsonb) returns jsonb
language sql immutable set search_path = public, pg_temp as $$
  select case
    when p_action is not null and not exists (select 1 from jsonb_array_elements(p_list) e where e ->> 'id' = p_id::text)
      then p_list || jsonb_build_array(p_action)
    else coalesce((select jsonb_agg(case when e ->> 'id' = p_id::text then p_action else e end order by n)
                   from jsonb_array_elements(p_list) with ordinality as x(e, n)
                   where p_action is not null or e ->> 'id' <> p_id::text), '[]')
  end
$$;

/*
 * One of the asker's own. A membership is the owner's to change
 * (`m_update`), so this is the one column its person writes: theirs, in the
 * workspace the session is in. Answers how many there are, or null when it
 * would be one too many or they are not in it.
 */
create function keep_my_quick_action(p_id uuid, p_action jsonb) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  had jsonb;
begin
  select quick_actions into had from membership
  where actor_id = current_actor() and workspace_id = current_workspace() and deleted_at is null and joined_at is not null
  for update;
  if not found then
    return null;
  end if;
  had := quick_actions_with(had, p_id, p_action);
  if jsonb_array_length(had) > 20 then
    return null;
  end if;
  update membership set quick_actions = had
  where actor_id = current_actor() and workspace_id = current_workspace() and deleted_at is null and joined_at is not null;
  return jsonb_array_length(had);
end $$;
revoke all on function quick_actions_with(jsonb, uuid, jsonb), keep_my_quick_action(uuid, jsonb) from public;
grant execute on function quick_actions_with(jsonb, uuid, jsonb), keep_my_quick_action(uuid, jsonb) to tracker_app;

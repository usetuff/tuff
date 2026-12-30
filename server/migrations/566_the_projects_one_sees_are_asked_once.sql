-- Which projects somebody sees, with their membership read once.
--
-- Every row-level policy asks this, some of them a dozen times a screen. It
-- joined projects to memberships and left Postgres to choose how, and on the
-- load table it walked the memberships by workspace again for each of five
-- hundred projects: 10 000 pages and 11 ms a call, more the more people
-- there are anywhere. The membership is one row, two for somebody in two
-- workspaces: read first and kept, and the projects follow from it.
--
-- The same rule, word for word otherwise. No row changes and nothing is
-- locked but the function's own name.
create or replace function visible_projects() returns setof uuid
language sql stable security definer set search_path = public, pg_temp
as $$
  with mine as materialized (
    select m.workspace_id, m.role from membership m
    where m.actor_id = current_actor() and m.deleted_at is null and m.joined_at is not null
      and (current_workspace() is null or m.workspace_id = current_workspace())
  )
  select p.id from mine
  join project p on p.workspace_id = mine.workspace_id
  where p.deleted_at is null
    and ((select token_projects()) is null or p.id = any ((select token_projects())::uuid[]))
    and (
      mine.role = 'owner'
      or exists (
        select 1 from project_member pm
        where pm.project_id = p.id and pm.actor_id = current_actor() and pm.deleted_at is null
      )
    )
$$;

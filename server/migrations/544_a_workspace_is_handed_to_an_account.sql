/*
 * A workspace is handed only to somebody who can sign in.
 *
 * 315 refuses an account whose address is unproved, and let through whoever
 * has no account at all: a person an import brought, and an agent. The
 * owner gone after that, the workspace was owned by nobody who can sign in.
 */
create or replace function transfer_workspace(p_workspace uuid, p_to uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_from uuid := current_actor();
begin
  if v_from is null or p_to = v_from or p_workspace is distinct from current_workspace() then
    return false;
  end if;
  /* Two accounts, each with an address proved, and not only by a handed link. */
  if (select count(*) from app_user u
      where u.actor_id in (v_from, p_to) and u.email_verified_at is not null and not u.email_by_hand) <> 2 then
    return false;
  end if;
  -- Both rows, in one order whoever asks, so two hand-overs cannot deadlock.
  perform 1 from membership
  where workspace_id = p_workspace and actor_id in (v_from, p_to) and deleted_at is null
  order by actor_id
  for update;
  if not exists (
    select 1 from membership
    where workspace_id = p_workspace and actor_id = v_from and role = 'owner'
      and deleted_at is null and joined_at is not null
  ) or not exists (
    select 1 from membership
    where workspace_id = p_workspace and actor_id = p_to
      and deleted_at is null and joined_at is not null
  ) then
    return false;
  end if;
  update membership set role = 'member'
  where workspace_id = p_workspace and actor_id = v_from and deleted_at is null;
  update membership set role = 'owner', may_create_projects = null
  where workspace_id = p_workspace and actor_id = p_to and deleted_at is null and joined_at is not null;
  if not found then
    raise exception 'transfer_workspace: nobody to hand it to';
  end if;
  insert into project_member (id, workspace_id, project_id, actor_id, added_by, rights)
  select gen_random_uuid(), p_workspace, p.id, v_from, v_from, array['task.create', 'channel.create']
  from project p
  where p.workspace_id = p_workspace and p.deleted_at is null
    and not exists (
      select 1 from project_member pm
      where pm.project_id = p.id and pm.actor_id = v_from and pm.deleted_at is null
    );
  insert into security_event (id, workspace_id, actor_id, kind, meta)
  values (gen_random_uuid(), p_workspace, v_from, 'ownership_transferred', jsonb_build_object('to', p_to));
  return true;
end $$;

/* An account being made is written down as `register` by the functions that
   make one, and what an account gathered before its address was proved is
   judged by that line (315, 317, 490). The application never writes it, and
   now cannot: it may add any other line to the record, as it did. */
create policy sec_register on security_event as restrictive for insert to tracker_app
  with check (kind <> 'register');
create policy sec_register_kept on security_event as restrictive for update to tracker_app
  using (kind <> 'register') with check (kind <> 'register');

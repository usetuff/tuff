/*
 * What a shared board opens, who may share one, and a project brought back
 * on a workspace's own domain — the weekly audit of 20 December 2026,
 * findings 5, 6 and 14.
 *
 * - `public_board`'s writes ask who is writing. 508's one policy let any
 *   member of the project insert, change and delete the row, and `can()`
 *   alone said that sharing is for whoever runs the project, in person.
 *   Three restrictive policies say it here: a row is made, and its password
 *   changed, only by the owner or whoever holds `manage` there, as a person
 *   in a session of their own — never an agent or a tool's request, never
 *   an unproved address, never on a workspace's own domain
 *   (`project.share`). It is taken away by whoever runs the project, a
 *   token of theirs included (`project.unshare`): that only narrows.
 * - `public_board_task_files` — 508's, and only pictures. It answered every
 *   file the description named, and a description names a PDF or an archive
 *   the same way: The public board spec says pictures and nothing
 *   else.
 * - `project_schedules_pause` — the times on a project's tasks, paused. A
 *   project restored or unarchived by a session that may set no schedule
 *   comes back without any running, as one task does (`agent-schedule.md`).
 *
 * Rows: none changed. Locks: ACCESS EXCLUSIVE on `public_board`, one row a
 * shared project, while its policies are made.
 */

set local lock_timeout = '3s';

/* ------------------------------------------------------- the shared board */

create function may_share_board(p_project uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select current_actor() is not null
    and not via_tool() and not on_a_host()
    and not exists (select 1 from agent g where g.actor_id = current_actor())
    and auth_email_confirmed(current_actor()) is distinct from false
    and manages_project(p_project)
$$;
revoke all on function may_share_board(uuid) from public;
grant execute on function may_share_board(uuid) to tracker_app;

create policy pb_shared_by_who_may on public_board as restrictive for insert to tracker_app
  with check (may_share_board(project_id));
create policy pb_locked_by_who_may on public_board as restrictive for update to tracker_app
  using (may_share_board(project_id)) with check (may_share_board(project_id));
create policy pb_unshared_by_who_runs_it on public_board as restrictive for delete to tracker_app
  using (manages_project(project_id));

create or replace function public_board_task_files(p_token text, p_number int)
returns table (id uuid, storage_key text, display_key text, content_type text)
language sql stable security definer set search_path = public, pg_temp as $$
  select x.id, x.storage_key, x.display_key, x.content_type
  from public_board_head(p_token) b
  join public_board_task(p_token, p_number) t on true
  join file x on x.workspace_id = b.workspace_id and x.project_id = b.project_id
    and x.deleted_at is null and x.storage_key is not null
    and x.conversation_id is null and x.audience = 'project'
    and x.content_type like 'image/%'
    and (x.held_by is null
         or exists (select 1 from file o where o.id = x.held_by and o.audience = 'project' and o.deleted_at is null))
  where t.body is not null
    and x.id::text in (select jsonb_path_query(t.body, 'strict $.**.fileId') #>> '{}')
$$;

/* -------------------------------------------------- a project brought back */

/* How many were paused. By whoever runs the project, in the request's own
   workspace; a deleted task is left as it is, and asks for itself when it
   is brought back. */
create function project_schedules_pause(p_project uuid) returns int
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  n int;
begin
  if not exists (select 1 from project p where p.id = p_project and p.workspace_id = current_workspace())
     or not manages_project(p_project) then
    return 0;
  end if;
  update task set repeat_run_at = null
  where project_id = p_project and workspace_id = current_workspace()
    and deleted_at is null and repeat_at is not null and repeat_run_at is not null;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function project_schedules_pause(uuid) from public;
grant execute on function project_schedules_pause(uuid) to tracker_app;

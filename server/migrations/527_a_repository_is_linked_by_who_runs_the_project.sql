/*
 * What the server decides about a code host's rows, held by the database
 * too, from the audit of
 * 13 December (findings 3 and 6).
 *
 * SQL run as the application — an injection anywhere in the request code —
 * could, on any project its actor sees, link a repository in the owner's
 * name, and hang a merge request's card with an address of its choosing on
 * a task of a project it does not see. Now:
 *
 * 1. A `forge_link` or `github_link` is made by whoever it names, in
 *    person, running that project; the application takes one off and never
 *    puts it back, nor changes whose it is or where it points. The GitHub
 *    installation above the links is the owner's, the same way.
 * 2. A change, a pull request, and the tasks each names are of the link's
 *    own project, and are written as the person who linked it, which is how
 *    the worker writes them. An issue is paired with a task of its link's
 *    own project. A deploy already had to be its pull requests' (453).
 * 3. A delivery is queued by the sign-in role too, which the application is
 *    no member of (308): the doors queue it there once they have checked
 *    its signature. The application's own right goes in 530, **in a later
 *    deploy**: a container still running the code before this one queues as
 *    the application, and GitHub does not send a delivery twice.
 * 4. The `forge_*` keys have the workspace first. The ones they replace go
 *    in 530, for the same reason: the worker before this one names them.
 *    `forge_event`'s key stays the link and the delivery, as
 *    `github_event`'s is the delivery: it is written before anybody, and
 *    any workspace, is known.
 *
 * Rows: none read into, changed or removed; the policies ask of rows
 * written from now on. Locks: ACCESS EXCLUSIVE until this commits on
 * `forge_link`, `forge_change`, `forge_change_task`, `github_install`, `github_link`,
 * `github_pull`, `github_pull_task` and `github_issue` while their policies are made, and
 * SHARE on the three `forge_*` while their indexes are, a row for each
 * merge request since migration 489.
 */

set local lock_timeout = '3s';

/* ------------------------------------------------------------ 1. the link */

/* What `can()` decides of `project.tools`, with what the endpoint asks
   beside it: in person, off a workspace's own domain, and as oneself. */
create function may_link_repository(p_workspace uuid, p_project uuid, p_linker uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(p_linker = current_actor(), false)
    and not via_tool() and not on_a_host()
    and not exists (select 1 from agent g where g.actor_id = current_actor())
    and exists (select 1 from project p where p.id = p_project and p.workspace_id = p_workspace and p.deleted_at is null)
    and manages_project(p_project)
$$;
revoke all on function may_link_repository(uuid, uuid, uuid) from public;
grant execute on function may_link_repository(uuid, uuid, uuid) to tracker_app;

create policy fl_linked_by_who_runs_it on forge_link as restrictive for insert to tracker_app
  with check (may_link_repository(workspace_id, project_id, linked_by));
/* `forge_link_let_go` lets one go; nothing the application runs updates a row. */
revoke update (deleted_at) on forge_link from tracker_app;

create policy gl_linked_by_who_runs_it on github_link as restrictive for insert to tracker_app
  with check (may_link_repository(workspace_id, project_id, linked_by)
              and exists (select 1 from github_install i
                          where i.id = github_link.install_id and i.workspace_id = github_link.workspace_id));
/* Taken off, by whoever runs the project, and never put back. */
revoke update on github_link from tracker_app;
grant update (deleted_at) on github_link to tracker_app;
create policy gl_let_go_by_who_runs_it on github_link as restrictive for update to tracker_app
  using (manages_project(project_id)) with check (deleted_at is not null);

/* The installation a workspace's links are under names whose repositories
   the server reaches: the owner's to connect and to take off, in person, as
   `POST` and `DELETE /api/github/install` decide. */
create policy gi_connected_by_the_owner on github_install as restrictive for insert to tracker_app
  with check (installed_by = current_actor() and role_in(workspace_id) = 'owner' and not via_tool() and not on_a_host());
revoke update on github_install from tracker_app;
grant update (deleted_at) on github_install to tracker_app;
create policy gi_let_go_by_the_owner on github_install as restrictive for update to tracker_app
  using (role_in(workspace_id) = 'owner') with check (deleted_at is not null);

/* 490's, and only for whoever could have made the link: the row says who
   may, as the insert's does. */
create or replace function forge_link_let_go(p_project uuid)
returns table (host text, base_url text, repo_id bigint, repo_name text, hook_id bigint, token_enc text)
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  l forge_link;
begin
  if current_actor() is null or current_workspace() is null
     or not may_link_repository(current_workspace(), p_project, current_actor()) then
    return;
  end if;
  select * into l from forge_link f
  where f.project_id = p_project and f.deleted_at is null
    and f.workspace_id = current_workspace()
    and f.project_id in (select visible_projects())
  for update;
  if not found then
    return;
  end if;
  update forge_link set deleted_at = now() where id = l.id;
  return query select l.host, l.base_url, l.repo_id, l.repo_name, l.hook_id, l.token_enc;
end $$;
revoke execute on function forge_link_let_go(uuid) from public;
grant execute on function forge_link_let_go(uuid) to tracker_app;

/* ----------------------------------------- 2. what a delivery leaves here */

/* Whether the actor is the person who linked it, and the row is of the
   link's own workspace and project. */
create function forge_change_is_the_links(p_workspace uuid, p_project uuid, p_link uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from forge_link l
                 where l.id = p_link and l.workspace_id = p_workspace and l.project_id = p_project
                   and l.linked_by = current_actor())
$$;
/* And of a task a change names: the change's project, and the task's. */
create function forge_change_names_its_own(p_workspace uuid, p_project uuid, p_change uuid, p_task uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from forge_change c
                 where c.id = p_change and forge_change_is_the_links(p_workspace, p_project, c.link_id)
                   and c.workspace_id = p_workspace and c.project_id = p_project)
     and exists (select 1 from task t where t.id = p_task and t.workspace_id = p_workspace and t.project_id = p_project)
$$;
create function github_pull_is_the_links(p_workspace uuid, p_project uuid, p_link uuid, p_linker boolean) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from github_link l
                 where l.id = p_link and l.workspace_id = p_workspace and l.project_id = p_project
                   and (not p_linker or l.linked_by = current_actor()))
$$;
create function github_pull_names_its_own(p_workspace uuid, p_project uuid, p_pull uuid, p_task uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from github_pull g
                 where g.id = p_pull and github_pull_is_the_links(p_workspace, p_project, g.link_id, true)
                   and g.workspace_id = p_workspace and g.project_id = p_project)
     and exists (select 1 from task t where t.id = p_task and t.workspace_id = p_workspace and t.project_id = p_project)
$$;
revoke all on function forge_change_is_the_links(uuid, uuid, uuid) from public;
revoke all on function forge_change_names_its_own(uuid, uuid, uuid, uuid) from public;
revoke all on function github_pull_is_the_links(uuid, uuid, uuid, boolean) from public;
revoke all on function github_pull_names_its_own(uuid, uuid, uuid, uuid) from public;
grant execute on function forge_change_is_the_links(uuid, uuid, uuid) to tracker_app;
grant execute on function forge_change_names_its_own(uuid, uuid, uuid, uuid) to tracker_app;
grant execute on function github_pull_is_the_links(uuid, uuid, uuid, boolean) to tracker_app;
grant execute on function github_pull_names_its_own(uuid, uuid, uuid, uuid) to tracker_app;

create policy fc_written_by_the_linker on forge_change as restrictive for insert to tracker_app
  with check (forge_change_is_the_links(workspace_id, project_id, link_id));
create policy fc_changed_by_the_linker on forge_change as restrictive for update to tracker_app
  using (forge_change_is_the_links(workspace_id, project_id, link_id))
  with check (forge_change_is_the_links(workspace_id, project_id, link_id));
create policy fct_written_by_the_linker on forge_change_task as restrictive for insert to tracker_app
  with check (forge_change_names_its_own(workspace_id, project_id, change_id, task_id));
create policy fct_changed_by_the_linker on forge_change_task as restrictive for update to tracker_app
  using (forge_change_names_its_own(workspace_id, project_id, change_id, task_id))
  with check (forge_change_names_its_own(workspace_id, project_id, change_id, task_id));

create policy gp_written_by_the_linker on github_pull as restrictive for insert to tracker_app
  with check (github_pull_is_the_links(workspace_id, project_id, link_id, true));
/* Changed by whoever merges it from its task too (`pullMerge.ts`), so only
   where it belongs is held here; who merged is 380's trigger's. */
create policy gp_stays_the_links on github_pull as restrictive for update to tracker_app
  using (true) with check (github_pull_is_the_links(workspace_id, project_id, link_id, false));
create policy gpt_written_by_the_linker on github_pull_task as restrictive for insert to tracker_app
  with check (github_pull_names_its_own(workspace_id, project_id, pull_id, task_id));
create policy gpt_changed_by_the_linker on github_pull_task as restrictive for update to tracker_app
  using (github_pull_names_its_own(workspace_id, project_id, pull_id, task_id))
  with check (github_pull_names_its_own(workspace_id, project_id, pull_id, task_id));

/* An issue is paired with a task by whoever made either, so not the linker's
   alone: the link and the task are the project's. A re-attachment changes
   the link on a row already here (`githubIssues.ts`), within the project;
   a row is asked again when what it pairs changes, and only then, so one
   whose task has since moved to another project is still written. */
create function github_issue_is_its_projects(p_workspace uuid, p_project uuid, p_link uuid, p_task uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select github_pull_is_the_links(p_workspace, p_project, p_link, false)
     and exists (select 1 from task t where t.id = p_task and t.workspace_id = p_workspace and t.project_id = p_project)
$$;
revoke all on function github_issue_is_its_projects(uuid, uuid, uuid, uuid) from public;
grant execute on function github_issue_is_its_projects(uuid, uuid, uuid, uuid) to tracker_app;
create policy gi2_paired_in_its_project on github_issue as restrictive for insert to tracker_app
  with check (github_issue_is_its_projects(workspace_id, project_id, link_id, task_id));
create function github_issue_stays_its_projects() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user = 'tracker_app'
     and not github_issue_is_its_projects(new.workspace_id, new.project_id, new.link_id, new.task_id) then
    raise exception 'github_issue: paired only with a task of its link''s project' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
revoke all on function github_issue_stays_its_projects() from public;
create trigger github_issue_stays_its_projects before update on github_issue
  for each row when ((old.workspace_id, old.project_id, old.link_id, old.task_id)
                     is distinct from (new.workspace_id, new.project_id, new.link_id, new.task_id))
  execute function github_issue_stays_its_projects();

/* ---------------------------------------------------- 3. the doors' queue */

grant execute on function forge_event_put(uuid, text, text, jsonb) to tracker_auth;
grant execute on function github_event_put(text, text, bigint, jsonb) to tracker_auth;

/* --------------------------------------------- 4. the workspace first */

create unique index forge_link_one_a_project on forge_link (workspace_id, project_id) where deleted_at is null;
create unique index forge_change_one_a_number on forge_change (workspace_id, link_id, number);
create unique index forge_change_task_one on forge_change_task (workspace_id, change_id, task_id);
/* A change deleted takes its rows here with it, found by the change alone. */
create index forge_change_task_by_change on forge_change_task (change_id);

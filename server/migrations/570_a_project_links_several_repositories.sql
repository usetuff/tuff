/*
 * Several repositories on one project.
 *
 * The rows of issues, pull requests, comments and deploys already carry
 * their link, so nothing of theirs changes. What goes is the rule of one
 * live link a project, and what was asked of "the project's link" is asked
 * of one of them.
 *
 * Which repository a task belongs to is written down as the task is made
 * and never forgotten (`github_choice`), by triggers, so that no way of
 * making one, now or later, has to remember it. What is not known is sent
 * nowhere: one repository of a project may be private and the next public.
 *
 * Rows: none written, none rewritten; tasks from before have none in
 * github_choice and are decided as they are asked about
 * (`github_repo_of`). Locks, all taken first and in the order a request
 * takes them, so the file never waits on a request that waits on it: SHARE
 * ROW EXCLUSIVE on workspace, project and task, for the new, empty table's
 * keys and task's triggers; ACCESS EXCLUSIVE on github_link, for a nullable
 * column and an index's going, and a plain index built (a row a linked
 * project, so an instant); SHARE ROW EXCLUSIVE on github_issue and
 * github_out for their triggers. Reads go on but for github_link's, writes
 * wait for the moment the file takes.
 *
 * The version before this one runs beside it. A project with one repository
 * is as it was to it. For a project given a second while it still runs, and
 * for good, one of them unlinked again or not:
 * its worker claims nothing of that project, neither an import, a change
 * nor an event, so none is marked done that it did not do, and all of it
 * waits for the worker of this version (`github_out_claim`,
 * `github_events_claim`, whose places `github_out_take` and
 * `github_events_take` have taken); what it had claimed as the second was
 * linked it is told of no link for, rather than taking B's #12 for A's; its
 * two rows of one id into github_out are kept as one; its PUT unlinks both,
 * as "the project's repository" meant there.
 */
set local lock_timeout = '3s';

lock table workspace, project, task in share row exclusive mode;
lock table github_link in access exclusive mode;
lock table github_issue, github_out in share row exclusive mode;

/* The ones that have gone too: when a second was linked is read off them. */
create index github_link_by_project on github_link (project_id, created_at);
drop index github_link_per_project;

/* Where a repository stands among its project's: null is where its row's
   created_at puts it. Turning the sync on, linking again and coming instead
   of another are each a new row, which stands where the old one stood. An
   order, and no date of anything. */
alter table github_link add column place timestamptz;

/* ------------------------------------------ the repository of a task */

/*
 * The repository a task belongs to: chosen as it was made, or the first of
 * those in sync then, or the one its issue was found in. Kept when the
 * issue goes, so that a task put back, or let go of by GitHub, is sent
 * where its words were written for and nowhere else. By the repository's
 * own id: its link is made anew each time its sync is turned on.
 *
 * Null is known to be of none: a task that belonged nowhere as it was put
 * under another, or taken out from under one. Without it the task was its
 * new parent's from then on, and its words went where that one's do.
 */
create table github_choice (
  task_id uuid primary key references task(id) on delete cascade,
  workspace_id uuid not null references workspace(id) on delete cascade,
  project_id uuid not null references project(id) on delete cascade,
  repo_id bigint check (repo_id > 0)
);
create index github_choice_by_project on github_choice (workspace_id, project_id);
/* For a project deleted for good, whose key asks by the project alone. */
create index github_choice_of_project on github_choice (project_id);
alter table github_choice enable row level security;
create policy gc_in_project on github_choice for all to tracker_app
  using (workspace_id in (select staff_workspaces())
         and (current_workspace() is null or workspace_id = current_workspace())
         and project_id in (select visible_projects()))
  with check (workspace_id in (select staff_workspaces())
              and (current_workspace() is null or workspace_id = current_workspace())
              and project_id in (select visible_projects()));
/* Only a repository of this project, kept in sync, for a task of it — asked
   as the person, who sees no other project's rows. */
create policy gc_its_projects_own on github_choice as restrictive for insert to tracker_app
  with check (
    exists (select 1 from task t
            where t.id = task_id and t.project_id = github_choice.project_id and t.workspace_id = github_choice.workspace_id)
    and exists (select 1 from github_link l
                where l.project_id = github_choice.project_id and l.workspace_id = github_choice.workspace_id
                  and l.repo_id = github_choice.repo_id and l.issues and l.deleted_at is null and l.stopped_at is null));
/* The one written as the task was made, put right in the same request; not
   once it has an issue. */
create policy gc_chosen on github_choice as restrictive for update to tracker_app
  with check (
    exists (select 1 from github_link l
            where l.project_id = github_choice.project_id and l.workspace_id = github_choice.workspace_id
              and l.repo_id = github_choice.repo_id and l.issues and l.deleted_at is null and l.stopped_at is null)
    and not exists (select 1 from github_issue g where g.task_id = github_choice.task_id));
grant select, insert, update (repo_id) on github_choice to tracker_app;

/*
 * The repository that stood alone in a project, and when a second was linked
 * beside it. No row for a project that has only ever had one at a time:
 * there everything is as it was before there could be two.
 */
create function github_alone_until(p_project uuid) returns table (repo_id bigint, until timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select a.repo_id, b.created_at
  from github_link a
  join github_link b on b.project_id = a.project_id and b.repo_id <> a.repo_id
    and b.created_at >= a.created_at and (a.deleted_at is null or b.created_at < a.deleted_at)
  where a.project_id = p_project
  order by b.created_at, a.created_at
  limit 1
$$;
revoke all on function github_alone_until(uuid) from public;

/*
 * Which repository a task belongs to, or null for not known: its issue's;
 * the one written down for it, none among them; its parent's;
 * and for one from before any was written down, the repository that stood
 * alone when it was made.
 */
create function github_repo_of(p_project uuid, p_task uuid) returns bigint
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_task task%rowtype;
  v_repo bigint;
begin
  select * into v_task from task t where t.id = p_task and t.project_id = p_project;
  if not found then
    return null;
  end if;
  select l.repo_id into v_repo from github_issue g join github_link l on l.id = g.link_id
  where g.task_id = p_task and g.project_id = p_project and l.project_id = p_project;
  if v_repo is null then
    select c.repo_id into v_repo from github_choice c where c.task_id = p_task and c.project_id = p_project;
    if found then
      return v_repo;
    end if;
  end if;
  if v_repo is null and v_task.parent_id is not null then
    return github_repo_of(p_project, v_task.parent_id);
  end if;
  if v_repo is null then
    select a.repo_id into v_repo from github_alone_until(p_project) a where v_task.created_at < a.until;
  end if;
  return v_repo;
end $$;
revoke all on function github_repo_of(uuid, uuid) from public;

/* A task made: the first in sync, written down, whoever makes it and
   however; a subtask's is its task's. */
create function github_task_made() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from made m join github_link l on l.project_id = m.project_id) then
    return null;
  end if;
  insert into github_choice (task_id, workspace_id, project_id, repo_id)
  select m.id, m.workspace_id, m.project_id, f.repo_id
  from made m
  cross join lateral (
    select l.repo_id from github_link l
    where l.project_id = m.project_id and l.issues and l.deleted_at is null
    order by coalesce(l.place, l.created_at), l.id
    limit 1) f
  where m.parent_id is null
  on conflict (task_id) do nothing;
  insert into github_choice (task_id, workspace_id, project_id, repo_id)
  select k.* from (
    select m.id, m.workspace_id, m.project_id, github_repo_of(m.project_id, m.parent_id) as repo_id
    from made m where m.parent_id is not null) k
  where k.repo_id is not null
  on conflict (task_id) do nothing;
  return null;
end $$;
revoke all on function github_task_made() from public;
create trigger github_task_made after insert on task
  referencing new table as made for each statement execute function github_task_made();

/* A task moved under another or out from under it keeps the repository it
   had: what it was under, or what it was on its own, and none when that is
   not known. Not known in a project that has never had two is not written:
   its sync is off for now, and the repository is still the one it has. */
create function github_task_moved() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_repo bigint;
begin
  if not exists (select 1 from github_link l where l.project_id = new.project_id) then
    return null;
  end if;
  select l.repo_id into v_repo from github_issue g join github_link l on l.id = g.link_id
  where g.task_id = new.id and l.project_id = new.project_id;
  if v_repo is null and old.parent_id is not null then
    v_repo := github_repo_of(new.project_id, old.parent_id);
  elsif v_repo is null then
    select a.repo_id into v_repo from github_alone_until(new.project_id) a where new.created_at < a.until;
  end if;
  if v_repo is null and not exists (select 1 from github_alone_until(new.project_id)) then
    return null;
  end if;
  insert into github_choice (task_id, workspace_id, project_id, repo_id)
  values (new.id, new.workspace_id, new.project_id, v_repo)
  on conflict (task_id) do nothing;
  return null;
end $$;
revoke all on function github_task_moved() from public;
create trigger github_task_moved after update of parent_id on task for each row
  when (old.parent_id is distinct from new.parent_id) execute function github_task_moved();

/* An issue found or made for a task says whose it is; one let go of leaves
   that behind. A row going with its task, project or workspace leaves
   nothing. */
create function github_issue_says() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    insert into github_choice (task_id, workspace_id, project_id, repo_id)
    select t.id, t.workspace_id, t.project_id, l.repo_id
    from task t join workspace w on w.id = t.workspace_id join project p on p.id = t.project_id
    join github_link l on l.id = old.link_id and l.project_id = t.project_id
    where t.id = old.task_id
    on conflict (task_id) do nothing;
  else
    insert into github_choice (task_id, workspace_id, project_id, repo_id)
    select t.id, t.workspace_id, t.project_id, l.repo_id
    from task t join github_link l on l.id = new.link_id and l.project_id = t.project_id
    where t.id = new.task_id
    on conflict (task_id) do update set repo_id = excluded.repo_id where github_choice.repo_id is distinct from excluded.repo_id;
  end if;
  return null;
end $$;
revoke all on function github_issue_says() from public;
create trigger github_issue_says after insert or delete or update of link_id on github_issue
  for each row execute function github_issue_says();

/*
 * A task written from another — a copy, the next of a series, one from a
 * template — belongs where that one does, known or not: not known, the first
 * is not written down for it either, and none is. In the request that made it, by who
 * sees the project.
 */
create function github_choice_carry(p_from uuid, p_to uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_to task%rowtype;
  v_repo bigint;
begin
  select t.* into v_to from task t join task f on f.id = p_from and f.project_id = t.project_id
  where t.id = p_to and t.created_at = now()
    and t.workspace_id = current_workspace() and t.project_id in (select visible_projects())
    and not exists (select 1 from github_issue g where g.task_id = t.id);
  if not found or not exists (select 1 from github_alone_until(v_to.project_id)) then
    return;
  end if;
  v_repo := github_repo_of(v_to.project_id, p_from);
  insert into github_choice (task_id, workspace_id, project_id, repo_id)
  values (p_to, v_to.workspace_id, v_to.project_id, v_repo)
  on conflict (task_id) do update set repo_id = excluded.repo_id;
end $$;
revoke all on function github_choice_carry(uuid, uuid) from public;
grant execute on function github_choice_carry(uuid, uuid) to tracker_app;

/* ----------------------------------------------------- the worker's reading */

/* The project's repositories, the first first. The worker's alone. */
create function github_targets(p_project uuid)
returns table (link_id uuid, repo_id bigint, repo_name text, installation_id bigint, linked_by uuid, issues boolean,
               workspace_id uuid, project_key text)
language sql stable security definer set search_path = public, pg_temp as $$
  select l.id, l.repo_id, l.repo_name, i.installation_id, l.linked_by, l.issues, l.workspace_id, p.key::text
  from github_link l
  join github_install i on i.id = l.install_id and i.deleted_at is null
  join project p on p.id = l.project_id
  where l.project_id = p_project and l.deleted_at is null and l.stopped_at is null
  order by coalesce(l.place, l.created_at), l.id
$$;
revoke all on function github_targets(uuid) from public;
grant execute on function github_targets(uuid) to tracker_worker;

/* What the version before this one asks: the project's one repository. In a
   project that has ever had several it cannot tell whose a task is, and is
   told of none. */
create or replace function github_target(p_project uuid)
returns table (link_id uuid, repo_name text, installation_id bigint, linked_by uuid, issues boolean, workspace_id uuid, project_key text)
language sql stable security definer set search_path = public, pg_temp as $$
  select l.id, l.repo_name, i.installation_id, l.linked_by, l.issues, l.workspace_id, p.key::text
  from github_link l
  join github_install i on i.id = l.install_id and i.deleted_at is null
  join project p on p.id = l.project_id
  where l.project_id = p_project and l.deleted_at is null and l.stopped_at is null
    and not exists (select 1 from github_alone_until(p_project))
$$;

/*
 * The link a task's news goes to, or null for nowhere. Decided here, once:
 *
 * - in a project that has only ever had one repository at a time, the one it
 *   has, as before there could be two;
 * - in any other, the repository the task belongs to (`github_repo_of`),
 *   and nowhere when that is not known, off, stopped or gone. Never another.
 */
create function github_task_link(p_project uuid, p_task uuid)
returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_repo bigint;
begin
  if not exists (select 1 from task t where t.id = p_task and t.project_id = p_project) then
    return null;
  end if;
  if exists (select 1 from github_alone_until(p_project)) then
    v_repo := github_repo_of(p_project, p_task);
    if v_repo is null then
      return null;
    end if;
  end if;
  return (select l.id from github_link l
          where l.project_id = p_project and l.deleted_at is null and l.issues and l.stopped_at is null
            and (v_repo is null or l.repo_id = v_repo));
end $$;
revoke all on function github_task_link(uuid, uuid) from public;
grant execute on function github_task_link(uuid, uuid) to tracker_worker;

/* The same by its repository's name, for whoever sees the task: said before
   a copy is made. */
create function github_task_goes(p_task uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select l.repo_name from task t join github_link l on l.id = github_task_link(t.project_id, t.id)
  where t.id = p_task and t.workspace_id = current_workspace() and t.project_id in (select visible_projects())
$$;
revoke all on function github_task_goes(uuid) from public;
grant execute on function github_task_goes(uuid) to tracker_app;

/*
 * The tasks a text sent to a link's repository names, as they are now: the
 * chip's own words were written by whoever put it there, and may say a title
 * the task has lost. The title only of one that belongs to that same
 * repository; any other is its handle, since its title may be a private
 * repository's and this one public. One of another workspace is not here.
 */
create function github_named(p_link uuid, p_tasks uuid[])
returns table (id uuid, handle text, title text)
language sql stable security definer set search_path = public, pg_temp as $$
  select t.id, p.key::text || '-' || t.number,
         case when t.project_id = l.project_id and t.deleted_at is null and t.template_at is null
                and github_task_link(t.project_id, t.id) = l.id then t.title end
  from github_link l
  join task t on t.workspace_id = l.workspace_id and t.id = any(p_tasks)
  join project p on p.id = t.project_id
  where l.id = p_link
$$;
revoke all on function github_named(uuid, uuid[]) from public;
grant execute on function github_named(uuid, uuid[]) to tracker_worker;

/* Whether a project has ever had two repositories at once: a document has
   none of its own, so there its title is told to neither. */
create function github_had_several(p_project uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from github_alone_until(p_project))
$$;
revoke all on function github_had_several(uuid) from public;
grant execute on function github_had_several(uuid) to tracker_worker;

/* The name GitHub has for a repository now, heard in what it sends or
   answers. For showing, and for the words of an approval; everything is
   asked of GitHub by the id. */
create function github_repo_named(p_installation bigint, p_repo bigint, p_name text) returns void
language sql security definer set search_path = public, pg_temp as $$
  update github_link l set repo_name = p_name
  from github_install i
  where i.id = l.install_id and i.installation_id = p_installation and l.repo_id = p_repo
    and l.deleted_at is null and l.repo_name <> p_name and p_name ~ '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$'
$$;
revoke all on function github_repo_named(bigint, bigint, text) from public;
grant execute on function github_repo_named(bigint, bigint, text) to tracker_worker;

/* ------------------------------------------------------------- the queues */

/* `github_out_claim` as it was, asked by a worker that knows of several. */
create function github_out_take(p_n int)
returns table (id uuid, workspace_id uuid, project_id uuid, kind text, object_id uuid, actor_id uuid)
language sql volatile security definer set search_path = public, pg_temp as $$
  update github_out o set claimed_at = now(), tries = o.tries + 1
  where o.id in (
    select w.id from github_out w
    where w.done_at is null and w.tries < 5
      and (w.claimed_at is null or w.claimed_at < now() - interval '5 minutes')
      /* One at a time a project, in order: a later change never overtakes
         an earlier one to the same issue. */
      and not exists (
        select 1 from github_out b
        where b.project_id = w.project_id and b.done_at is null and b.created_at < w.created_at
          and b.tries < 5)
    order by w.created_at
    limit p_n
    for update skip locked
  )
  returning o.id, o.workspace_id, o.project_id, o.kind, o.object_id, o.actor_id
$$;
revoke all on function github_out_take(int) from public;
grant execute on function github_out_take(int) to tracker_worker;

/* And as the version before asks it: nothing of a project that has ever had
   several. Down to one again, it would send that one the tasks of the one
   unlinked. */
create or replace function github_out_claim(p_n int)
returns table (id uuid, workspace_id uuid, project_id uuid, kind text, object_id uuid, actor_id uuid)
language sql volatile security definer set search_path = public, pg_temp as $$
  update github_out o set claimed_at = now(), tries = o.tries + 1
  where o.id in (
    select w.id from github_out w
    where w.done_at is null and w.tries < 5
      and (w.claimed_at is null or w.claimed_at < now() - interval '5 minutes')
      and not github_had_several(w.project_id)
      and not exists (
        select 1 from github_out b
        where b.project_id = w.project_id and b.done_at is null and b.created_at < w.created_at
          and b.tries < 5)
    order by w.created_at
    limit p_n
    for update skip locked
  )
  returning o.id, o.workspace_id, o.project_id, o.kind, o.object_id, o.actor_id
$$;

/* The same two of the events. */
create function github_events_take(p_n int, p_wait interval default '3 seconds')
returns table (id text, event text, installation_id bigint, payload jsonb)
language sql volatile security definer set search_path = public, pg_temp as $$
  update github_event e set claimed_at = now(), tries = e.tries + 1
  where e.id in (
    select w.id from github_event w
    where w.done_at is null and w.tries < 5
      and w.received_at <= now() - p_wait
      and (w.claimed_at is null or w.claimed_at < now() - interval '5 minutes')
    order by w.received_at
    limit p_n
    for update skip locked
  )
  returning e.id, e.event, e.installation_id, e.payload
$$;
revoke all on function github_events_take(int, interval) from public;
grant execute on function github_events_take(int, interval) to tracker_worker;

create or replace function github_events_claim(p_n int, p_wait interval default '3 seconds')
returns table (id text, event text, installation_id bigint, payload jsonb)
language sql volatile security definer set search_path = public, pg_temp as $$
  update github_event e set claimed_at = now(), tries = e.tries + 1
  where e.id in (
    select w.id from github_event w
    where w.done_at is null and w.tries < 5
      and w.received_at <= now() - p_wait
      and (w.claimed_at is null or w.claimed_at < now() - interval '5 minutes')
      and not exists (
        select 1 from github_install i
        join github_link l on l.install_id = i.id and l.deleted_at is null
        where i.installation_id = w.installation_id and i.deleted_at is null
          and l.repo_id::text = w.payload #>> '{repository,id}' and github_had_several(l.project_id))
    order by w.received_at
    limit p_n
    for update skip locked
  )
  returning e.id, e.event, e.installation_id, e.payload
$$;

/*
 * The version before this one joins a change to the project's links as it
 * queues it, so with two it writes the same id twice in one statement and
 * the person's change fails with it. The second is left out. A row's
 * trigger sees the rows its own statement has already written.
 */
create function github_out_once() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from github_out o where o.id = new.id) then
    return null;
  end if;
  return new;
end $$;
revoke all on function github_out_once() from public;
create trigger github_out_once before insert on github_out for each row execute function github_out_once();

/* ----------------------------------------------- an approval and its merge */

/*
 * Whether an approval's words name this pull request, on this task. A
 * commit always does. A number does (`approval_names_pull`) unless the
 * words say another repository the project has, or the task has another open
 * pull request of that number in another repository: then only the
 * repository's own name beside the number says which. As whoever asks,
 * under their policies.
 *
 * A name is what people write and the id is what is meant: the repository's
 * is the one its link has now, whichever link the row is under, and one that
 * two of the project's go by, a renamed one not heard of yet, says neither.
 */
create function approval_names_this_pull(p_ref text, p_what text, p_task uuid, p_pull uuid, p_sha text)
returns boolean
language sql stable set search_path = public, pg_temp as $$
  with me as (
    select p.number, p.project_id, l.repo_id, n.repo
    from github_pull p join github_link l on l.id = p.link_id
    cross join lateral (
      select lower(coalesce(
        (select c.repo_name from github_link c
         where c.project_id = p.project_id and c.repo_id = l.repo_id and c.deleted_at is null limit 1), l.repo_name)) as repo) n
    where p.id = p_pull
  ), said as (
    /* `acme/api/pull/12` in the ref or the words, `acme/api#12` in the words. */
    select lower(m[1]) as repo
    from me, regexp_matches(coalesce(p_ref, ''), '([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+)/pulls?/' || me.number || '$', 'gi') m
    union
    select lower(m[1])
    from me, regexp_matches(coalesce(p_what, ''), '([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+)(?:#|/pulls?/)' || me.number || '(?![0-9])', 'gi') m
  )
  select coalesce((
    select approval_names_pull(p_ref, null, null, p_sha) or (
      (approval_names_pull(p_ref, p_what, me.number, null) or me.repo in (select repo from said))
      and case
        when me.repo in (select repo from said) then not exists (
          select 1 from github_link l
          where l.project_id = me.project_id and l.deleted_at is null and l.repo_id <> me.repo_id and lower(l.repo_name) = me.repo)
        when exists (
          select 1 from github_pull_task pt
          join github_pull o on o.id = pt.pull_id and o.number = me.number and o.state = 'open' and o.id <> p_pull
          join github_link was on was.id = o.link_id and was.project_id = me.project_id and was.repo_id <> me.repo_id
          where pt.task_id = p_task
            /* Its repository is the project's still, by whichever link: one
               made anew leaves the row on the last. */
            and exists (select 1 from github_link l
                        where l.project_id = me.project_id and l.repo_id = was.repo_id and l.deleted_at is null)
            /* And no later row of the same pull request, under a link made
               since: that one says whether it is open. */
            and not exists (
              select 1 from github_pull n join github_link nl on nl.id = n.link_id
              where n.project_id = o.project_id and n.number = o.number and n.id <> o.id
                and nl.repo_id = was.repo_id and nl.created_at > was.created_at)) then false
        else not exists (
          select 1 from github_link l
          where l.project_id = me.project_id and l.deleted_at is null and l.repo_id <> me.repo_id
            and lower(l.repo_name) in (select repo from said))
      end)
    from me), false)
$$;
revoke all on function approval_names_this_pull(text, text, uuid, uuid, text) from public;
grant execute on function approval_names_this_pull(text, text, uuid, uuid, text) to tracker_app;

/* `fold_merge_approvals` for one pull request, by its row rather than a
   number two repositories can share. The person's, on their press. */
create function fold_pull_approvals(p_task uuid, p_pull uuid, p_sha text)
returns table (id uuid, asked uuid[], spent boolean)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_number int;
begin
  if current_actor() is null or via_tool() or exists (select 1 from agent g where g.actor_id = current_actor()) then
    return;
  end if;
  select p.number into v_number
  from task t
  join github_pull_task pt on pt.task_id = t.id
  join github_pull p on p.id = pt.pull_id and p.id = p_pull and p.project_id = t.project_id
  where t.id = p_task and t.deleted_at is null
    and (current_workspace() is null or t.workspace_id = current_workspace())
    and t.project_id in (select visible_projects());
  if not found then
    return;
  end if;
  return query
    update comment c set closed_at = now(), closed_by = current_actor(), closed_why = 'merged', closed_pull = v_number
    where c.object_type = 'task' and c.object_id = p_task and c.approval_kind = 'github.merge'
      and c.closed_at is null and c.deleted_at is null
      and (
        (c.answered_at is not null and c.approval_used_at is null
         and approval_meaning(c.choices, c.answer) in ('approve', 'always'))
        or (c.answered_at is null and approval_names_this_pull(c.approval_ref, c.approval_what, p_task, p_pull, p_sha)))
    returning c.id, c.asked, (c.answered_at is not null);
end $$;
revoke all on function fold_pull_approvals(uuid, uuid, text) from public;
grant execute on function fold_pull_approvals(uuid, uuid, text) to tracker_app;

/* And `fold_merge_approvals_github`'s: merged there, the worker's alone. */
create function fold_pull_approvals_github(p_task uuid, p_pull uuid, p_sha text, p_login text)
returns table (id uuid, asked uuid[], spent boolean)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_number int;
begin
  if session_user <> 'tracker_worker' then
    return;
  end if;
  select p.number into v_number
  from task t
  join github_pull_task pt on pt.task_id = t.id
  join github_pull p on p.id = pt.pull_id and p.id = p_pull and p.state = 'merged'
  join github_link l on l.id = p.link_id and l.project_id = t.project_id and l.workspace_id = t.workspace_id
                    and l.deleted_at is null and l.stopped_at is null
  where t.id = p_task and t.deleted_at is null;
  if not found then
    return;
  end if;
  return query
    update comment c set closed_at = now(), closed_by = null, closed_why = 'merged', closed_pull = v_number,
                         closed_login = nullif(left(coalesce(p_login, ''), 100), '')
    where c.object_type = 'task' and c.object_id = p_task and c.approval_kind = 'github.merge'
      and c.closed_at is null and c.deleted_at is null
      and (
        (c.answered_at is not null and c.approval_used_at is null
         and approval_meaning(c.choices, c.answer) in ('approve', 'always'))
        or (c.answered_at is null and approval_names_this_pull(c.approval_ref, c.approval_what, p_task, p_pull, p_sha)))
    returning c.id, c.asked, (c.answered_at is not null);
end $$;
revoke all on function fold_pull_approvals_github(uuid, uuid, text, text) from public;
grant execute on function fold_pull_approvals_github(uuid, uuid, text, text) to tracker_worker;

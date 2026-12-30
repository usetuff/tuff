/*
 * A task, an announcement and a comment on a task can be pinned,
 * A moment on the thing itself, as a file has had
 * since migration 088, and who did it.
 */
alter table task add column pinned_at timestamptz, add column pinned_by uuid references actor(id);
alter table post add column pinned_at timestamptz, add column pinned_by uuid references actor(id);
alter table comment add column pinned_at timestamptz, add column pinned_by uuid references actor(id);
create index task_pinned on task (project_id, list_id, sort_key) where pinned_at is not null and deleted_at is null;
create index post_pinned on post (project_id, pinned_at desc) where pinned_at is not null and deleted_at is null;
create index comment_pinned on comment (object_id, pinned_at desc) where pinned_at is not null and deleted_at is null;

/*
 * A pin is about the list the task is in. Moved to another one, finished or
 * put under a task, it is not at the head of that list any more: it lets go
 * by itself, whichever of the ways moved it.
 */
create function task_lets_go_of_its_pin() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  new.pinned_at := null;
  new.pinned_by := null;
  return new;
end $$;
create trigger task_lets_go_of_its_pin before update of list_id, parent_id, completed_at on task
  for each row when (old.pinned_at is not null and (
    new.list_id is distinct from old.list_id or new.parent_id is distinct from old.parent_id
    or (new.completed_at is not null and old.completed_at is null)))
  execute function task_lets_go_of_its_pin();

/* A pin is where it stands, not a change to it: the clock stays, so what
   somebody is writing on it is not refused as written on an older read.
   Named after `touch`, which it takes back. */
create function touch_not_for_a_pin() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if current_setting('app.pinning', true) = '1' then
    new.updated_at := old.updated_at;
  end if;
  return new;
end $$;
create trigger touch_not_for_a_pin before update of pinned_at on task
  for each row execute function touch_not_for_a_pin();
create trigger touch_not_for_a_pin before update of pinned_at on post
  for each row execute function touch_not_for_a_pin();

/* A comment is its author's to change, and pinning it is not changing it:
   whoever is on the project pins it, and nothing else of the row is
   touched. As `resolve_thread` settles one. */
create function pin_comment(p_comment uuid, p_on boolean) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  update comment c
     set pinned_at = case when p_on then coalesce(c.pinned_at, now()) end,
         pinned_by = case when p_on then coalesce(c.pinned_by, current_actor()) end
   where c.id = p_comment and c.object_type = 'task' and c.deleted_at is null
     and c.workspace_id = current_workspace()
     and in_project(c.project_id) and c.project_id in (select visible_projects());
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function pin_comment(uuid, boolean) from public;
grant execute on function pin_comment(uuid, boolean) to tracker_app;

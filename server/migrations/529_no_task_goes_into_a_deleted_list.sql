/*
 * No task goes into a deleted list.
 *
 * `task_stays_in_its_project` (109) asked whether the list was the
 * project's and not whether it was still there. A window open since before
 * somebody deleted the list made its task in it: on no screen, and the
 * clear-out could not remove the list while a task pointed at it.
 *
 * Asked only where a task that stands on its own arrives in a list — made
 * there, or moved there. One already in a deleted list can still be
 * edited, finished and moved out. A subtask is drawn under its parent.
 *
 * The list's row is read with the lock its foreign key takes anyway, so a
 * list being deleted at that moment is waited for and then seen as gone.
 *
 * Rows: none changed. Locks: the function only.
 */
create or replace function task_stays_in_its_project() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  gone timestamptz;
begin
  if new.list_id is not null then
    select deleted_at into gone from task_list
     where id = new.list_id and project_id = new.project_id for key share;
    if not found then
      raise exception 'a list from another project' using errcode = 'check_violation';
    end if;
    if gone is not null and new.parent_id is null
       and (tg_op = 'INSERT' or new.list_id is distinct from old.list_id) then
      raise exception 'That list was deleted. Choose another.' using errcode = 'check_violation';
    end if;
  end if;
  if new.cycle_id is not null
     and not exists (select 1 from cycle where id = new.cycle_id and project_id = new.project_id) then
    raise exception 'a sprint from another project' using errcode = 'check_violation';
  end if;
  if new.parent_id is not null
     and not exists (select 1 from task where id = new.parent_id and project_id = new.project_id) then
    raise exception 'a task from another project' using errcode = 'check_violation';
  end if;
  return new;
end $$;

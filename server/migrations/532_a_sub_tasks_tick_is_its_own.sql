/*
 * A subtask's tick is its own.
 *
 * - `task_finished_follows_list` (migration 038) let the list decide for
 *   every task that came into it, and subtasks travel with their parent: a
 *   parent carried from Todo to In Progress opened every subtask already
 *   done, and lost when it was. A subtask that moves into a list that does
 *   not finish now keeps its tick. One that moves into a list that
 *   finishes is still finished there, and one written into a list is still
 *   what the list says.
 * - Reopening a parent opens the subtasks its finish took along, and no
 *   others (`task_reopening_reaches_parts`). They are known by the time:
 *   both stamps are `now()` of the one transaction that finished them. One
 *   written under a finished task was never ticked by anybody — it is done
 *   since the moment it was made — and opens too. A trigger, because a
 *   parent is reopened by a move, by its tick, by its list being deleted
 *   and by its list no longer finishing. Deleted subtasks are left as they
 *   were, unless they were deleted with the parent.
 *
 * Rows: none changed; a tick already lost is not known any more. Locks:
 * `task`, for the new trigger, and no longer than it takes to add it.
 */

set local lock_timeout = '3s';

create or replace function task_finished_follows_list() returns trigger
language plpgsql as $$
declare finishing boolean;
begin
  if new.list_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.list_id is not distinct from old.list_id then
    return new;
  end if;
  select finishes into finishing from task_list where id = new.list_id;
  if finishing is true and new.completed_at is null then
    new.completed_at := now();
  elsif finishing is not true and new.completed_at is not null
        and (tg_op = 'INSERT' or new.parent_id is null) then
    new.completed_at := null;
  end if;
  return new;
end $$;

create function task_reopening_reaches_parts() returns trigger
language plpgsql as $$
begin
  update task set completed_at = null
  where parent_id = new.id
    and deleted_at is not distinct from new.deleted_at
    and (completed_at = old.completed_at or completed_at = created_at);
  return null;
end $$;

create trigger task_reopening_reaches_parts
  after update of list_id, completed_at on task
  for each row
  when (new.parent_id is null and old.completed_at is not null and new.completed_at is null)
  execute function task_reopening_reaches_parts();

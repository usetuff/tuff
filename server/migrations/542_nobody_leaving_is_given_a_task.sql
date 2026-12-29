/*
 * A task given to an agent in the moment it is disconnected,
 *
 * Whoever ends an agent takes it off the open tasks they can see. One being
 * written then was not among them: it was committed a moment later, on an
 * agent nobody can reach. Under load that was two tasks in three.
 */

/*
 * These are leaving the workspace, until the transaction ends. Whoever has
 * put one of them on a task already is waited for, and the task is there to
 * be found; whoever comes after is told by `assignee_still_here`.
 *
 * Every one in a single call, in the order of their ids. Taken before any
 * task is held, so that what this waits for never waits for a task of its
 * holder's. The first number is a key space of its own, as 31800 and 53600
 * are.
 */
create function actors_leaving(p_ws uuid, p_actors uuid[]) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  x uuid;
begin
  for x in select distinct u from unnest(p_actors) u order by u loop
    perform pg_advisory_xact_lock(54200, hashtext(p_ws::text || x::text));
  end loop;
end $$;
revoke all on function actors_leaving(uuid, uuid[]) from public;

/*
 * Whoever a task is given to is somebody still here. One who has left, or is
 * leaving at this moment, is left off it, and the task is written without
 * them: the refusal for somebody who is gone already is the endpoint's.
 *
 * It never waits. The one giving may hold a task the one leaving needs, and
 * the two would stop each other; finding the lock taken is the answer.
 * Only an open task, and only somebody it did not have: a finished one keeps
 * the names of those who did it. Somebody with no membership at all is not
 * this trigger's to judge.
 */
create function assignee_still_here() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  x uuid;
begin
  if new.completed_at is not null or new.deleted_at is not null then
    return new;
  end if;
  for x in
    select unnest(new.assignee_ids)
    except
    select unnest(case when tg_op = 'UPDATE' then old.assignee_ids else '{}'::uuid[] end)
  loop
    if not pg_try_advisory_xact_lock_shared(54200, hashtext(new.workspace_id::text || x::text))
      /* Asked after the lock: whoever let go of it has committed. */
      or (exists (select 1 from membership m where m.workspace_id = new.workspace_id and m.actor_id = x)
        and not exists (
          select 1 from membership m
          where m.workspace_id = new.workspace_id and m.actor_id = x and m.deleted_at is null))
    then
      new.assignee_ids := array_remove(new.assignee_ids, x);
    end if;
  end loop;
  return new;
end $$;
revoke all on function assignee_still_here() from public;
/* First by its name among the triggers of a write, so the others judge who is left. */
create trigger assignee_still_here before insert or update of assignee_ids on task
  for each row execute function assignee_still_here();

/* 539's, saying first who is leaving. */
create or replace function tasks_hold(p_ws uuid, p_actors uuid[]) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform actors_leaving(p_ws, p_actors);
  perform 1 from task t
  where t.workspace_id = p_ws and t.assignee_ids && p_actors
    and t.completed_at is null and t.deleted_at is null
  order by t.id for no key update;
end $$;

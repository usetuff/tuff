/*
 * One letter to one asker, whatever plan Postgres picks -- 562,
 * `where id in (select … limit 1 for update skip
 * locked)` may be asked again for each row of the outer table, and each time
 * answers with the next one: every letter due was taken, one was sent, and
 * the others waited out a try nobody had made. Asked once now, and kept.
 *
 * Rows: none. Locks: none on a table; the function by its own name.
 */
create or replace function auth_letter_due() returns table (id uuid, kind text, about jsonb, tries int)
language sql security definer set search_path = public, pg_temp as $$
  with due as materialized (
    select d.id from letter_owed d where d.next_at <= now()
    order by d.next_at limit 1 for update skip locked
  )
  update letter_owed l set tries = l.tries + 1, next_at = now() + letter_wait(l.tries + 1)
  from due where l.id = due.id
  returning l.id, l.kind, l.about, l.tries::int
$$;

/*
 * A letter owed. The doors that answer
 * the same for every address write down what they were asked and answer;
 * whether the address has an account is looked up afterwards, and the
 * letter made and sent then. The row stays until the letter has gone, so a
 * server that stops in between leaves it for the worker.
 *
 * `about` is what was typed and where the link should point. Never a link,
 * a code or a token: those are made when the letter is, or worked out from
 * the row's id under a key the database does not hold (`letters.ts`).
 *
 * `next_at` is when somebody else may take it: the server that wrote the
 * row has it until then. `tries` counts the one being made.
 *
 * Rows: a new, empty table. Locks: none on anything that exists.
 */
create table letter_owed (
  id         uuid primary key,
  kind       text not null check (kind in ('sign_up', 'new_address', 'invite')),
  about      jsonb not null check (jsonb_typeof(about) = 'object'),
  tries      smallint not null default 1,
  next_at    timestamptz not null,
  created_at timestamptz not null default now()
);
create index letter_owed_next on letter_owed (next_at);
alter table letter_owed enable row level security;
/* No policy and no grant: the functions below are the only way in. */

/* How long the try being made has before the next: longer than any mail
   service is waited for (`mail.ts`), then further and further apart. */
create function letter_wait(p_try int) returns interval
language sql immutable set search_path = public, pg_temp as $$
  select (array['2 minutes', '5 minutes', '15 minutes', '1 hour', '3 hours', '6 hours']::interval[])[greatest(1, least(p_try, 6))]
$$;

create function auth_letter_owe(p_id uuid, p_kind text, p_about jsonb) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into letter_owed (id, kind, about, next_at) values (p_id, p_kind, p_about, now() + letter_wait(1))
$$;

/* The one that has waited longest of those nobody has any more, to one
   asker, with its next try begun. One, because the time it is theirs for
   runs from here: twenty taken together would run out before the last. */
create function auth_letter_due() returns table (id uuid, kind text, about jsonb, tries int)
language sql security definer set search_path = public, pg_temp as $$
  update letter_owed l set tries = l.tries + 1, next_at = now() + letter_wait(l.tries + 1)
  where l.id in (
    select d.id from letter_owed d where d.next_at <= now()
    order by d.next_at limit 1 for update skip locked)
  returning l.id, l.kind, l.about, l.tries::int
$$;

create function auth_letter_done(p_id uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from letter_owed where id = p_id
$$;

revoke all on function letter_wait(int), auth_letter_owe(uuid, text, jsonb), auth_letter_due(), auth_letter_done(uuid) from public, tracker_app;
grant execute on function auth_letter_owe(uuid, text, jsonb), auth_letter_due(), auth_letter_done(uuid) to tracker_auth;

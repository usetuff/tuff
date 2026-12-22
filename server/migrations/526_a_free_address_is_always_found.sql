/*
 * The next free address of a workspace is found, whatever is taken.
 *
 * `free_workspace_slug` counted `-2`, `-3` and on after a base of up to
 * thirty-six characters. With 999 of such a base taken, `-1000` made
 * forty-one, which no address may be, and so did every number after it:
 * the function never returned, on a connection nobody else could then use.
 *
 * - The base is cut to leave room for its ending, so `-1000` is allowed.
 * - The numbers stop at 9999, and past it the ending is random.
 * - The number is looked for by doubling and then halving rather than one
 *   by one: with 3 000 of a name taken, two dozen lookups for three
 *   thousand, which took half a second of a sign-in connection. It answers
 *   a free number after a taken one, so -2, -3, -4 as before; only where
 *   some were given back in between may it be a later one than the lowest.
 *
 * The same signature, so its grants stay, and the server from before this
 * one calls it as it did. Rows: none changed. Locks: the function only.
 */

set local lock_timeout = '3s';

create or replace function free_workspace_slug(p_name text) returns citext
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  raw text := trim(both '-' from left(coalesce(slugify(p_name), 'workspace'), 36));
  base text := case when length(raw) < 3 then raw || '-team' else raw end;
  most constant int := 9999;
  taken int := 1;    -- the highest number known to be taken; 1 is the base alone
  free int;          -- the lowest known to be free
  n int;
  candidate citext;
  found_free citext;
begin
  if workspace_slug_free(base) then
    return base;
  end if;
  while taken < most and (free is null or free - taken > 1) loop
    n := case when free is null then least(taken * 2, most) else (taken + free) / 2 end;
    candidate := rtrim(left(base, 39 - length(n::text)), '-') || '-' || n;
    if workspace_slug_free(candidate::text) then
      free := n;
      found_free := candidate;
    else
      taken := n;
    end if;
  end loop;
  return coalesce(found_free, (rtrim(left(base, 33), '-') || '-' || left(md5(random()::text), 6))::citext);
end $$;

/*
 * Team wears the workspace's own name and mark, and may have its own domain,
 * as Company and Unlimited do — by decision of 29 December 2026.
 *
 * Every paid plan, then, and Duo not. Read at every request and stored
 * nowhere (migration 323), so every workspace on Team — paid, trialling,
 * gifted or for life — is branded from the moment this runs, and a domain
 * paused by a downgrade from Company to Team connects again at its next
 * check. Still a list and not "anything but solo": a plan nobody has thought
 * about is not branded by being new.
 */
create or replace function plan_branded(p text) returns boolean
language sql immutable set search_path = public as $$
  select coalesce(p in ('team', 'company', 'unlimited'), false)
$$;

/*
 * Which ad a workspace came from.
 *
 * The five `utm_*` marks of the address somebody signed up from, kept once
 * with the workspace that sign-up made. The hosted service's alone: on a
 * server of one's own nothing calls these and both tables stay empty.
 *
 * Neither table is granted to any role: row-level security on, no policy.
 * The sign-in role writes through three definers and the worker clears
 * through one. The application has one, `came_from_mine`, which reads a
 * person their own; reading the rest is the tables' owner's.
 *
 * Rows: none touched. Locks: the reference to `workspace` takes a brief
 * lock on it, which waits for no more than three seconds. The code from
 * before this never asks for any of it.
 */
set local lock_timeout = '3s';

create table workspace_came_from (
  workspace_id uuid primary key references workspace(id) on delete cascade,
  utm_source   text check (length(utm_source) <= 200),
  utm_medium   text check (length(utm_medium) <= 200),
  utm_campaign text check (length(utm_campaign) <= 200),
  utm_content  text check (length(utm_content) <= 200),
  utm_term     text check (length(utm_term) <= 200),
  at           timestamptz not null default now(),
  check (num_nonnulls(utm_source, utm_medium, utm_campaign, utm_content, utm_term) > 0)
);
alter table workspace_came_from enable row level security;
revoke all on workspace_came_from from public, tracker_app, tracker_auth, tracker_worker;

/* The marks of a provider's sign-in that is on its way, under a hash of its state. */
create table came_from_waiting (
  key          text primary key check (length(key) between 20 and 100),
  utm_source   text check (length(utm_source) <= 200),
  utm_medium   text check (length(utm_medium) <= 200),
  utm_campaign text check (length(utm_campaign) <= 200),
  utm_content  text check (length(utm_content) <= 200),
  utm_term     text check (length(utm_term) <= 200),
  expires_at   timestamptz not null default now() + interval '10 minutes'
);
create index came_from_waiting_by_end on came_from_waiting (expires_at);
alter table came_from_waiting enable row level security;
revoke all on came_from_waiting from public, tracker_app, tracker_auth, tracker_worker;

/*
 * The marks put with a workspace: one that signing up made — together with
 * its owner's account, in one transaction, so at one moment — within the
 * hour, and that has none yet. Anything else writes nothing.
 */
create function came_from_keep(
  p_workspace uuid, p_source text, p_medium text, p_campaign text, p_content text, p_term text
) returns boolean
language sql volatile security definer set search_path = public, pg_temp as $$
  with put as (
    insert into workspace_came_from (workspace_id, utm_source, utm_medium, utm_campaign, utm_content, utm_term)
    select w.id, nullif(left(p_source, 200), ''), nullif(left(p_medium, 200), ''), nullif(left(p_campaign, 200), ''),
           nullif(left(p_content, 200), ''), nullif(left(p_term, 200), '')
    from workspace w
    where w.id = p_workspace
      and w.created_at > now() - interval '1 hour'
      and coalesce(nullif(p_source, ''), nullif(p_medium, ''), nullif(p_campaign, ''), nullif(p_content, ''), nullif(p_term, '')) is not null
      and exists (
        select 1 from membership m join app_user u on u.actor_id = m.actor_id
        where m.workspace_id = w.id and m.role = 'owner' and u.created_at = w.created_at)
    on conflict (workspace_id) do nothing
    returning 1
  )
  select exists (select 1 from put)
$$;
revoke all on function came_from_keep(uuid, text, text, text, text, text) from public;
grant execute on function came_from_keep(uuid, text, text, text, text, text) to tracker_auth;

/* Left waiting for ten minutes, for the provider's answer. */
create function came_from_wait(
  p_key text, p_source text, p_medium text, p_campaign text, p_content text, p_term text
) returns void
language sql volatile security definer set search_path = public, pg_temp as $$
  insert into came_from_waiting (key, utm_source, utm_medium, utm_campaign, utm_content, utm_term)
  values (p_key, left(p_source, 200), left(p_medium, 200), left(p_campaign, 200), left(p_content, 200), left(p_term, 200))
  on conflict (key) do nothing
$$;
revoke all on function came_from_wait(text, text, text, text, text, text) from public;
grant execute on function came_from_wait(text, text, text, text, text, text) to tracker_auth;

/* And taken, once, for the workspace that answer made. */
create function came_from_settle(p_key text, p_workspace uuid) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  w came_from_waiting;
begin
  delete from came_from_waiting where key = p_key returning * into w;
  if not found or w.expires_at < now() then return false; end if;
  return came_from_keep(p_workspace, w.utm_source, w.utm_medium, w.utm_campaign, w.utm_content, w.utm_term);
end $$;
revoke all on function came_from_settle(text, uuid) from public;
grant execute on function came_from_settle(text, uuid) to tracker_auth;

/* Those nobody came back for, gone — the worker's, hourly. */
create function came_from_sweep() returns integer
language sql volatile security definer set search_path = public, pg_temp as $$
  with gone as (delete from came_from_waiting where expires_at < now() returning 1)
  select count(*)::int from gone
$$;
revoke all on function came_from_sweep() from public;
grant execute on function came_from_sweep() to tracker_worker;

/*
 * The marks a person's own sign-up brought, for their copy of their data
 * (`GET /api/me/export`). About whoever the session is, and it takes no
 * argument, so nobody can be asked about.
 *
 * Whose they are is written, not worked out: `register_owner` leaves a
 * `register` line naming the new account in the workspace it makes with it,
 * in the one transaction, and `security_event` is never cleared.
 *
 * It refuses, by answering no row: with no session; to an agent, which
 * signed up for nothing; through a token held to some projects; to any
 * other member of that workspace, another owner and one it was handed to
 * later included; and for a workspace that is deleted. Whoever
 * signed up is answered after leaving it or handing it over too: how they
 * arrived is still about them.
 */
create function came_from_mine() returns table (
  utm_source text, utm_medium text, utm_campaign text, utm_content text, utm_term text, at timestamptz
)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.utm_source, c.utm_medium, c.utm_campaign, c.utm_content, c.utm_term, c.at
  from membership m
  join workspace w on w.id = m.workspace_id and w.deleted_at is null
  join workspace_came_from c on c.workspace_id = w.id
  where m.actor_id = current_actor()
    and (select token_projects()) is null
    and exists (
      select 1 from security_event e
      where e.workspace_id = w.id and e.actor_id = m.actor_id and e.kind = 'register' and e.at = w.created_at)
$$;
revoke all on function came_from_mine() from public;
grant execute on function came_from_mine() to tracker_app;

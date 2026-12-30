/*
 * An open link says the same to everybody.
 *
 * Whoever follows a link with somebody's address and not their password is
 * mailed an invitation of their own at that address. It is an ordinary
 * invitation row, so every road that takes one takes it, and it hangs on
 * the one it was sent from (`sent_from`): it holds what that one holds and
 * ends when that one does. One link still lets in one person: the first of
 * them to be taken takes the link, and the rest close with it.
 *
 * Nobody in the workspace sees them. What the owner reads is the
 * invitation they made; a row for each address typed at it would tell them
 * who tried.
 *
 * Rows: none changed; `sent_from` is null on every row there is. Locks:
 * `invite` for the instant of adding an empty column, its key and its
 * triggers -- a small table.
 */
alter table invite add column sent_from uuid references invite(id) on delete cascade;
create index invite_sent_from on invite (sent_from) where sent_from is not null;

/* Hidden from the application whole, for reading and so for revoking by id. */
grant select (sent_from) on invite to tracker_app;
drop policy inv_read on invite;
create policy inv_read on invite for select
  using (role_in(workspace_id) = 'owner'::role_kind and sent_from is null);

/* A place is held by the invitation the owner made, not by whoever typed an address at its link. */
create or replace function workspace_held(ws uuid) returns integer
language sql stable security definer set search_path = public, pg_temp as $$
  select workspace_people(ws) + (
    select count(*)::integer from invite
    where workspace_id = ws and email is not null and sent_from is null
      and used_at is null and deleted_at is null and expires_at > now())
$$;

/*
 * One line for a workspace on the screen for no workspace (273), however
 * many invitations of its the person has: a link asked for its letter four
 * times had listed it four times. `place` is 1 for the one that stands for
 * it -- one taken here before one taken on the workspace's own domain, which
 * may have stopped answering; one the owner sent before one a link did; the
 * newest. Any of them can still be taken by its id. The limit moves to the
 * reader, so many from one workspace do not crowd out another's.
 */
drop function invites_waiting(uuid);
create function invites_waiting(p_actor uuid)
returns table (id uuid, workspace_name text, token_hash text, place int)
language sql stable security definer set search_path = public, pg_temp as $$
  select i.id, w.name, i.token_hash,
         (row_number() over (partition by i.workspace_id
           order by i.mailed_domain is not null, i.sent_from is not null, i.created_at desc, i.id desc))::int
  from invite i
  join workspace w on w.id = i.workspace_id and w.deleted_at is null
  join app_user u on u.actor_id = p_actor and u.email_verified_at is not null
  where i.email = u.email
    and i.used_at is null and i.deleted_at is null and i.expires_at > now()
    and not exists (
      select 1 from membership m
      where m.workspace_id = i.workspace_id and m.actor_id = p_actor and m.deleted_at is null)
    and not exists (
      select 1 from membership m
      where m.workspace_id = i.workspace_id and m.actor_id = p_actor and m.deleted_at > i.created_at)
  order by i.created_at desc
$$;
revoke all on function invites_waiting(uuid) from public;
grant execute on function invites_waiting(uuid) to tracker_app;

/* Taking one takes the link it came from, or is refused with it: no row,
   which `accept_invite` answers as a link no longer good. Given back
   unspent, the link is too. */
create function invite_sent_claims() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.used_at is not null then
    update invite set used_at = new.used_at
    where id = new.sent_from and used_at is null and deleted_at is null and expires_at > now();
    if not found then
      return null;
    end if;
  else
    update invite set used_at = null where id = new.sent_from and used_by is null;
  end if;
  return new;
end $$;
create trigger sent_claims before update of used_at on invite for each row
  when (new.sent_from is not null and (old.used_at is null) <> (new.used_at is null))
  execute function invite_sent_claims();

/* The others close with it, and open again if it is given back. One being
   taken this instant is passed over, not waited for: it is about to be
   refused by the link itself. */
create function invite_sent_others() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.used_by is not null and old.used_by is null then
    update invite set used_by = new.used_by where id = new.sent_from and used_by is null;
  end if;
  if (old.used_at is null) <> (new.used_at is null) then
    update invite set deleted_at = case when new.used_at is not null then now() end
    where id in (select o.id from invite o
                 where o.sent_from = new.sent_from and o.id <> new.id and o.used_at is null
                 for update skip locked);
  end if;
  return null;
end $$;
create trigger sent_others after update of used_at, used_by on invite for each row
  when (new.sent_from is not null)
  execute function invite_sent_others();

/* The link itself taken, revoked or sent again. Not when one of its own took
   it, just above: that one is still being written. */
create function invite_link_closes() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update invite set deleted_at = case when new.used_at is not null or new.deleted_at is not null then now() end
  where id in (select o.id from invite o where o.sent_from = new.id and o.used_at is null for update skip locked);
  return null;
end $$;
create trigger link_closes after update of used_at, deleted_at on invite for each row
  when (new.sent_from is null and pg_trigger_depth() = 0
        and ((old.used_at is null) <> (new.used_at is null) or (old.deleted_at is null) <> (new.deleted_at is null)))
  execute function invite_link_closes();

/*
 * What an open invitation is to an address, asked before anything is known
 * of the address itself -- whether it has an account is not read here.
 * `proves`: this server mailed it there, so whoever holds it reads that
 * inbox. `elsewhere`: handed over by hand for another. `full_up`: a new
 * person would not fit.
 */
create function auth_invite_asked(p_token_hash text, p_email citext)
returns table (link uuid, workspace_id uuid, created_by uuid, proves boolean, elsewhere boolean, full_up boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(i.sent_from, i.id), i.workspace_id, i.created_by,
         coalesce(lower(i.email::text collate "C") = lower(p_email::text collate "C")
                  and lower(i.mailed_to::text collate "C") = lower(p_email::text collate "C"), false),
         i.by_hand and lower(i.email::text collate "C") is distinct from lower(p_email::text collate "C"),
         coalesce(workspace_people(w.id) >= plan_people(w.plan), false)
  from invite i join workspace w on w.id = i.workspace_id
  where i.token_hash = p_token_hash
    and i.used_at is null and i.deleted_at is null and i.expires_at > now()
$$;

/* An invitation to this address from that link: the same one however often
   it is asked for by its id. No row once the link is closed, or this one
   taken. Unmarked as mailed until the letter has gone (`auth_invite_delivered`). */
create function auth_invite_from(p_id uuid, p_link uuid, p_email citext, p_token_hash text)
returns table (workspace_id uuid, created_by uuid, project_ids uuid[], expires_at timestamptz)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into invite (id, workspace_id, email, role, project_ids, rights, token_hash, created_by, expires_at, created_at,
                      may_create_projects, may_create_channels, may_see_members, may_invite_people, may_see_reports,
                      may_connect_agents, client, sent_from)
  select p_id, l.workspace_id, p_email, l.role, l.project_ids, l.rights, p_token_hash, l.created_by, l.expires_at, l.created_at,
         l.may_create_projects, l.may_create_channels, l.may_see_members, l.may_invite_people, l.may_see_reports,
         l.may_connect_agents, l.client, l.id
  from invite l
  where l.id = p_link and l.sent_from is null and p_email is not null and p_token_hash is not null
    and l.used_at is null and l.deleted_at is null and l.expires_at > now()
  /* Held so that the link cannot close between this and the row. */
  for share of l
  on conflict (id) do nothing;
  return query
    select s.workspace_id, s.created_by, s.project_ids, s.expires_at from invite s join invite l on l.id = s.sent_from
    where s.id = p_id and s.token_hash = p_token_hash and s.used_at is null and s.deleted_at is null
      and l.used_at is null and l.deleted_at is null and l.expires_at > now();
end $$;

revoke all on function invite_sent_claims(), invite_sent_others(), invite_link_closes(),
  auth_invite_asked(text, citext), auth_invite_from(uuid, uuid, citext, text) from public, tracker_app;
grant execute on function auth_invite_asked(text, citext), auth_invite_from(uuid, uuid, citext, text) to tracker_auth;

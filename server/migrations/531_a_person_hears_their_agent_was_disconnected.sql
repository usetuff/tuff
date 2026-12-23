/*
 * The person who connected an agent is told, once, that the server ended
 * its connection.
 *
 * 1. `oauth_agent_grant` says when and why the server ended a connection,
 *    and when that was told. Written only where the server ends one: a
 *    spent refresh presented again (`oauth_refresh_take`), a linker who no
 *    longer manages the agent (`oauth_agent_linker_check`, and
 *    `oauth_agent_grant_lost` for the same at a refresh), and ninety days
 *    unused (`oauth_agent_grants_expire`, the worker's). Never by a press.
 * 2. The worker tells it: `oauth_agent_ended_due` and
 *    `oauth_agent_ended_tell`, which marks and writes the note at once.
 * 3. `agents_disconnected` says it on the agent's page.
 *
 * The reason is added to the enum here and named only inside plpgsql
 * bodies, which read it when they run: a value is not usable in the
 * transaction that adds it.
 *
 * Rows: none changed. Three nullable columns and one with a default the
 * catalogue keeps for the rows already there, so no table is rewritten.
 * The code from before this runs on it unchanged: the two functions it
 * calls keep their arguments, their answers and their grants.
 * Locks: SHARE on `api_token` while its new index is built — a tenth of a
 * second on a hundred thousand tokens — and then ACCESS EXCLUSIVE on
 * `oauth_agent_grant` for a moment. In that order, the one
 * `oauth_agent_linker_check` takes them in.
 */

set local lock_timeout = '3s';

/* An agent's tokens, found by the agent. `agent_way_in` and
   `agent_ended_connection` ask of each ended connection, and without this each
   asking read every token there is: with a hundred thousand of them and
   thirty agents the agents' list took over two seconds. */
create index api_token_by_actor on api_token (actor_id);

alter type notify_reason add value if not exists 'agent_disconnected';

alter table oauth_agent_grant
  add column ended_at timestamptz,
  add column ended_why text,
  add column told_at timestamptz,
  add column watched_from timestamptz not null default now(),
  add constraint oauth_agent_grant_ended_why check (ended_why in ('expired', 'reused', 'unlinked')),
  add constraint oauth_agent_grant_ended_whole check ((ended_at is null) = (ended_why is null)),
  add constraint oauth_agent_grant_told_after check (told_at is null or ended_at is not null);
comment on column oauth_agent_grant.ended_at is
  'When the server itself ended this connection; null while it lives and for one ended by hand.';
comment on column oauth_agent_grant.watched_from is
  'A connection that ran out before this is not news: the moment of migration 531 for those made before it.';
create index oauth_agent_grant_untold on oauth_agent_grant (ended_at) where ended_at is not null and told_at is null;

/* ------------------------------------------------------------ the end, said */

/*
 * The server ended this connection. Once: a second call finds it ended.
 * `p_until` is when its tokens would have run out by themselves; past
 * already, that is what ended it, whatever was done to it since — and
 * before it was watched, nothing is said. No row for a person's own
 * connection, so nothing happens for one. Nobody's to run.
 */
create function oauth_agent_grant_end(p_grant uuid, p_until timestamptz, p_why text) returns void
language sql volatile security definer set search_path = public, pg_temp as $$
  update oauth_agent_grant
  set ended_at = case when p_until <= now() then p_until else now() end,
      ended_why = case when p_until <= now() then 'expired' else p_why end
  where id = p_grant and ended_at is null and p_until > watched_from
$$;
revoke all on function oauth_agent_grant_end(uuid, timestamptz, text) from public;

/* 384's, and a replay that ended a live connection says so. The replay's
   update takes the token's row, so of two at once one ends it and the
   other finds nothing left to end. */
create or replace function oauth_refresh_take(p_hash text, p_client uuid)
returns table (actor_id uuid, workspace_id uuid, name text, grant_id uuid, read_only boolean)
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  t record;
  v_gone record;
begin
  update api_token a
  set revoked_at = now(), refresh_hash = null, updated_at = now()
  where a.refresh_hash = p_hash and a.oauth_client_id = p_client
    and a.refresh_expires_at > now() and a.revoked_at is null and a.deleted_at is null
  returning a.actor_id, a.workspace_id, a.name, coalesce(a.oauth_grant, a.id) as g, a.read_only as ro into t;

  if found then
    insert into oauth_refresh_spent (hash, grant_id) values (p_hash, t.g) on conflict do nothing;
    delete from oauth_refresh_spent where spent_at < now() - interval '91 days';
    return query select t.actor_id, t.workspace_id, t.name, t.g, t.ro;
    return;
  end if;

  /* Spent before, and not a moment ago: somebody else has it. */
  for v_gone in
    update api_token a
    set revoked_at = now(), refresh_hash = null, updated_at = now()
    from oauth_refresh_spent s
    where s.hash = p_hash and s.spent_at < now() - interval '10 seconds'
      and a.oauth_grant = s.grant_id and a.oauth_client_id = p_client and a.revoked_at is null
    returning a.oauth_grant as g, greatest(a.expires_at, a.refresh_expires_at) as until
  loop
    perform oauth_agent_grant_end(v_gone.g, v_gone.until, 'reused');
  end loop;
end $$;

/* 269's, and each connection it ends says so. */
create or replace function oauth_agent_linker_check(p_workspace uuid, p_person uuid, p_agent uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_gone record;
begin
  for v_gone in
    update api_token t set revoked_at = now(), refresh_hash = null, updated_at = now()
    from oauth_agent_grant g
    where g.workspace_id = p_workspace
      and (p_person is null or g.linked_by = p_person)
      and (p_agent is null or g.agent_id = p_agent)
      and t.oauth_grant = g.id and t.actor_id = g.agent_id and t.workspace_id = g.workspace_id
      and t.revoked_at is null
      and not oauth_agent_managed(g.agent_id, g.workspace_id, g.linked_by)
    returning g.id as g, greatest(t.expires_at, t.refresh_expires_at) as until
  loop
    perform oauth_agent_grant_end(v_gone.g, v_gone.until, 'unlinked');
  end loop;
end $$;

/*
 * A refresh spent and then refused, because `can()` said the person who
 * linked it no longer manages the agent: the connection is over, and its
 * token is revoked already. The sign-in role's; only for a connection with
 * nothing live left, so it cannot call a working one ended.
 */
create function oauth_agent_grant_lost(p_grant uuid) returns void
language sql volatile security definer set search_path = public, pg_temp as $$
  select oauth_agent_grant_end(p_grant, 'infinity', 'unlinked')
  where not exists (
    select 1 from api_token t where t.oauth_grant = p_grant and t.revoked_at is null and t.deleted_at is null)
$$;
revoke all on function oauth_agent_grant_lost(uuid) from public;
grant execute on function oauth_agent_grant_lost(uuid) to tracker_auth;

/*
 * The connections nothing refreshed for ninety days, noticed: the worker's,
 * first in its hourly clear-out. A refresh revokes the token it spends, so
 * an unrevoked one past its end is one nobody came back with. Five minutes
 * past it: a refresh taken in the last moment may not have committed yet.
 */
create function oauth_agent_grants_expire() returns integer
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  n integer;
begin
  update oauth_agent_grant g set ended_at = x.until, ended_why = 'expired'
  from (
    select t.oauth_grant as id, max(greatest(t.expires_at, t.refresh_expires_at)) as until
    from api_token t
    where t.oauth_grant is not null and t.revoked_at is null and t.deleted_at is null
    group by t.oauth_grant
  ) x
  where x.id = g.id and g.ended_at is null
    and x.until < now() - interval '5 minutes' and x.until > g.watched_from;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function oauth_agent_grants_expire() from public;
grant execute on function oauth_agent_grants_expire() to tracker_worker;

/* ---------------------------------------------------------------- told once */

/*
 * Whether an agent has a way in: one that is live and was used in the last
 * thirty days. A connection is used by a request and by a refresh, whose
 * new token is dated when it is made, and by the Allow that made it; a
 * token of its own only by a request, since each agent is given one when it
 * is connected and may never use it. Or a connection between two tokens of
 * a refresh. Nobody's to run.
 */
create function agent_way_in(p_workspace uuid, p_agent uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
      select 1 from api_token t
      where t.workspace_id = p_workspace and t.actor_id = p_agent
        and t.revoked_at is null and t.deleted_at is null and t.run_id is null
        and case when t.oauth_grant is null then t.last_used_at > now() - interval '30 days' and t.expires_at > now()
                 else greatest(t.last_used_at, t.created_at) > now() - interval '30 days'
                      and greatest(t.expires_at, t.refresh_expires_at) > now() end)
    or exists (
      select 1 from oauth_agent_grant g join oauth_refresh_spent s on s.grant_id = g.id
      where g.workspace_id = p_workspace and g.agent_id = p_agent and g.ended_at is null
        and s.spent_at > now() - interval '1 minute')
$$;
revoke all on function agent_way_in(uuid, uuid) from public;

/*
 * The connection an agent's page and its note are about, when there is
 * one: the one it used last, if the server ended it and nothing has
 * happened since. The end of any other says nothing of the agent, which
 * had moved on from it, and its reason would be the wrong one.
 *
 * Something has happened since when a token of the agent's own was used
 * after the end, or another way in was ended by a press — while it still
 * was one, used in the thirty days before. (Another connection used after
 * the end is the one used last.) Nor when the agent had moved to a token
 * of its own before the end: used later than the connection, which had not
 * been used in the thirty days before it ended. Nor for an agent stopped with its
 * connector's account, whose page says that. Nobody's to run.
 */
create function agent_ended_connection(p_workspace uuid, p_agent uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select g.id
  from (
    select c.id, c.ended_at, greatest(u.at, c.created_at) as used_at
    from oauth_agent_grant c
    left join (
      select t.oauth_grant, max(greatest(t.last_used_at, t.created_at)) as at
      from api_token t
      where t.workspace_id = p_workspace and t.actor_id = p_agent and t.oauth_grant is not null
      group by t.oauth_grant
    ) u on u.oauth_grant = c.id
    where c.workspace_id = p_workspace and c.agent_id = p_agent
    order by greatest(u.at, c.created_at) desc, c.created_at desc, c.id desc
    limit 1
  ) g
  where g.ended_at is not null
    and exists (
      select 1 from agent a
      where a.actor_id = p_agent and a.workspace_id = p_workspace and a.deleted_at is null and a.stopped_at is null)
    and not exists (
      select 1 from api_token t
      left join oauth_agent_grant o on o.id = t.oauth_grant
      where t.workspace_id = p_workspace and t.actor_id = p_agent and t.run_id is null
        and t.oauth_grant is distinct from g.id
        and ((t.oauth_grant is null and t.last_used_at > g.used_at
              and (t.last_used_at > g.ended_at or g.used_at <= g.ended_at - interval '30 days'))
          or (t.revoked_at > g.ended_at and o.ended_at is null
              and case when t.oauth_grant is null then t.last_used_at else greatest(t.last_used_at, t.created_at) end
                  > t.revoked_at - interval '30 days')))
$$;
revoke all on function agent_ended_connection(uuid, uuid) from public;

/*
 * What is ended, not told, and settled: news, or never to be. One the agent
 * used last while another way in was used in the last thirty days is
 * neither yet, and waits here: used again, that one is the later word; left
 * alone, it is not a way in, and this is told. The worker's, which asks
 * `can()` of each and writes the line.
 */
create function oauth_agent_ended_due(p_limit int)
returns table (grant_id uuid, workspace_id uuid, agent_id uuid, agent_name text, person_id uuid, why text)
language sql stable security definer set search_path = public, pg_temp as $$
  /* Asked once an agent, however many of its connections wait. */
  with s as materialized (
    select x.workspace_id, x.agent_id, agent_ended_connection(x.workspace_id, x.agent_id) as news,
           agent_way_in(x.workspace_id, x.agent_id) as way_in
    from (select distinct o.workspace_id, o.agent_id from oauth_agent_grant o
          where o.ended_at is not null and o.told_at is null) x
  )
  select g.id, g.workspace_id, g.agent_id, a.name, g.linked_by, g.ended_why
  from s join oauth_agent_grant g on g.workspace_id = s.workspace_id and g.agent_id = s.agent_id
  join actor a on a.id = g.agent_id
  where g.ended_at is not null and g.told_at is null
    and (s.news is distinct from g.id or not s.way_in)
  order by g.ended_at, g.id
  limit greatest(0, least(p_limit, 500))
$$;
revoke all on function oauth_agent_ended_due(int) from public;
grant execute on function oauth_agent_ended_due(int) to tracker_worker;

/*
 * Told, or marked as told when it is no news (`agent_ended_connection`) or
 * there is nobody to tell (`p_what` null: the worker's `can()` said no).
 * The mark and the note are one transaction, and the mark is only made
 * where there is none, under the row's lock: a second worker, or the same
 * one again, writes nothing. Nothing is marked while the agent has another
 * way in. True when a note was written.
 */
create function oauth_agent_ended_tell(p_grant uuid, p_note uuid, p_what text) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  g oauth_agent_grant%rowtype;
  v_news boolean;
begin
  select * into g from oauth_agent_grant where id = p_grant and ended_at is not null and told_at is null for update;
  if not found then
    return false;
  end if;
  v_news := agent_ended_connection(g.workspace_id, g.agent_id) is not distinct from g.id;
  if v_news and agent_way_in(g.workspace_id, g.agent_id) then
    return false;
  end if;
  update oauth_agent_grant set told_at = now() where id = g.id;

  if not v_news
     or p_what is null
     or not oauth_agent_managed(g.agent_id, g.workspace_id, g.linked_by)
     or not exists (
       select 1 from membership m join workspace w on w.id = m.workspace_id and w.deleted_at is null
       where m.workspace_id = g.workspace_id and m.actor_id = g.linked_by
         and m.deleted_at is null and m.joined_at is not null) then
    return false;
  end if;
  /* Held through their quiet hours, as any note (`notify_when`). */
  insert into notification (id, workspace_id, actor_id, reason, object_type, object_id, what, kind, deliver_after)
  select p_note, g.workspace_id, g.linked_by, 'agent_disconnected', 'actor', g.agent_id, p_what, g.ended_why, n.at
  from notify_when(array[g.linked_by]) n;
  return found;
end $$;
revoke all on function oauth_agent_ended_tell(uuid, uuid, text) from public;
grant execute on function oauth_agent_ended_tell(uuid, uuid, text) to tracker_worker;

/* -------------------------------------------------------------- on its page */

/*
 * The agents of the caller's workspace that the server disconnected, to a
 * member of it: which, why and when. By the note's own two questions, so
 * the page and the note cannot disagree.
 */
create function agents_disconnected() returns table (agent_id uuid, why text, at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  /* Asked once an agent, however many of its connections ended. */
  with s as materialized (
    select agent_ended_connection(x.workspace_id, x.agent_id) as id
    from (select distinct o.workspace_id, o.agent_id from oauth_agent_grant o
          where o.workspace_id = current_workspace() and (select is_member(current_workspace())) and o.ended_at is not null) x
    where not agent_way_in(x.workspace_id, x.agent_id)
  )
  select g.agent_id, g.ended_why, g.ended_at
  from s join oauth_agent_grant g on g.id = s.id
$$;
revoke all on function agents_disconnected() from public;
grant execute on function agents_disconnected() to tracker_app;

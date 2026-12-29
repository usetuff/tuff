/*
 * A refresh that moved a session into a workspace is answered again too.
 *
 * 314 answers a refresh asked again only when the session it wrote is in
 * the same workspace as the one it spent. A session in no workspace whose
 * person has joined one since is renewed into it, so its answer, lost on
 * the way, was not given again: the browser still held the spent token,
 * and the next renewal signed it out.
 *
 * Only from no workspace, and only while they are in the one it moved to.
 * A session in one workspace is never carried into another by this.
 */
create or replace function auth_refresh_again(p_hash text, p_device text, p_within interval)
returns table (session_id uuid, actor_id uuid, workspace_id uuid, token_hash text)
language sql stable security definer set search_path = public, pg_temp as $$
  select n.id, n.actor_id, n.workspace_id, n.token_hash
  from refresh_session s
  join refresh_session n on n.traded_from = s.id
  where s.token_hash = p_hash
    and s.revoked_at is not null
    and s.ended_at is null
    /* Ten seconds at most, and nothing for a window not said. */
    and s.revoked_at > now() - least(greatest(p_within, interval '0'), interval '10 seconds')
    and s.device is not distinct from p_device
    and n.actor_id = s.actor_id
    and (n.workspace_id is not distinct from s.workspace_id
         or (s.workspace_id is null and exists (
               select 1 from membership m
               where m.actor_id = n.actor_id and m.workspace_id = n.workspace_id
                 and m.deleted_at is null and m.joined_at is not null)))
    and n.device is not distinct from s.device
    and n.revoked_at is null
    and n.ended_at is null
    and n.expires_at > now()
  limit 1
$$;
revoke execute on function auth_refresh_again(text, text, interval) from public, tracker_app;
grant execute on function auth_refresh_again(text, text, interval) to tracker_auth;

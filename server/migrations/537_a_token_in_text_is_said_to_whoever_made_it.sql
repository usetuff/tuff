/*
 * A live Tuff token written into a task, a comment or a room is told, once,
 * to whoever made it.
 *
 * 1. `api_token.seen_in_text_at` says when a token was first seen in text
 *    somebody sent. The token goes on working: ending it is a press.
 * 2. `token_in_text_due` answers which of some hashes are live tokens of
 *    the caller's workspace nobody was told of, and whose they are.
 *    `token_in_text_tell` marks one and writes the note at once.
 *
 * Both are the sign-in role's (`tracker_auth`), and the server calls them
 * after the write is answered. The writer hears nothing of it: whether a
 * string is a live token is not a thing a comment can ask.
 *
 * The reason is added to the enum here and named only inside a plpgsql
 * body, which reads it when it runs: a value is not usable in the
 * transaction that adds it.
 *
 * Rows: none changed. One nullable column, so the table is not rewritten,
 * and the code from before this runs on it unchanged.
 * Locks: ACCESS EXCLUSIVE on `api_token` for a moment.
 */

set local lock_timeout = '3s';

alter type notify_reason add value if not exists 'token_in_text';

alter table api_token add column seen_in_text_at timestamptz;
comment on column api_token.seen_in_text_at is
  'When this token was first seen in text sent in its workspace, and its person told; null while it was not.';

/*
 * Whose a token is, when it is live and there is somebody to tell: an
 * agent's is its connector's, who alone makes it a new one
 * (`oauth_agent_managed`), and a person's is theirs. A trial run's own is
 * nobody's: it ends with its run, and nobody can make another. Nobody's to
 * run.
 */
create function token_in_text_person(p_token uuid)
returns table (person_id uuid, agent_id uuid, name text)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.person_id, g.actor_id, coalesce(a.name, t.name)
  from api_token t
  left join agent g on g.actor_id = t.actor_id
  left join actor a on a.id = g.actor_id
  cross join lateral (select coalesce(g.created_by, t.actor_id) as person_id) p
  where t.id = p_token
    and t.revoked_at is null and t.deleted_at is null and t.run_id is null
    and greatest(t.expires_at, t.refresh_expires_at) > now()
    and (g.actor_id is null or oauth_agent_managed(g.actor_id, t.workspace_id, g.created_by))
    and exists (
      select 1 from membership m join workspace w on w.id = m.workspace_id and w.deleted_at is null
      where m.workspace_id = t.workspace_id and m.actor_id = p.person_id
        and m.deleted_at is null and m.joined_at is not null)
$$;
revoke all on function token_in_text_person(uuid) from public;

/* Bound to the workspace the caller is in: a token of another is not
   answered for, and nothing is said of it anywhere. The half that was
   written is the one asked about: a connection's access token ends in an
   hour, and its refresh token, which nobody wrote, lives on. */
create function token_in_text_due(p_hashes text[])
returns table (token_id uuid, person_id uuid, agent_id uuid, name text)
language sql stable security definer set search_path = public, pg_temp as $$
  select t.id, p.person_id, p.agent_id, p.name
  from api_token t cross join lateral token_in_text_person(t.id) p
  where cardinality(p_hashes) <= 20
    and ((t.token_hash = any(p_hashes) and t.expires_at > now())
      or (t.refresh_hash = any(p_hashes) and t.refresh_expires_at > now()))
    and t.workspace_id = current_workspace()
    and t.seen_in_text_at is null
$$;
revoke all on function token_in_text_due(text[]) from public;
grant execute on function token_in_text_due(text[]) to tracker_auth;

/*
 * Marked and told in one transaction, under the token's row: of two
 * comments with the same token at once, one writes a note. Whose it is is
 * asked again here, so what the caller says of the person is not taken.
 * Answers who was told, or null when there was nothing to tell.
 */
create function token_in_text_tell(p_token uuid, p_note uuid, p_what text) returns uuid
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  t record;
  p record;
begin
  select id, workspace_id into t from api_token
  where id = p_token and workspace_id = current_workspace() and seen_in_text_at is null
  for update;
  if not found then
    return null;
  end if;
  select * into p from token_in_text_person(t.id);
  if not found then
    return null;
  end if;
  update api_token set seen_in_text_at = now() where id = t.id;
  /* Held through their quiet hours, as any note (`notify_when`). */
  insert into notification (id, workspace_id, actor_id, reason, object_type, object_id, what, deliver_after)
  select p_note, t.workspace_id, p.person_id, 'token_in_text', 'actor', coalesce(p.agent_id, p.person_id), p_what, n.at
  from notify_when(array[p.person_id]) n;
  return p.person_id;
end $$;
revoke all on function token_in_text_tell(uuid, uuid, text) from public;
grant execute on function token_in_text_tell(uuid, uuid, text) to tracker_auth;

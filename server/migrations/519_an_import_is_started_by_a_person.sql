/*
 * An import is started by a person, and the database asks too — the weekly
 * audit of 20 December 2026, finding 3.
 *
 * The four functions a person's press runs asked for the owner and not how
 * the owner came: a request through a token, an agent, GitHub or another
 * import was refused by the endpoint alone. 494's four, each refusing a
 * tool's request (`via_tool()`) as well.
 *
 * - `tuff_import_begin`, `tuff_import_start`, `tuff_import_invite_once` —
 *   an archive taken in, its import started, and the people in it invited.
 * - `linear_import_stop` — any import stopped, which only a person does.
 *
 * Rows: none changed. Locks: functions only.
 */

set local lock_timeout = '3s';

create or replace function tuff_import_begin(p_id uuid, p_key_enc text, p_archive text, p_teams jsonb, p_print text)
returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if current_actor() is null or via_tool() or role_in(current_workspace()) is distinct from 'owner' then
    raise exception 'not the owner' using errcode = 'insufficient_privilege';
  end if;
  if p_archive !~ ('^' || current_workspace()::text || '/[0-9a-f-]{36}$') then
    raise exception 'not this workspace''s' using errcode = 'insufficient_privilege';
  end if;
  update linear_import set state = 'failed', error = 'Stopped.', key_enc = null, finished_at = now()
  where workspace_id = current_workspace() and actor_id = current_actor() and state = 'waiting';
  insert into linear_import (id, workspace_id, actor_id, key_enc, teams, source, archive_key, archive_print, state)
  values (p_id, current_workspace(), current_actor(), p_key_enc, p_teams, 'tuff', p_archive, p_print, 'waiting');
  return true;
end $$;

create or replace function tuff_import_start(p_id uuid) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if current_actor() is null or via_tool() or role_in(current_workspace()) is distinct from 'owner' then
    return false;
  end if;
  update linear_import set state = 'running', claimed_at = null
  where id = p_id and state = 'waiting' and source = 'tuff' and progress ? 'preview'
    and actor_id = current_actor() and workspace_id = current_workspace()
    and created_at > now() - interval '1 hour';
  if not found then
    return false;
  end if;
  perform import_logged(p_id, 'import.start');
  return true;
exception when unique_violation then
  return false;
end $$;

create or replace function tuff_import_invite_once(p_id uuid) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if current_actor() is null or via_tool() or role_in(current_workspace()) is distinct from 'owner' then
    return false;
  end if;
  update linear_import set progress = progress || jsonb_build_object('invited', 0, 'invited_at', now())
  where id = p_id and source = 'tuff' and state = 'done' and not (progress ? 'invited_at')
    and actor_id = current_actor() and workspace_id = current_workspace();
  return found;
end $$;

create or replace function linear_import_stop(p_id uuid) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if via_tool() then
    return false;
  end if;
  update linear_import
  set state = 'failed', error = 'Stopped.', key_enc = null, finished_at = now()
  where id = p_id and workspace_id = current_workspace()
    and ((state = 'running' and (actor_id = current_actor() or role_in(current_workspace()) = 'owner'))
      or (state = 'waiting' and actor_id = current_actor()));
  if not found then
    return false;
  end if;
  perform import_logged(p_id, 'import.stop');
  return true;
end $$;

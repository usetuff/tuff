/*
 * A run that was ever let push counts as let until it ends.
 *
 * 522 took it as held again once its agent's machine had said hello ten
 * seconds after the switch went off. But a hello is answered with the
 * switch as it is now, and the runner locks a run again only when that
 * says off: a switch turned off and straight back on between two hellos
 * was never heard, the run could still push, and a session on the
 * workspace's own domain could answer its question. No hello says which
 * it was, so none is asked: such a run's questions are answered at the
 * product's own address until it ends.
 *
 * Rows: none. Locks: none on a table.
 */
create or replace function agent_run_let_push(p_workspace uuid, p_agent uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from agent_run r
    where r.agent_id = p_agent and r.workspace_id = p_workspace and r.state = 'running' and not r.trial and not r.on_a_host
      and (r.git_without_asking
           or r.git_held_again_at is not null
           or exists (select 1 from comment u where u.approval_used_by = r.id and u.workspace_id = p_workspace)))
$$;

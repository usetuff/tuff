/*
 * An agent suggests an edit and a person accepts or declines it,
 * A comment on words in a document that also
 * holds what the words would become: columns on the comment, null on every
 * other one.
 *
 * Rows: none written. Locks: ACCESS EXCLUSIVE on comment alone, for the
 * moment five empty columns take; the check is not valid, so nothing is
 * scanned, and it holds for every row written from here on. The index is
 * 557's, concurrently. The key to actor is 565's: it locks actor too, and
 * would hold everybody's row while comment is held.
 */
set local lock_timeout = '3s';

alter table comment
  add column suggested text,
  add column suggested_rev integer,
  add column suggestion_state text,
  add column suggestion_by uuid,
  add column suggestion_at timestamptz;

alter table comment
  add constraint comment_suggestion_shape check (
    (suggested is null and suggested_rev is null and suggestion_state is null
       and suggestion_by is null and suggestion_at is null)
    or (suggested is not null and char_length(suggested) <= 2000
        and suggested_rev is not null and quote is not null and parent_id is null
        and object_type = 'file' and suggestion_state is not null
        and suggestion_state in ('open', 'accepted', 'declined', 'withdrawn', 'stale')
        and (suggestion_state = 'open') = (suggestion_at is null)
        and (suggestion_state <> 'open' or (suggestion_by is null and resolved_at is null)))
  ) not valid;

/*
 * What was suggested stays as it was suggested, and it is decided once.
 * cmt_update lets an author and whoever runs the project change any column,
 * so the row says it: the state moves only inside decide_suggestion, which
 * runs as its owner and not as the app's role.
 */
create function suggestion_stays_as_suggested() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    if new.suggested is not null and new.suggestion_state is distinct from 'open' then
      raise exception 'suggestion_starts_open' using errcode = 'check_violation';
    end if;
    return new;
  end if;
  if new.suggested is distinct from old.suggested or new.suggested_rev is distinct from old.suggested_rev then
    raise exception 'suggestion_fixed' using errcode = 'check_violation';
  end if;
  if old.suggested is not null
     and (new.quote is distinct from old.quote or new.body is distinct from old.body) then
    raise exception 'suggestion_fixed' using errcode = 'check_violation';
  end if;
  if new.suggestion_state is distinct from old.suggestion_state then
    if old.suggestion_state is distinct from 'open' then
      raise exception 'suggestion_decided' using errcode = 'check_violation';
    end if;
    if current_user = 'tracker_app' then
      raise exception 'suggestion_decided_elsewhere' using errcode = 'insufficient_privilege';
    end if;
  elsif new.suggestion_at is distinct from old.suggestion_at
     /* Cleared when the person's account is: on delete set null. */
     or (new.suggestion_by is distinct from old.suggestion_by and new.suggestion_by is not null) then
    raise exception 'suggestion_decided' using errcode = 'check_violation';
  end if;
  return new;
end $$;

create trigger suggestion_stays_as_suggested
  before insert or update of suggested, suggested_rev, suggestion_state, suggestion_by, suggestion_at, quote, body
  on comment for each row execute function suggestion_stays_as_suggested();

/*
 * A suggestion decided. Accepted, declined and out of date are said only in
 * a transaction that asked mayEdit for this document (app.may_edit_file), by
 * a person in person; withdrawn only by its author. Answers done, decided,
 * forbidden or missing.
 */
create function decide_suggestion(thread uuid, decided text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare c comment%rowtype;
begin
  if decided is null or decided not in ('accepted', 'declined', 'withdrawn', 'stale') then
    raise exception 'not_a_decision' using errcode = 'check_violation';
  end if;
  select * into c from comment x
   where x.id = thread and x.suggested is not null and x.deleted_at is null
     and x.workspace_id = current_workspace()
     and x.project_id in (select visible_projects())
   for update;
  if not found then return 'missing'; end if;
  if decided = 'withdrawn' then
    if c.author_id is distinct from current_actor() then return 'forbidden'; end if;
  elsif coalesce(current_setting('app.may_edit_file', true), '') <> c.object_id::text
     or via_tool()
     or exists (select 1 from agent g where g.actor_id = current_actor()) then
    return 'forbidden';
  end if;
  if c.suggestion_state <> 'open' then return 'decided'; end if;
  update comment x
     set suggestion_state = decided, suggestion_by = current_actor(), suggestion_at = now(),
         /* Settled with it, as a resolved thread; one out of date still needs somebody. */
         resolved_at = case when decided <> 'stale' then now() end,
         resolved_by = case when decided <> 'stale' then current_actor() end
   where x.id = thread;
  return 'done';
end $$;
revoke all on function decide_suggestion(uuid, text) from public;
grant execute on function decide_suggestion(uuid, text) to tracker_app;

/* An open suggestion is accepted, declined or withdrawn, never resolved. */
create or replace function resolve_thread(thread uuid, settle boolean) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  update comment c
     set resolved_at = case when settle then coalesce(c.resolved_at, now()) end,
         resolved_by = case when settle then coalesce(c.resolved_by, current_actor()) end
   where c.id = thread and c.quote is not null and c.parent_id is null and c.deleted_at is null
     and c.suggestion_state is distinct from 'open'
     and c.project_id in (select visible_projects());
  get diagnostics n = row_count;
  return n > 0;
end $$;

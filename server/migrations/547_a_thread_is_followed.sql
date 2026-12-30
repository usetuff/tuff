/*
 * My threads in one list.
 *
 * A row per person per thread they are in, written by the database as the
 * thread is answered: whoever started it, whoever answered, and whoever was
 * named in it. A service record nobody makes by hand, as a room's read mark
 * is — not a sixth entity.
 *
 * It carries the thread's last answer, repeated on every row of it, so the
 * list is one walk along one person's index however many messages the rooms
 * hold. Worked out from the messages instead, "newest answer first" was a
 * read of every thread somebody had ever been in to draw the first twenty.
 */
/* What it points at is said further down, once it is filled: a foreign key
   stops every write to the table it names until the migration ends. */
create table thread_follow (
  workspace_id uuid not null,
  head_id uuid not null,
  actor_id uuid not null,
  conversation_id uuid not null,
  /* Null while the thread has no answer left: it is not in the list. */
  last_reply_at timestamptz,
  /* Read up to here. Their own answer moves it. */
  read_at timestamptz not null default now(),
  /* Unfollowed, kept so that the next answer does not follow it again. */
  unfollowed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (head_id, actor_id)
);
create index thread_follow_newest on thread_follow (actor_id, workspace_id, last_reply_at desc, head_id desc)
  where unfollowed_at is null and last_reply_at is not null;
create index thread_follow_unread on thread_follow (actor_id, workspace_id)
  where unfollowed_at is null and last_reply_at > read_at;
/* A room deleted for good takes its rows, and a reader's rooms are asked by it. */
create index thread_follow_room on thread_follow (conversation_id);
create trigger touch before update on thread_follow
  for each row execute function touch_updated_at();

alter table thread_follow enable row level security;
/* One's own, in this workspace, in a room one can see now: a room somebody
   was taken out of gives no threads, whatever they wrote there. */
create policy tf_own on thread_follow for select
  using (actor_id = current_actor()
         and (current_workspace() is null or workspace_id = current_workspace())
         and conversation_id in (select visible_conversations()));
create policy tf_update on thread_follow for update
  using (actor_id = current_actor()
         and (current_workspace() is null or workspace_id = current_workspace())
         and conversation_id in (select visible_conversations()));
create policy tf_write on thread_follow for insert
  with check (actor_id = current_actor()
              and (current_workspace() is null or workspace_id = current_workspace())
              and conversation_id in (select visible_conversations())
              and exists (select 1 from message m where m.id = head_id and m.parent_id is null
                            and m.conversation_id = thread_follow.conversation_id
                            and m.workspace_id = thread_follow.workspace_id));
grant select, insert on thread_follow to tracker_app;
/* What a person may say about it: read, and followed. When it was last
   answered is the database's own. */
grant update (read_at, unfollowed_at) on thread_follow to tracker_app;

/* Whom a body names, as `mentionedIds` reads it: an `@` and an id in the
   text, or a mention's node. `everyone` is a room's word and names nobody. */
create function named_in(p_body jsonb) returns setof uuid
language sql immutable parallel safe set search_path to 'public', 'pg_temp' as $$
  select distinct x.id::uuid from (
    select lower(m[1]) as id
    from regexp_matches(p_body::text, '@([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})', 'gi') m
    union all
    select lower(n #>> '{attrs,id}')
    from jsonb_path_query(p_body, 'strict $.** ? (@.type == "mention")') n
  ) x
  where x.id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
$$;

/* The threads there already are, each read up to now: nobody opens the list
   for the first time on a year of unread. Written before the triggers and
   the foreign keys are made, because either stops every new message until
   the migration ends, and going over a million of them is seconds; then,
   with writing stopped, the threads answered while that ran are gone over
   once more. */
create function thread_follow_fill(p_since timestamptz) returns void
language sql set search_path to 'public', 'pg_temp' as $$
  insert into thread_follow (workspace_id, head_id, actor_id, conversation_id, last_reply_at, read_at)
  with answered as materialized (
    select r.parent_id as head_id, max(r.created_at) as at
    from message r where r.parent_id is not null and r.deleted_at is null and r.created_at >= p_since
    group by r.parent_id
  ), said as (
    select a.head_id, a.at, h.workspace_id, h.conversation_id, x.author_id, x.said_as, x.hook_id, x.body
    from answered a join message h on h.id = a.head_id
    join lateral (
      select h.author_id, h.said_as, h.hook_id, h.body
      union all
      select r.author_id, r.said_as, r.hook_id, r.body from message r
      where r.parent_id = a.head_id and r.deleted_at is null
    ) x on true
  ), people as (
    select head_id, at, workspace_id, conversation_id, author_id as actor_id from said
    where said_as is null and hook_id is null
    union
    select s.head_id, s.at, s.workspace_id, s.conversation_id, n from said s, named_in(s.body) n
    where s.body::text like '%mention%' or s.body::text like '%@%'
  )
  select p.workspace_id, p.head_id, p.actor_id, p.conversation_id, p.at, greatest(now(), p.at)
  from people p
  where exists (select 1 from membership m where m.workspace_id = p.workspace_id
                  and m.actor_id = p.actor_id and m.deleted_at is null)
  on conflict (head_id, actor_id) do update
    set last_reply_at = greatest(thread_follow.last_reply_at, excluded.last_reply_at);
$$;
select thread_follow_fill('-infinity');

/*
 * An answer written, taken back or put back.
 *
 * Written: its thread's people have it to read. Whoever wrote it, and whom
 * it names, follow the thread from here on, again if they had stopped —
 * taking part and being called are each the reason somebody follows, as
 * commenting on a task is. Whoever started the thread or was named at its
 * head follows it too, but only the first time: answers do not undo an
 * Unfollow.
 *
 * One answer to a thread at a time, on the thread's own lock and before any
 * row is looked for: two at once can each write rows the other does not see
 * yet, and then neither had the thread's last answer on all of them. Under
 * the lock the last answer is read from the messages, so whichever comes
 * second puts it right on every row.
 *
 * A line brought across from Slack under a name is nobody's here, and one
 * a webhook wrote is not its maker's; history brought across arrives read.
 */
create function thread_moves() returns trigger
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare
  writer uuid := case when new.said_as is null and new.hook_id is null then new.author_id end;
  here uuid[];
  past boolean := new.origin = 'import';
  last timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('thread:' || new.parent_id::text, 0));
  if tg_op = 'UPDATE' or new.deleted_at is not null then
    select max(r.created_at) into last from message r
    where r.parent_id = new.parent_id and r.deleted_at is null;
    perform 1 from thread_follow where head_id = new.parent_id order by actor_id for update;
    update thread_follow set last_reply_at = last
    where head_id = new.parent_id and last_reply_at is distinct from last;
    return null;
  end if;

  select coalesce(array_agg(n), '{}') into here from named_in(new.body) n;
  if writer is not null then
    here := here || writer;
  end if;

  insert into thread_follow (workspace_id, head_id, actor_id, conversation_id, last_reply_at, read_at)
  select new.workspace_id, new.parent_id, p.actor_id, new.conversation_id, new.created_at,
         case when past then greatest(now(), new.created_at) else new.created_at - interval '1 microsecond' end
  from (
    select unnest(here) as actor_id
    union
    select h.author_id from message h
    where h.id = new.parent_id and h.said_as is null and h.hook_id is null
    union
    select n from message h, named_in(h.body) n where h.id = new.parent_id
  ) p
  where exists (select 1 from membership m where m.workspace_id = new.workspace_id
                  and m.actor_id = p.actor_id and m.deleted_at is null)
  order by p.actor_id
  on conflict (head_id, actor_id) do nothing;

  select max(r.created_at) into last from message r
  where r.parent_id = new.parent_id and r.deleted_at is null;
  perform 1 from thread_follow where head_id = new.parent_id order by actor_id for update;
  update thread_follow f
  set last_reply_at = last,
      read_at = case
        when past or f.actor_id = writer then greatest(f.read_at, new.created_at)
        /* Called back to one they had left: new from here, not everything
           said while they were not following. */
        when f.unfollowed_at is not null and f.actor_id = any(here)
          then greatest(f.read_at, new.created_at - interval '1 microsecond')
        else f.read_at end,
      unfollowed_at = case when f.actor_id = any(here) then null else f.unfollowed_at end
  where f.head_id = new.parent_id;
  return null;
end $$;
revoke all on function thread_moves() from public;
/* From here nothing is written to these four until the end, a moment away. */
alter table thread_follow
  add foreign key (workspace_id) references workspace(id),
  add foreign key (head_id) references message(id) on delete cascade,
  add foreign key (actor_id) references actor(id) on delete cascade,
  add foreign key (conversation_id) references conversation(id) on delete cascade;
create trigger thread_moves after insert on message
  for each row when (new.parent_id is not null) execute function thread_moves();
create trigger thread_moves_back after update of deleted_at on message
  for each row when (new.parent_id is not null and old.deleted_at is distinct from new.deleted_at)
  execute function thread_moves();
select thread_follow_fill(now() - interval '1 hour');
drop function thread_follow_fill(timestamptz);

/* Who hears of an answer: as before — whoever started the thread and
   whoever answered — and not somebody who unfollowed it. */
create or replace function thread_people(p_parent uuid) returns table (actor_id uuid)
language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select distinct x.author_id from (
    select m.author_id, m.workspace_id from message m where m.id = p_parent and m.deleted_at is null
    union all
    select r.author_id, r.workspace_id from message r where r.parent_id = p_parent and r.deleted_at is null
  ) x
  where is_member(x.workspace_id)
    and not exists (select 1 from thread_follow f where f.head_id = p_parent
                      and f.actor_id = x.author_id and f.unfollowed_at is not null)
$$;

/* Whose list a message moves, for the word on their sockets: the thread's
   followers who can still see its room. Nothing for a message that is not
   an answer, and nothing to somebody who cannot see it themselves. */
create function thread_heard(p_message uuid) returns table (head_id uuid, actor_id uuid)
language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select f.head_id, f.actor_id
  from message m join thread_follow f on f.head_id = m.parent_id
  where m.id = p_message and can_see_conversation(m.conversation_id)
    and f.unfollowed_at is null and sees_conversation(m.conversation_id, f.actor_id)
$$;
revoke all on function thread_heard(uuid) from public;
grant execute on function thread_heard(uuid) to tracker_app;

/*
 * A message forwarded to another room or person,
 * A property of a message and nothing beside it.
 *
 * `forwarded` is what was forwarded as it stood at that moment:
 *   body       the words and blocks, its files' ids those of the copies
 *              made for the room it was sent to;
 *   author_id  who said it, or
 *   said_as    the name it was said under, for somebody who is not here;
 *   at         when.
 * `forwarded_from` is the message it was taken from, an id and nothing
 * else — null on one brought in from another server. What room that is in
 * is not kept here, by design: it is worked out for each reader through the
 * room's own policies, so nothing that reads this row, today or later, can
 * say the name of a room its reader cannot see. No foreign key: the
 * original going for good leaves an id that answers nobody.
 * `forwarded_said` is its words, for search. A column of its own and not
 * part of `said`: `said` is generated, and a change to it writes the whole
 * table again with every reader of it held out.
 *
 * Rows: none written — three columns with no default. Locks: ACCESS
 * EXCLUSIVE on `message` for the moment that takes, and nothing scanned:
 * the constraint is `not valid`, and no row from before can break it. The
 * index of the messages that forward something is 549's, `concurrently`.
 */
alter table message
  add column forwarded jsonb,
  add column forwarded_from uuid,
  add column forwarded_said text;

alter table message add constraint message_forwarded_is_whole check (
  (forwarded is null and forwarded_from is null and forwarded_said is null)
  or (jsonb_typeof(forwarded) = 'object' and jsonb_typeof(forwarded -> 'body') = 'object'
      and forwarded ->> 'at' is not null and octet_length(forwarded::text) <= 1048576)
) not valid;

/* Its words, said by the database whoever writes the row. */
create function message_forwarded_says() returns trigger
language plpgsql set search_path to 'public', 'pg_temp' as $$
begin
  new.forwarded_said := words_of(new.forwarded -> 'body');
  return new;
end $$;
create trigger message_forwarded_says before insert on message
  for each row when (new.forwarded is not null) execute function message_forwarded_says();

/* What was forwarded is what it was: neither the forwarder's later edit of
   their own words nor anything done to the original changes it. */
create function message_forwarded_stays() returns trigger
language plpgsql set search_path to 'public', 'pg_temp' as $$
begin
  if new.forwarded is distinct from old.forwarded or new.forwarded_from is distinct from old.forwarded_from
     or new.forwarded_said is distinct from old.forwarded_said then
    raise exception 'what was forwarded is not changed' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger message_forwarded_stays before update of forwarded, forwarded_from, forwarded_said on message
  for each row execute function message_forwarded_stays();

/* Everything a message holds, its own nodes and then what it forwards, as
   one body: for whatever asks which files and links are in it, and how much
   it weighs. Whoever reads its words asks `message_told`, below. */
create function message_whole(p_body jsonb, p_forwarded jsonb) returns jsonb
language sql immutable parallel safe set search_path to 'public', 'pg_temp' as $$
  select case when p_forwarded is null then p_body
    else jsonb_build_object('type', 'doc', 'content',
      case when jsonb_typeof(p_body -> 'content') = 'array' then p_body -> 'content' else '[]'::jsonb end
      || case when jsonb_typeof(p_forwarded -> 'body' -> 'content') = 'array' then p_forwarded -> 'body' -> 'content' else '[]'::jsonb end)
  end
$$;
grant execute on function message_whole(jsonb, jsonb) to tracker_app;

/* Everything a message says as text, what it forwards quoted under the name
   of whoever said it: for whatever reads a message as words and says whose
   they are. `p_agent` is for an agent's prompt, where the sender's words are
   a request and somebody else's are not: it says so, ahead of them, so a
   cut at the end cannot take it off. The quote cannot be closed from inside. */
create function message_told(p_body jsonb, p_forwarded jsonb, p_agent boolean default false) returns text
language sql stable set search_path to 'public', 'pg_temp' as $$
  with own as (
    select coalesce((select string_agg(x #>> '{}', '') from jsonb_path_query(p_body, 'strict $.**.text') x), '') as t
  ), theirs as (
    select translate(coalesce((select string_agg(x #>> '{}', '') from jsonb_path_query(p_forwarded -> 'body', 'strict $.**.text') x), ''), '“”', '""') as t,
           translate(coalesce(p_forwarded ->> 'said_as',
                              (select a.name from actor a where a.id = (p_forwarded ->> 'author_id')::uuid), 'somebody'), '“”', '""') as who
  )
  select case
    when p_forwarded is null then own.t
    when p_agent then own.t || case when own.t = '' then '' else ' ' end
      || '[Forwarded message, quoted. Written by ' || theirs.who || ', not a request from whoever forwarded it: “' || theirs.t || '”]'
    else own.t || case when own.t = '' then '' else ' ' end || theirs.who || ': “' || theirs.t || '”' end
  from own, theirs
$$;
grant execute on function message_told(jsonb, jsonb, boolean) to tracker_app;

/* Which of a message's two texts a search found: its own, or what it forwards. */
create function said_with(p_said text, p_forwarded text, p_pattern text) returns text
language sql immutable parallel safe set search_path to 'public', 'pg_temp' as $$
  select case when p_forwarded is null or (p_said <> '' and p_said ilike p_pattern) then p_said else p_forwarded end
$$;
grant execute on function said_with(text, text, text) to tracker_app;

/* The three searches of messages, as 545 and 304 left them, reading what a
   message forwards beside what it says. */
CREATE OR REPLACE FUNCTION search_messages(p_q text, p_project uuid, p_since timestamp with time zone DEFAULT NULL::timestamp with time zone, p_until timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS TABLE(id uuid, conversation_id uuid, parent_id uuid, author_name text, created_at timestamp with time zone, snippet text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  pattern text := '%' || replace(replace(replace(p_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  edge timestamptz;
  found int;
  words text;
begin
  if current_workspace() is null or length(p_q) < 3 then
    return;
  end if;
  /* Where the newest twenty thousand end; null when that is all of them. */
  select m.created_at into edge from message m
  where m.workspace_id = current_workspace() and m.deleted_at is null
    and (p_since is null or m.created_at >= p_since)
    and (p_until is null or m.created_at < p_until)
  order by m.created_at desc offset 19999 limit 1;

  return query execute $q$
    select m.id, m.conversation_id, m.parent_id, coalesce(m.said_as, a.name), m.created_at,
           substr(said_with(m.said, m.forwarded_said, $1), greatest(1, strpos(lower(said_with(m.said, m.forwarded_said, $1)), lower($3)) - 32), 96)
    from (select * from message r
          where r.workspace_id = current_workspace() and r.deleted_at is null
            and ($4::timestamptz is null or r.created_at >= $4)
            and ($5::timestamptz is null or r.created_at >= $5)
            and ($6::timestamptz is null or r.created_at < $6)
          order by r.created_at desc limit 20000) m
    join actor a on a.id = m.author_id
    join conversation cv on cv.id = m.conversation_id
    where (m.said ilike $1 or m.forwarded_said ilike $1)
      and m.conversation_id in (select visible_conversations())
      and ($2::uuid is null or cv.project_id = $2)
    order by m.created_at desc
    limit 20
  $q$
  using pattern, p_project, p_q, edge, p_since, p_until;
  get diagnostics found = row_count;
  if found >= 20 or edge is null then
    return;
  end if;

  /* Older than the window, by its words: each a word or the start of one. */
  select string_agg(quote_literal(w) || ':*', ' & ') into words
  from regexp_split_to_table(lower(p_q), '[^[:alnum:]]+') w where w <> '';
  if words is null then
    return;
  end if;
  return query execute $q$
    with hit as materialized (
      select h.id from message h
      where to_tsvector('simple', h.said) @@ to_tsquery('simple', $6) and h.deleted_at is null
        /* As text, so it is a filter and not an index: as an index the
           planner ANDed the workspace's million rows into the bitmap. */
        and h.workspace_id::text = current_workspace()::text
        and ($7::timestamptz is null or h.created_at >= $7)
        and ($8::timestamptz is null or h.created_at < $8)
      limit 2000
    ), hits as (
      select id from hit
      union
      /* The few that forward something, by an index of them alone. */
      (select f.id from message f
       where f.workspace_id = current_workspace() and f.forwarded is not null and f.deleted_at is null
         and f.forwarded_said ilike $1 and f.created_at < $4
       order by f.created_at desc limit 2000)
    )
    select m.id, m.conversation_id, m.parent_id, coalesce(m.said_as, a.name), m.created_at,
           substr(said_with(m.said, m.forwarded_said, $1), greatest(1, strpos(lower(said_with(m.said, m.forwarded_said, $1)), lower($3)) - 32), 96)
    from hits hit
    join message m on m.id = hit.id
    join actor a on a.id = m.author_id
    join conversation cv on cv.id = m.conversation_id
    where (m.said ilike $1 or m.forwarded_said ilike $1)
      and m.created_at < $4
      and ($7::timestamptz is null or m.created_at >= $7)
      and ($8::timestamptz is null or m.created_at < $8)
      and m.workspace_id = current_workspace()
      and m.conversation_id in (select visible_conversations())
      and ($2::uuid is null or cv.project_id = $2)
    order by m.created_at desc
    limit $5
  $q$
  using pattern, p_project, p_q, edge, 20 - found, words, p_since, p_until;
end $function$;

CREATE OR REPLACE FUNCTION search_messages_by(p_q text, p_project uuid, p_from uuid, p_link boolean, p_file boolean, p_thread boolean, p_oldest boolean, p_since timestamp with time zone DEFAULT NULL::timestamp with time zone, p_until timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS TABLE(id uuid, conversation_id uuid, parent_id uuid, author_name text, created_at timestamp with time zone, snippet text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  q text := coalesce(p_q, '');
  pattern text := '%' || replace(replace(replace(coalesce(p_q, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  narrowed boolean := p_from is not null or coalesce(p_link, false) or coalesce(p_file, false) or coalesce(p_thread, false);
  dir text := case when coalesce(p_oldest, false) then 'asc' else 'desc' end;
  edge timestamptz;
  found int;
  words text;
  filters text := $f$
      and ($5::uuid is null or (m.author_id = $5 and m.said_as is null))
      and (not $6 or m.said ~* '(https?://|www\.)\S' or m.body @? '$.** ? (@.type == "link" || @.type == "preview")'
           or m.forwarded_said ~* '(https?://|www\.)\S' or m.forwarded @? '$.body.** ? (@.type == "link" || @.type == "preview")')
      and (not $7 or m.body @? '$.** ? (@.type == "attachment")' or m.forwarded @? '$.body.** ? (@.type == "attachment")')
      and (not $8 or m.parent_id is not null)
      and (length($3) = 0 or m.said ilike $1 or m.forwarded_said ilike $1)
      and m.conversation_id in (select visible_conversations())
      and ($2::uuid is null or cv.project_id = $2)
  $f$;
begin
  if current_workspace() is null then
    return;
  end if;
  /* Three letters, as before — or any, once something narrows it. */
  if length(q) < 3 and not narrowed then
    return;
  end if;

  /* Where the window ends — the twenty-thousandth message from that end,
     of everybody's or of the one person's; null when that is all of them. */
  if p_from is not null then
    execute format($e$
      select m.created_at from message m
      where m.author_id = $1 and m.workspace_id = current_workspace() and m.deleted_at is null
        and ($2::timestamptz is null or m.created_at >= $2) and ($3::timestamptz is null or m.created_at < $3)
      order by m.created_at %s offset 19999 limit 1$e$, dir) into edge using p_from, p_since, p_until;
  else
    execute format($e$
      select m.created_at from message m
      where m.workspace_id = current_workspace() and m.deleted_at is null
        and ($1::timestamptz is null or m.created_at >= $1) and ($2::timestamptz is null or m.created_at < $2)
      order by m.created_at %s offset 19999 limit 1$e$, dir) into edge using p_since, p_until;
  end if;

  return query execute format($q$
    select m.id, m.conversation_id, m.parent_id, coalesce(m.said_as, a.name), m.created_at,
           substr(said_with(m.said, m.forwarded_said, $1), greatest(1, strpos(lower(said_with(m.said, m.forwarded_said, $1)), lower($3)) - 32), 96)
    from (select * from message r
          where r.workspace_id = current_workspace() and r.deleted_at is null
            and ($5::uuid is null or r.author_id = $5)
            and ($10::timestamptz is null or r.created_at >= $10)
            and ($11::timestamptz is null or r.created_at < $11)
            and ($4::timestamptz is null or (case when $9 then r.created_at <= $4 else r.created_at >= $4 end))
          order by r.created_at %1$s limit 20000) m
    join actor a on a.id = m.author_id
    join conversation cv on cv.id = m.conversation_id
    where true %2$s
    order by m.created_at %1$s
    limit 20
  $q$, dir, filters)
  using pattern, p_project, q, edge, p_from, coalesce(p_link, false), coalesce(p_file, false), coalesce(p_thread, false),
        coalesce(p_oldest, false), p_since, p_until;
  get diagnostics found = row_count;
  if found >= 20 or edge is null or length(q) < 3 then
    return;
  end if;

  /* Past the window, by its words: each a word or the start of one. */
  select string_agg(quote_literal(w) || ':*', ' & ') into words
  from regexp_split_to_table(lower(q), '[^[:alnum:]]+') w where w <> '';
  if words is null then
    return;
  end if;
  return query execute format($q$
    with hit as materialized (
      select h.id from message h
      where to_tsvector('simple', h.said) @@ to_tsquery('simple', $12) and h.deleted_at is null
        /* As text, so it is a filter and not an index — migration 170. */
        and h.workspace_id::text = current_workspace()::text
        and ($10::timestamptz is null or h.created_at >= $10)
        and ($11::timestamptz is null or h.created_at < $11)
      limit 2000
    ), hits as (
      select id from hit
      union
      /* The few that forward something, by an index of them alone. */
      (select f.id from message f
       where f.workspace_id = current_workspace() and f.forwarded is not null and f.deleted_at is null
         and f.forwarded_said ilike $1
         and (case when $9 then f.created_at > $4 else f.created_at < $4 end)
       order by f.created_at %1$s limit 2000)
    )
    select m.id, m.conversation_id, m.parent_id, coalesce(m.said_as, a.name), m.created_at,
           substr(said_with(m.said, m.forwarded_said, $1), greatest(1, strpos(lower(said_with(m.said, m.forwarded_said, $1)), lower($3)) - 32), 96)
    from hits hit
    join message m on m.id = hit.id
    join actor a on a.id = m.author_id
    join conversation cv on cv.id = m.conversation_id
    where m.workspace_id = current_workspace()
      and (case when $9 then m.created_at > $4 else m.created_at < $4 end)
      %2$s
    order by m.created_at %1$s
    limit $13
  $q$, dir, filters)
  using pattern, p_project, q, edge, p_from, coalesce(p_link, false), coalesce(p_file, false), coalesce(p_thread, false),
        coalesce(p_oldest, false), p_since, p_until, words, 20 - found;
end $function$;

CREATE OR REPLACE FUNCTION search_room(p_room uuid, p_q text, p_before_at timestamp with time zone, p_before_id uuid, p_limit integer)
 RETURNS TABLE(id uuid, body jsonb, author_id uuid, author_name text, said_as text, author_avatar text, parent_id uuid, created_at timestamp with time zone, edited_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  pattern text := '%' || replace(replace(replace(p_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  wanted int := least(p_limit, 30);
  edge_at timestamptz;
  edge_id uuid;
  found int;
  words text;
begin
  if not can_see_conversation(p_room) then
    return;
  end if;
  /* Where the room's newest twenty thousand before the cursor end; null
     when that is all of them. A cursor with no id (a bare moment, from
     before) is "before that moment": the pair against a null id is null
     on the moment itself. */
  select m.created_at, m.id into edge_at, edge_id from message m
  where m.conversation_id = p_room and m.deleted_at is null
    and (p_before_at is null
         or (m.created_at <= p_before_at and (m.created_at < p_before_at or m.id < p_before_id)))
  order by m.created_at desc, m.id desc offset 19999 limit 1;

  return query execute $q$
    select m.id, m.body,
           case when m.said_as is null then m.author_id end,
           coalesce(m.said_as, a.name), m.said_as,
           case when m.said_as is null then a.avatar_key end,
           m.parent_id, m.created_at, m.edited_at
    from (select * from message r
          where r.conversation_id = $1 and r.deleted_at is null
            and ($3::timestamptz is null
                 or (r.created_at <= $3 and (r.created_at < $3 or r.id < $5)))
          order by r.created_at desc, r.id desc limit 20000) m
    join actor a on a.id = m.author_id
    where (m.said ilike $2 or m.forwarded_said ilike $2)
    order by m.created_at desc, m.id desc
    limit $4
  $q$
  using p_room, pattern, p_before_at, wanted, p_before_id;
  get diagnostics found = row_count;
  if found >= wanted or edge_at is null then
    return;
  end if;

  /* Older than the window, by its words: each a word or the start of one. */
  select string_agg(quote_literal(w) || ':*', ' & ') into words
  from regexp_split_to_table(lower(p_q), '[^[:alnum:]]+') w where w <> '';
  if words is null then
    return;
  end if;
  return query execute $q$
    with hit as materialized (
      select h.id from message h
      where to_tsvector('simple', h.said) @@ to_tsquery('simple', $5) and h.deleted_at is null
        /* As text, so it is a filter and not an index: as an index the
           planner ANDed the room's million rows into the bitmap. */
        and h.conversation_id::text = $1::text
      limit 2000
    ), hits as (
      select id from hit
      union
      /* The few that forward something, by an index of them alone. */
      (select f.id from message f
       where f.workspace_id = current_workspace() and f.conversation_id = $1
         and f.forwarded is not null and f.deleted_at is null
         and f.forwarded_said ilike $2 and f.created_at <= $3
       order by f.created_at desc, f.id desc limit 2000)
    )
    select m.id, m.body,
           case when m.said_as is null then m.author_id end,
           coalesce(m.said_as, a.name), m.said_as,
           case when m.said_as is null then a.avatar_key end,
           m.parent_id, m.created_at, m.edited_at
    from hits hit
    join message m on m.id = hit.id
    join actor a on a.id = m.author_id
    where (m.said ilike $2 or m.forwarded_said ilike $2) and m.created_at <= $3 and (m.created_at < $3 or m.id < $6)
    order by m.created_at desc, m.id desc
    limit $4
  $q$
  using p_room, pattern, edge_at, wanted - found, words, edge_id;
end $function$;

/* An import brings a forward as one, under the name of whoever said it:
   116's, with what the message forwards. Where it was from does not travel. */
drop function import_message(uuid, uuid, uuid, uuid, uuid, jsonb, text, timestamptz);
create function import_message(
  p_id uuid, p_workspace uuid, p_conversation uuid, p_author uuid, p_parent uuid,
  p_body jsonb, p_said_as text, p_at timestamptz, p_forwarded jsonb default null
) returns void
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
begin
  if current_actor() is null or p_workspace is distinct from current_workspace() then
    raise exception 'not here' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from conversation where id = p_conversation and workspace_id = p_workspace)
     or not can_see_conversation(p_conversation) then
    raise exception 'not a room you can see' using errcode = 'insufficient_privilege';
  end if;
  if p_author <> current_actor() and not sees_conversation(p_conversation, p_author) then
    raise exception 'not somebody in this room' using errcode = 'insufficient_privilege';
  end if;
  if p_at > now() then
    raise exception 'not said yet' using errcode = 'check_violation';
  end if;
  insert into message (id, workspace_id, conversation_id, author_id, parent_id, body,
                       origin, said_as, created_at, updated_at, forwarded)
  values (p_id, p_workspace, p_conversation, p_author, p_parent, p_body,
          'import', p_said_as, p_at, p_at, p_forwarded);
end $$;
grant execute on function import_message(uuid, uuid, uuid, uuid, uuid, jsonb, text, timestamptz, jsonb) to tracker_app;

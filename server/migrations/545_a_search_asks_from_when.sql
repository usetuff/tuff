/*
 * A search can ask for a stretch of time -- `docs/specs/palette.md`,
 * "From when".
 *
 * Every search function takes two more answers, when what it finds was made:
 * from an instant, and before another. Null is no edge, and is what a call
 * from before this passes, so the server a deploy is replacing goes on
 * asking with the arguments it knows. Nothing else in them is changed.
 *
 * For messages the stretch bounds the window of the newest twenty thousand
 * as well as the answer: asked for last spring, the window is last spring's
 * twenty thousand, and not this month's with nothing in it.
 */

drop function search_tasks(text, uuid);
create function search_tasks(p_q text, p_project uuid, p_since timestamp with time zone DEFAULT NULL, p_until timestamp with time zone DEFAULT NULL)
 RETURNS TABLE(id uuid, number integer, project_id uuid, title text, created_at timestamp with time zone, snippet text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with q as (select '%' || replace(replace(replace(p_q, '\', '\\'), '%', '\%'), '_', '\_') || '%' as l)
  select t.id, t.number, t.project_id, t.title, t.created_at,
         case when t.title ilike q.l then null
              else substr(t.said, greatest(1, strpos(lower(t.said), lower(p_q)) - 32), 96) end
  from task t, q
  where t.workspace_id = current_workspace()
    and t.project_id in (select visible_projects())
    and t.deleted_at is null
    and t.template_at is null
    and (t.title ilike q.l or (length(p_q) >= 3 and t.said ilike q.l))
    and (p_project is null or t.project_id = p_project)
    and (p_since is null or t.created_at >= p_since)
    and (p_until is null or t.created_at < p_until)
  order by t.title ilike q.l desc, t.created_at desc
  limit 20
$function$;
revoke all on function search_tasks(text, uuid, timestamptz, timestamptz) from public;
grant execute on function search_tasks(text, uuid, timestamptz, timestamptz) to tracker_app;

drop function search_posts(text, uuid);
create function search_posts(p_q text, p_project uuid, p_since timestamp with time zone DEFAULT NULL, p_until timestamp with time zone DEFAULT NULL)
 RETURNS TABLE(id uuid, number integer, project_id uuid, title text, created_at timestamp with time zone, snippet text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with q as (select '%' || replace(replace(replace(p_q, '\', '\\'), '%', '\%'), '_', '\_') || '%' as l)
  select p.id, p.number, p.project_id, p.title, p.created_at,
         case when p.title ilike q.l then null
              else substr(p.said, greatest(1, strpos(lower(p.said), lower(p_q)) - 32), 96) end
  from post p, q
  where p.workspace_id = current_workspace()
    and p.project_id in (select visible_projects())
    and p.deleted_at is null
    and (p.audience = 'project' or p.author_id = current_actor())
    and (p.title ilike q.l or (length(p_q) >= 3 and p.said ilike q.l))
    and (p_project is null or p.project_id = p_project)
    and (p_since is null or p.created_at >= p_since)
    and (p_until is null or p.created_at < p_until)
  order by p.title ilike q.l desc, p.created_at desc
  limit 20
$function$;
revoke all on function search_posts(text, uuid, timestamptz, timestamptz) from public;
grant execute on function search_posts(text, uuid, timestamptz, timestamptz) to tracker_app;

drop function search_files(text, uuid);
create function search_files(p_q text, p_project uuid, p_since timestamp with time zone DEFAULT NULL, p_until timestamp with time zone DEFAULT NULL)
 RETURNS TABLE(id uuid, number integer, project_id uuid, title text, created_at timestamp with time zone, snippet text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with q as (select '%' || replace(replace(replace(p_q, '\', '\\'), '%', '\%'), '_', '\_') || '%' as l)
  select f.id, f.number, f.project_id, f.name, f.created_at,
         case when f.name ilike q.l then null
              else substr(f.said, greatest(1, strpos(lower(f.said), lower(p_q)) - 32), 96) end
  from file f, q
  where f.workspace_id = current_workspace()
    and (f.project_id is null or f.project_id in (select visible_projects()))
    and (f.conversation_id is null or f.conversation_id in (select visible_conversations()))
    and (f.audience = 'project' or f.author_id = current_actor()
         or (f.audience = 'chosen' and chosen_for(f.id, f.workspace_id)))
    and (f.held_by is null or f.author_id = current_actor()
         or (current_workspace() is not null and not (f.held_by in (select documents_kept_from_me()))))
    and f.deleted_at is null
    and (f.name ilike q.l or (length(p_q) >= 3 and f.said ilike q.l))
    and (p_project is null or f.project_id = p_project)
    and (p_since is null or f.created_at >= p_since)
    and (p_until is null or f.created_at < p_until)
  order by f.name ilike q.l desc, f.created_at desc
  limit 20
$function$;
revoke all on function search_files(text, uuid, timestamptz, timestamptz) from public;
grant execute on function search_files(text, uuid, timestamptz, timestamptz) to tracker_app;

drop function search_events(text, uuid);
create function search_events(p_q text, p_project uuid, p_since timestamp with time zone DEFAULT NULL, p_until timestamp with time zone DEFAULT NULL)
 RETURNS TABLE(id uuid, number integer, project_id uuid, title text, created_at timestamp with time zone, snippet text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with q as (select '%' || replace(replace(replace(p_q, '\', '\\'), '%', '\%'), '_', '\_') || '%' as l)
  select e.id, e.number, e.project_id, e.title, e.created_at,
         case when e.title ilike q.l then null
              else substr(e.said, greatest(1, strpos(lower(e.said), lower(p_q)) - 32), 96) end
  from event e, q
  where e.workspace_id = current_workspace()
    and e.project_id in (select visible_projects())
    and e.deleted_at is null
    and (e.title ilike q.l or (length(p_q) >= 3 and e.said ilike q.l))
    and (p_project is null or e.project_id = p_project)
    and (p_since is null or e.created_at >= p_since)
    and (p_until is null or e.created_at < p_until)
  order by e.title ilike q.l desc, e.created_at desc
  limit 20
$function$;
revoke all on function search_events(text, uuid, timestamptz, timestamptz) from public;
grant execute on function search_events(text, uuid, timestamptz, timestamptz) to tracker_app;

drop function search_messages(text, uuid);
create function search_messages(p_q text, p_project uuid, p_since timestamp with time zone DEFAULT NULL, p_until timestamp with time zone DEFAULT NULL)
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
           substr(m.said, greatest(1, strpos(lower(m.said), lower($3)) - 32), 96)
    from (select * from message r
          where r.workspace_id = current_workspace() and r.deleted_at is null
            and ($4::timestamptz is null or r.created_at >= $4)
            and ($5::timestamptz is null or r.created_at >= $5)
            and ($6::timestamptz is null or r.created_at < $6)
          order by r.created_at desc limit 20000) m
    join actor a on a.id = m.author_id
    join conversation cv on cv.id = m.conversation_id
    where m.said ilike $1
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
    )
    select m.id, m.conversation_id, m.parent_id, coalesce(m.said_as, a.name), m.created_at,
           substr(m.said, greatest(1, strpos(lower(m.said), lower($3)) - 32), 96)
    from hit
    join message m on m.id = hit.id
    join actor a on a.id = m.author_id
    join conversation cv on cv.id = m.conversation_id
    where m.said ilike $1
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
revoke all on function search_messages(text, uuid, timestamptz, timestamptz) from public;
grant execute on function search_messages(text, uuid, timestamptz, timestamptz) to tracker_app;

drop function search_messages_by(text, uuid, uuid, boolean, boolean, boolean, boolean);
create function search_messages_by(p_q text, p_project uuid, p_from uuid, p_link boolean, p_file boolean, p_thread boolean, p_oldest boolean, p_since timestamp with time zone DEFAULT NULL, p_until timestamp with time zone DEFAULT NULL)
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
      and (not $6 or m.said ~* '(https?://|www\.)\S' or m.body @? '$.** ? (@.type == "link" || @.type == "preview")')
      and (not $7 or m.body @? '$.** ? (@.type == "attachment")')
      and (not $8 or m.parent_id is not null)
      and (length($3) = 0 or m.said ilike $1)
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
           substr(m.said, greatest(1, strpos(lower(m.said), lower($3)) - 32), 96)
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
    )
    select m.id, m.conversation_id, m.parent_id, coalesce(m.said_as, a.name), m.created_at,
           substr(m.said, greatest(1, strpos(lower(m.said), lower($3)) - 32), 96)
    from hit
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
revoke all on function search_messages_by(text, uuid, uuid, boolean, boolean, boolean, boolean, timestamptz, timestamptz) from public;
grant execute on function search_messages_by(text, uuid, uuid, boolean, boolean, boolean, boolean, timestamptz, timestamptz) to tracker_app;

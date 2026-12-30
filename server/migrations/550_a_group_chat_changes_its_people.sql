/*
 * A group chat takes somebody in, is named, and is left,
 *
 * What changed is said in the chat, as a message of whoever changed it with
 * `notice` on it: what it was and about whom, by id. Its body says the same
 * in English, which is what a client from before draws and what a tool reads.
 */
alter table message add column notice jsonb;

/* Written by `room_notice` alone, and nobody's to change: a line that says
   somebody added somebody is not a message its author can make say so. */
create policy message_notice_not_said on message as restrictive for insert with check (notice is null);
create policy message_notice_not_changed on message as restrictive for update using (notice is null) with check (notice is null);

/*
 * A direct conversation of more than two: by everybody who was ever in it,
 * since a group that two are left in is still that group, with what the
 * others said in it, and not the two people's own conversation.
 */
create function is_group_chat(p_conversation uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from conversation c
    where c.id = p_conversation and not c.channel and c.project_id is null and c.deleted_at is null)
  and (select count(*) from conversation_member cm
       where cm.conversation_id = p_conversation and cm.deleted_at is null) > 2
$$;
revoke all on function is_group_chat(uuid) from public;
grant execute on function is_group_chat(uuid) to tracker_app;

/*
 * The line itself, by whoever is in the group and as them. It says what the
 * group's rows say: who is added is in it by now, who is taken out is not,
 * and who leaves says so as the last thing they do there.
 */
create function room_notice(p_id uuid, p_conversation uuid, p_kind text, p_people uuid[] default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me uuid := current_actor();
  ws uuid := current_workspace();
  called text;
  names text;
  said text;
begin
  if me is null or ws is null or not is_group_chat(p_conversation) or not exists (
    select 1 from conversation_member cm join conversation c on c.id = cm.conversation_id
    where cm.conversation_id = p_conversation and cm.actor_id = me and c.workspace_id = ws
      and cm.joined_at is not null and cm.deleted_at is null) then
    raise exception 'not in this group' using errcode = '42501';
  end if;
  if p_kind in ('added', 'removed') then
    if coalesce(cardinality(p_people), 0) = 0 or exists (
      select 1 from unnest(p_people) x
      where not exists (
        select 1 from conversation_member cm
        where cm.conversation_id = p_conversation and cm.actor_id = x and cm.deleted_at is null
          and (cm.joined_at is not null) = (p_kind = 'added'))) then
      raise exception 'not what the group says' using errcode = '22023';
    end if;
    select string_agg(a.name, ', ' order by a.name) into names from actor a where a.id = any(p_people);
  end if;
  select c.name into called from conversation c where c.id = p_conversation;
  said := case p_kind
    when 'added' then 'Added ' || names || ' to the chat'
    when 'removed' then 'Removed ' || names || ' from the chat'
    when 'left' then 'Left the chat'
    when 'renamed' then case when called is null then 'Removed the chat’s name' else 'Named the chat ' || called end
  end;
  if said is null then
    raise exception 'no such notice' using errcode = '22023';
  end if;
  insert into message (id, workspace_id, conversation_id, author_id, body, notice)
  values (p_id, ws, p_conversation, me,
          jsonb_build_object('type', 'doc', 'content', jsonb_build_array(jsonb_build_object(
            'type', 'paragraph', 'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', said))))),
          jsonb_strip_nulls(jsonb_build_object('kind', p_kind, 'people', to_jsonb(p_people),
                                               'name', case when p_kind = 'renamed' then called end)));
end $$;
revoke all on function room_notice(uuid, uuid, text, uuid[]) from public;
grant execute on function room_notice(uuid, uuid, text, uuid[]) to tracker_app;

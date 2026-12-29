/*
 * A message just sent can be taken back —
 * `docs/specs/message-edit.md`, "Taken back as it is sent".
 *
 * Not the same as deleting it. Delete leaves the notes it made, since a
 * deleted message was said and may have been read; this one is for a slip
 * noticed at once, so the unread notes it put in people's inboxes go with
 * it, and what it carried is loose again, to be sent with the words when
 * they are put right. Twenty seconds: the screen offers ten, and the press
 * has a slow network to cross.
 *
 * The notes are found by their moment and their writer: a note is written
 * in its message's transaction, so the two have one `now()`. One a reader
 * already had and this message only moved up (`notify_once`) is older than
 * the message — its id says when it was made — and stays: it is about
 * something else as well. An agent's is left: its run has begun on it, or
 * finds the message gone, as after a delete.
 *
 * Answers whose notes went, or null when it is not the caller's, is not
 * here, or was sent too long ago.
 */
create function message_unsend(p_message uuid) returns uuid[]
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare
  me uuid := current_actor();
  ws uuid := current_workspace();
  m record;
  gone uuid[];
begin
  if me is null or ws is null or not is_member(ws) then
    return null;
  end if;
  select conversation_id, created_at into m from message
  where id = p_message and workspace_id = ws and author_id = me and said_as is null
    and deleted_at is null and created_at > now() - interval '20 seconds'
    and can_see_conversation(conversation_id)
  for update;
  if not found then
    return null;
  end if;
  update message set deleted_at = now() where id = p_message;
  update file set origin_type = null, origin_id = null
  where workspace_id = ws and origin_type = 'message' and origin_id = p_message and author_id = me
    and conversation_id = m.conversation_id and held_by is null and deleted_at is null;
  with went as (
    update notification n set deleted_at = now()
    where n.workspace_id = ws and n.object_type = 'conversation' and n.object_id = m.conversation_id
      and n.by_id = me and n.created_at = m.created_at and n.read_at is null and n.deleted_at is null
      /* The first twelve digits of a v7 id are its millisecond. */
      and to_timestamp((('x' || left(replace(n.id::text, '-', ''), 12))::bit(48)::bigint) / 1000.0) > m.created_at - interval '5 seconds'
      and not exists (select 1 from agent g where g.actor_id = n.actor_id)
    returning n.actor_id)
  select coalesce(array_agg(distinct actor_id), '{}') into gone from went;
  return gone;
end $$;
revoke all on function message_unsend(uuid) from public;
grant execute on function message_unsend(uuid) to tracker_app;

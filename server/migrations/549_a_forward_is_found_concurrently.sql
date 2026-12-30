/*
 * The messages that forward something, by their room and time: what a
 * search past the newest twenty thousand reads, and a room's Shared links.
 * Built `concurrently`, so chat takes writes the
 * whole time.
 *
 * One statement, outside a transaction (`onItsOwn`). Rows: none written.
 * Locks: SHARE UPDATE EXCLUSIVE on `message`.
 */
create index concurrently if not exists message_forwards on message (workspace_id, conversation_id, created_at desc, id desc)
  where forwarded is not null and deleted_at is null;

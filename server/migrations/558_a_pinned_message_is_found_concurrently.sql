/*
 * A room's pinned messages, the latest pin first:
 * read with every opening of a room. Built `concurrently`, so chat takes
 * writes the whole time.
 *
 * One statement, outside a transaction. Rows: none written. Locks: SHARE
 * UPDATE EXCLUSIVE on `message`.
 */
create index concurrently if not exists message_pinned on message (conversation_id, pinned_at desc)
  where pinned_at is not null and deleted_at is null;

/*
 * The questions in a room, the open ones first to hand: the row over a
 * room's line, Needs you, asking again, and what a run took (migration 560). Built `concurrently`, so chat takes
 * writes the whole time. Deleted ones too: a run keeps what it was given
 * when the message that gave it is taken away.
 *
 * One statement, outside a transaction. Rows: none written. Locks: SHARE
 * UPDATE EXCLUSIVE on `message`.
 */
create index concurrently if not exists message_questions on message (conversation_id, answered_at, created_at)
  where choices is not null;

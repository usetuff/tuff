/*
 * A document's open suggestions: counted
 * before another is laid down. Built concurrently, so comments take writes
 * the whole time.
 *
 * One statement, outside a transaction. Rows: none written. Locks: SHARE
 * UPDATE EXCLUSIVE on comment.
 */
create index concurrently if not exists comment_open_suggestions on comment (object_id)
  where suggestion_state = 'open' and deleted_at is null;

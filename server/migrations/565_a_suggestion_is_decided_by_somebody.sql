/*
 * Who decided a suggestion is somebody: the
 * key 556 left out, so that actor is not locked while comment is held whole.
 *
 * Rows: none written. Locks: SHARE ROW EXCLUSIVE on comment and on actor, for
 * the moment the key takes: reads go on, writes to both wait. It is not
 * valid, so nothing is scanned, and it holds for every row written from here
 * on; the rows before it have nobody there.
 */
set local lock_timeout = '3s';

alter table comment
  add constraint comment_suggestion_by_fkey foreign key (suggestion_by) references actor(id) on delete set null not valid;

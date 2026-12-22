/*
 * The approval a run used, found by the run: `agent_run_let_push` asks it
 * of a run going when a question is answered on a workspace's own domain,
 * and a run deleted lets go of its approval (`on delete set null`). Nothing
 * held the column, so both read every comment there is.
 *
 * One statement, outside a transaction (`onItsOwn`). If a build is cut off
 * it leaves an invalid index that `if not exists` takes as done: drop it
 * `concurrently` by hand, delete this file's row from `schema_migration`,
 * and start again. Rows: none. Locks:
 * SHARE UPDATE EXCLUSIVE on `comment`: writes go on while it is built.
 */
create index concurrently if not exists comment_approval_used on comment (approval_used_by) where approval_used_by is not null;

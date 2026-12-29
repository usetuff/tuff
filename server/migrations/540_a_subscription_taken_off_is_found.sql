/*
 * What somebody stopped following, found by the thing and the person.
 * `follow_for` asks for it first, to put it back, and the table's other
 * indexes hold only what is followed now: so each follow read every row
 * there is. Handing an agent's tasks over follows up to a hundred in one
 * statement, with all of them held (539).
 *
 * One statement, outside a transaction (`onItsOwn`). If a build is cut off
 * it leaves an invalid index that `if not exists` takes as done: drop it
 * `concurrently` by hand, delete this file's row from `schema_migration`,
 * and start again. Rows: none. Locks:
 * SHARE UPDATE EXCLUSIVE on `subscription`: writes go on while it is built.
 */
create index concurrently if not exists subscription_taken_off on subscription (object_id, actor_id) where deleted_at is not null;

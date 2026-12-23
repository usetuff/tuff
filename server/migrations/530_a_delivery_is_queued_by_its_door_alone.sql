/*
 * The second half of 527.
 * **Ship it in a deploy after 527's**: a container still
 * running the code from before 527 queues deliveries as the application and
 * names the old keys, and every delivery that reached it once this is
 * applied would be lost — GitHub does not send one twice.
 *
 * 1. A delivery is queued by the sign-in role alone. SQL run as the
 *    application could queue one nobody had signed.
 * 2. The `forge_*` keys without the workspace first go; 527 made the ones
 *    that stay. `forge_change_task`'s primary key becomes 527's index.
 *
 * Rows: none read into, changed or removed, and no table is rewritten.
 * Locks: ACCESS EXCLUSIVE for a moment on the three `forge_*` tables.
 */

set local lock_timeout = '3s';

revoke execute on function forge_event_put(uuid, text, text, jsonb) from public, tracker_app;
revoke execute on function github_event_put(text, text, bigint, jsonb) from public, tracker_app;

drop index forge_link_per_project;
drop index forge_change_once;
alter table forge_change_task drop constraint forge_change_task_pkey;
alter table forge_change_task add constraint forge_change_task_pkey primary key using index forge_change_task_one;

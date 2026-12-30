/*
 * A message is pinned in its room. A moment
 * on the message, as a comment has had since 551, and who did it. Whoever
 * the room's own policies let write to its rows pins one, so no function of
 * its own: `msg_update` is asked, and a line about the group is refused by
 * `message_notice_not_changed`.
 *
 * Rows: none written. Locks: ACCESS EXCLUSIVE on `message` for the moment
 * two empty columns take; the key is `not valid`, so nothing is scanned.
 * The index is 558's, `concurrently`.
 */
alter table message add column pinned_at timestamptz, add column pinned_by uuid;
alter table message add constraint message_pinned_by_fkey foreign key (pinned_by) references actor(id) not valid;

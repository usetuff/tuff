/*
 * A channel wears a mark, as a project does.
 *
 * `mark_icon`, one of the glyph names in `MarkIcon`, and `mark_tint`, 0–9,
 * an index into the ten tints: both null until somebody chooses, and null
 * is what the channel's id gives. A direct conversation is its people and
 * has neither.
 *
 * Rows: none changed. Locks: ACCESS EXCLUSIVE on `conversation` for two
 * columns with no default and checks true of null, so nothing is rewritten.
 */

set local lock_timeout = '3s';

alter table conversation
  add column mark_icon text,
  add column mark_tint smallint;

alter table conversation
  add constraint conversation_mark_icon_short
    check (mark_icon is null or length(mark_icon) between 1 and 20),
  add constraint conversation_mark_tint_known
    check (mark_tint is null or mark_tint between 0 and 9),
  add constraint conversation_mark_a_channel
    check ((mark_icon is null and mark_tint is null) or channel);

comment on column conversation.mark_icon is 'The glyph chosen for a channel; null is the one its id gives.';

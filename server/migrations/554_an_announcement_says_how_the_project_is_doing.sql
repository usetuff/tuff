/*
 * An announcement can say how the project is doing,
 * A word on the announcement, and the last
 * one said is the project's: there is no second place that could disagree.
 */
alter table post add column health text
  constraint post_health_is_one_of check (health in ('on_track', 'at_risk', 'off_track'));
create index post_says_health on post (project_id, created_at desc)
  where health is not null and deleted_at is null and audience = 'project';

/*
 * Discord.
 *
 * The same news Slack is told, to a Discord channel, by the channel's own
 * webhook. One table, `slack_link`, holds both: what is decided about a
 * place the work is sent to — it stops when whoever chose it leaves, when
 * their account is proved somebody else's, when the workspace is deleted —
 * is decided about the row, whichever product it is in.
 *
 * A webhook's address is its secret, whole: whoever has it posts in that
 * channel. It is sealed, and like Slack's token the application may write
 * it and never read it back; only the worker's claim hands it over.
 */

alter table slack_link add column service text not null default 'slack' check (service in ('slack', 'discord'));
alter table slack_link add column webhook_enc text;
alter table slack_link alter column connection_id drop not null;
alter table slack_link drop constraint slack_link_channel_id_check;
alter table slack_link add constraint slack_link_channel_id_check check (
  case service when 'slack' then channel_id ~ '^[CG][A-Z0-9]{2,30}$' else channel_id ~ '^[0-9]{5,25}$' end);
/* Slack's on a connection, Discord's on its own address and never both.
   A stopped one keeps no address. */
alter table slack_link add constraint slack_link_way check (
  case service when 'slack' then connection_id is not null and webhook_enc is null
               else connection_id is null and (webhook_enc is not null or deleted_at is not null or stopped_at is not null) end);

/* However it ends — by a press, or by one of the functions that stop what
   somebody leaving had set — the address goes with it: here, so no way of
   ending one has to remember to. */
create function slack_link_forgets() returns trigger
language plpgsql as $$
begin
  new.webhook_enc := null;
  return new;
end $$;
create trigger slack_link_forgets
  before update of stopped_at, deleted_at on slack_link
  for each row when (new.webhook_enc is not null and (new.stopped_at is not null or new.deleted_at is not null))
  execute function slack_link_forgets();

drop index slack_link_per_project;
create unique index slack_link_per_project on slack_link (project_id, service) where deleted_at is null;

/* The columns the application may read, one by one: a grant on the whole
   table would have taken the new one with it. */
revoke select on slack_link from tracker_app;
grant select (id, workspace_id, project_id, connection_id, service, channel_id, channel_name, private, linked_by,
              created_at, stopped_at, stopped, deleted_at) on slack_link to tracker_app;

/* A live Discord row is the owner's to write, here as well as in the
   handler: there is no connection of the owner's behind it to check. */
drop policy sl_in_project on slack_link;
create policy sl_in_project on slack_link for all to tracker_app
  using (workspace_id = current_workspace() and project_id in (select visible_projects()))
  with check (workspace_id = current_workspace() and project_id in (select visible_projects())
              and case service
                when 'slack' then exists (select 1 from slack_connection sc
                                          where sc.id = connection_id and sc.workspace_id = slack_link.workspace_id)
                else deleted_at is not null or role_in(current_workspace()) = 'owner' end);

/* 164's, once for each place the project's news goes: what is news is
   decided once, and each is owed it. */
create or replace function slack_queue(p_action text, p_project uuid, p_object uuid, p_actor uuid) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  links uuid[];
  k text;
  c uuid;
  ln text;
  n int;
begin
  if current_workspace() is null or p_project is null or p_object is null then
    return 0;
  end if;
  /* A channel that has two hundred waiting is not told the two hundred and
     first: a script making tasks all day is not a queue for everybody. */
  select array_agg(sl.id) into links
  from slack_link sl left join slack_connection sc on sc.id = sl.connection_id and sc.workspace_id = sl.workspace_id
  where sl.project_id = p_project and sl.workspace_id = current_workspace()
    and sl.deleted_at is null and sl.stopped_at is null
    and (sl.service = 'discord' or (sc.id is not null and sc.deleted_at is null and sc.broken_at is null))
    and (select count(*) from slack_out o where o.link_id = sl.id and o.done_at is null) < 200;
  if links is null then
    return 0;
  end if;

  if p_action = 'task.create' then
    select tl.name into ln from task t left join task_list tl on tl.id = t.list_id
    where t.id = p_object and t.project_id = p_project and t.parent_id is null and t.deleted_at is null
      /* Made now: a task restored from the bin is recorded as made, and was
         news once already. */
      and t.created_at = now();
    if not found then
      return 0;
    end if;
    k := 'created';
  elsif p_action = 'task.update' then
    if not exists (select 1 from task where id = p_object and project_id = p_project and parent_id is null
                   and deleted_at is null and completed_at = now()) then
      return 0;
    end if;
    /* Once for a finishing, though the handler records twice in it. */
    if exists (select 1 from slack_out where object_id = p_object and kind = 'finished' and created_at = now()) then
      return 0;
    end if;
    k := 'finished';
  elsif p_action = 'task.comment' then
    select id into c from comment
    where object_id = p_object and project_id = p_project and author_id = p_actor
      and created_at = now() and deleted_at is null
    order by id desc limit 1;
    if c is null then
      return 0;
    end if;
    k := 'commented';
  elsif p_action = 'post.create' then
    if not exists (select 1 from post where id = p_object and project_id = p_project
                   and published_at is not null and deleted_at is null) then
      return 0;
    end if;
    k := 'announced';
  else
    return 0;
  end if;

  insert into slack_out (id, workspace_id, project_id, link_id, kind, object_id, comment_id, list_name, actor_id)
  select gen_random_uuid(), current_workspace(), p_project, l, k, p_object, c, ln, p_actor from unnest(links) l;
  get diagnostics n = row_count;
  return n;
end $$;

/* 164's, with which product the channel is in and, for Discord, the way in. */
drop function slack_out_claim(int);
create function slack_out_claim(p_n int) returns table (
  id uuid, tries int, token_enc text, connection_id uuid, link_id uuid, channel_id text,
  kind text, actor_name text, project_key text, project_slug text, workspace_slug text,
  number int, title text, list_name text, list_icon text, said text, gone boolean,
  service text, webhook_enc text
)
language sql volatile security definer set search_path = public, pg_temp as $$
  with heads as (
    /* The first waiting message of each channel — in order in a channel,
       nothing overtakes what came before it. */
    select o.id, o.workspace_id, o.created_at
    from slack_out o
    join slack_link sl on sl.id = o.link_id and sl.deleted_at is null and sl.stopped_at is null
    left join slack_connection sc on sc.id = sl.connection_id and sc.workspace_id = sl.workspace_id
      and sc.deleted_at is null and sc.broken_at is null
    where o.done_at is null and o.next_at <= now()
      and (sl.service = 'discord' or sc.id is not null)
      and (o.claimed_at is null or o.claimed_at < now() - interval '5 minutes')
      and not exists (
        select 1 from slack_out b
        where b.link_id = o.link_id and b.done_at is null and b.created_at < o.created_at)
  ), picked as (
    /* The longest waiting first, and five a workspace a pass: one company
       with many busy channels does not hold everybody else's back. */
    select id from (
      select id, created_at, row_number() over (partition by workspace_id order by created_at) as nth
      from heads
    ) h
    where nth <= 5
    order by created_at
    limit p_n
  ), claimed as (
    update slack_out o set claimed_at = now(), tries = o.tries + 1
    from picked where o.id = picked.id
      /* Asked again once the row is ours: a second pass at the same moment
         finds it claimed and leaves it. */
      and (o.claimed_at is null or o.claimed_at < now() - interval '5 minutes')
    returning o.*
  )
  select o.id, o.tries, sc.token_enc, sc.id, sl.id, sl.channel_id,
         o.kind, a.name, p.key, p.slug::text, w.slug::text,
         coalesce(t.number, po.number),
         coalesce(t.title, po.title),
         o.list_name, tl.icon,
         left(case o.kind
           when 'commented' then words_of(cm.body)
           when 'announced' then words_of(po.body)
           else null end, 2000),
         (case when o.kind = 'announced' then po.id is null else t.id is null end)
           or (o.kind = 'commented' and cm.id is null)
           or p.deleted_at is not null,
         sl.service, sl.webhook_enc
  from claimed o
  join slack_link sl on sl.id = o.link_id
  left join slack_connection sc on sc.id = sl.connection_id and sc.workspace_id = sl.workspace_id
  join project p on p.id = o.project_id
  join workspace w on w.id = o.workspace_id
  join actor a on a.id = o.actor_id
  /* In the project it was queued for: a task moved to another since would
     be linked under the wrong project's address. */
  left join task t on o.kind <> 'announced' and t.id = o.object_id and t.project_id = o.project_id and t.deleted_at is null
  left join task_list tl on tl.id = t.list_id
  left join post po on o.kind = 'announced' and po.id = o.object_id and po.project_id = o.project_id and po.deleted_at is null
  left join comment cm on cm.id = o.comment_id and cm.deleted_at is null
$$;
revoke execute on function slack_out_claim(int) from public, tracker_app;
grant execute on function slack_out_claim(int) to tracker_worker;

/* 536's, with a project's Discord channel set and stopped among the lines. */
create or replace function audit_page(p_kinds text[], p_who uuid, p_at timestamptz, p_id uuid, p_limit int)
returns table (
  id uuid, kind text, at timestamptz, ip text, user_agent text, meta jsonb, origin text,
  actor_id uuid, actor_name text, subject_id uuid, subject_name text,
  project_id uuid, project_name text
)
language sql stable security definer set search_path = public, pg_temp as $$
  with here as (
    select current_workspace() as ws where role_in(current_workspace()) = 'owner'
  ),
  lines as (
    (select s.id, s.kind, s.at, s.ip, s.user_agent, s.meta, null::text as origin, s.actor_id,
            null::uuid as project_id
     from security_event s, here
     where s.workspace_id = here.ws
       and (p_kinds is null or s.kind = any(p_kinds))
       and (p_who is null or s.actor_id = p_who
            or s.meta->>'actor_id' = p_who::text or s.meta->>'to' = p_who::text)
       and (p_at is null or s.at <= p_at)
       and (p_at is null or (s.at, s.id) < (p_at, p_id))
     order by s.at desc, s.id desc
     limit p_limit)
    union all
    (select a.id, a.action, a.at, null, null, a.meta, a.origin::text, a.actor_id, a.project_id
     from activity_event a, here
     where a.workspace_id = here.ws
       and a.action in (
         'people.remove', 'people.leave', 'people.rights',
         'project.member.add', 'project.member.remove', 'project.member.rights', 'project.leave',
         'workspace.settings',
         'project.delete', 'project.restore',
         'project.public.on', 'project.public.off', 'project.public.password',
         'slack.connect', 'slack.disconnect', 'project.discord', 'project.discord.stop', 'github.install', 'github.remove',
         'agent.connect', 'agent.disconnect', 'webhook.create', 'webhook.remove',
         'webhook.update', 'agent.reach', 'agent.git_without_asking',
         'agents.hold', 'agents.release',
         'import.start', 'import.stop', 'import.end'
       )
       and (p_kinds is null or a.action = any(p_kinds))
       and (p_who is null or a.actor_id = p_who or a.meta->>'actor_id' = p_who::text)
       and (p_at is null or a.at <= p_at)
       and (p_at is null or (a.at, a.id) < (p_at, p_id))
     order by a.at desc, a.id desc
     limit p_limit)
  )
  select l.id, l.kind, l.at, l.ip, l.user_agent, l.meta, l.origin,
         l.actor_id, who.name,
         them.id, them.name,
         l.project_id, pr.name
  from (select * from lines order by at desc, id desc limit p_limit) l
  left join actor who on who.id = l.actor_id
  left join actor them on them.id = case
      when coalesce(l.meta->>'actor_id', l.meta->>'to') ~ '^[0-9a-f-]{36}$'
      then coalesce(l.meta->>'actor_id', l.meta->>'to')::uuid end
  left join project pr on pr.id = l.project_id
  order by l.at desc, l.id desc
$$;
revoke all on function audit_page(text[], uuid, timestamptz, uuid, int) from public;
grant execute on function audit_page(text[], uuid, timestamptz, uuid, int) to tracker_app;

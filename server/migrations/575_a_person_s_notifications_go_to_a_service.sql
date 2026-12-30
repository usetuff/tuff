/*
 * A person's own notifications, sent to an ntfy topic or a Discord channel
 * as well as to their devices.
 *
 * One row a service, a person and a workspace, as a device's row is. The
 * address is the secret: whoever knows a topic's name reads it, and whoever
 * has a webhook's address writes in its channel. It is sealed, and like an
 * access token beside it no application role may select it; the row's
 * person gets it back only through `notify_service_sealed`, for a test they
 * pressed, and the worker only through its claim. A row that has stopped
 * keeps neither.
 *
 * What is sent is decided where a push is decided and nowhere else: the
 * worker's pass over `notification` (`due_notes`), which owes a note to
 * each service of its person in the transaction that marks it done
 * (`notify_service_owe`). A second loop takes what is owed, one note a
 * service at a time, and asks again before each try that the person is
 * still here and has not read it. `notify_service_out` holds a note's id
 * and never its words, so what is said is worked out, and what its person
 * may still read is asked, at the moment it goes.
 *
 * `due_notes` is `due_notifications` with these rows asked about too. The
 * old one is left as it is, for a worker of the last build still running
 * while this one deploys.
 *
 * It ends with its person, by triggers rather than by a line in each of the
 * functions that put somebody out: leaving or being removed deletes the row;
 * every session ended at once — signing out of every other device
 * (`calendar_links_after`), an account taken back (`sessions_after`), a
 * password reset by letter (its `security_event`) — stops it, address and
 * all, and the row stays to say so in Settings.
 *
 * Rows: none changed. Two new tables, eleven functions, three triggers
 * and one more word in `notify_reason`, which rewrites nothing.
 *
 * Locks, each held until this commits: SHARE ROW EXCLUSIVE on `workspace`
 * and `actor`, which `notify_service` refers to, and on `membership`,
 * `app_user` and `security_event`, which get a trigger. Reading goes on;
 * writing to those five waits, and this gives up rather than queue behind
 * a long transaction for more than three seconds.
 */

set local lock_timeout = '3s';

/* One was set: told to its person, as a calendar link made is (495). */
alter type notify_reason add value if not exists 'notify_service_on';

create table notify_service (
  id           uuid primary key,
  workspace_id uuid not null references workspace(id),
  actor_id     uuid not null references actor(id),
  /* One more service is one more word here and one more adapter in `notifyServices.ts`. */
  service      text not null check (service in ('ntfy', 'discord')),
  address_enc  text,
  token_enc    text,
  /* What Settings calls it: a topic's server, a webhook's own name. Never the address. */
  label        text not null check (length(label) <= 260),
  with_token   boolean not null default false,
  /* Nothing written before this moment is ever sent. */
  created_at   timestamptz not null default now(),
  last_sent_at timestamptz,
  /* Since when something has been wrong, and what, as Settings says it; both go with the next that gets through. */
  failed_at    timestamptz,
  error        text check (length(error) <= 80),
  /* Since when nobody has answered there. Only this is counted towards stopping. */
  down_since   timestamptz,
  tries        int not null default 0,
  /* How many times running it was asked to wait: each wait is longer, and none counts towards stopping. */
  waits        int not null default 0,
  next_at      timestamptz not null default now(),
  claimed_at   timestamptz,
  stopped_at   timestamptz,
  stopped      text check (length(stopped) <= 80),
  /* A new address is a new row, so what was owed to the old one is not sent to it. */
  unique (workspace_id, actor_id, service),
  constraint notify_service_stopped_keeps_nothing check (
    case when stopped_at is null then address_enc is not null
         else address_enc is null and token_enc is null and stopped is not null end)
);
comment on column notify_service.address_enc is
  'Sealed, and granted to no application role: the address is the secret.';
create index notify_service_by_actor on notify_service (actor_id);

create table notify_service_out (
  service_id uuid not null references notify_service(id) on delete cascade,
  /* A `notification`'s id, with no reference: a note cleared away meanwhile is nothing to say. */
  note_id    uuid not null,
  /* Quiet hours let it through as it was owed, and it has not failed since:
     nothing else goes inside them. */
  through    boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (service_id, note_id)
);
create index notify_service_out_by_age on notify_service_out (created_at);

alter table notify_service enable row level security;
alter table notify_service_out enable row level security;
/* Yours, in the workspace you are in, and nobody else's, the owner's included. */
create policy ns_own on notify_service for select
  using (actor_id = current_actor() and is_member(workspace_id));
create policy ns_off on notify_service for delete
  using (actor_id = current_actor() and is_member(workspace_id));
grant select (id, workspace_id, actor_id, service, label, with_token, created_at, last_sent_at,
              failed_at, error, stopped_at, stopped) on notify_service to tracker_app;
grant delete on notify_service to tracker_app;

/*
 * Whether what is set for somebody may still be sent: a person of this
 * workspace, in it since before it was set, not put out nor signed out
 * everywhere since, and signed in somewhere — a device hears the account
 * only while it is signed in, and so does this (`push_device_live`).
 */
create function notify_service_live(p_actor uuid, p_workspace uuid, p_set timestamptz) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
      select 1 from app_user u
      join membership m on m.actor_id = u.actor_id and m.workspace_id = p_workspace
        and m.deleted_at is null and m.joined_at is not null and m.joined_at <= p_set
      join workspace w on w.id = m.workspace_id and w.deleted_at is null
      where u.actor_id = p_actor
        and (u.sessions_after is null or p_set > u.sessions_after)
        and (u.calendar_links_after is null or p_set > u.calendar_links_after))
    and not exists (select 1 from agent g where g.actor_id = p_actor)
    and exists (
      select 1 from refresh_session s
      where s.actor_id = p_actor and s.ended_at is null and s.expires_at > now()
        and (s.revoked_at is null or s.revoked_at > now() - interval '1 minute'))
$$;
revoke all on function notify_service_live(uuid, uuid, timestamptz) from public;

/*
 * The caller's own, set or replaced: the person and the workspace are the
 * session's and never arguments. The session is held until this commits,
 * so a sign-out of every other device is waited for or waits for this
 * (`calendar_feed_make`, 495).
 */
create function notify_service_set(p_service text, p_address text, p_token text, p_label text, p_session uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_me uuid := current_actor();
  v_ws uuid := current_workspace();
begin
  if v_me is null or v_ws is null or not is_member(v_ws) then
    raise exception 'notify_service_set: not in this workspace' using errcode = '42501';
  end if;
  if exists (select 1 from agent g where g.actor_id = v_me) then
    raise exception 'notify_service_set: an agent has no notifications to send' using errcode = '42501';
  end if;
  perform 1 from refresh_session s
  where s.id = p_session and s.actor_id = v_me and s.ended_at is null
  for share;
  if not found then
    raise exception 'notify_service_set: the session has ended' using errcode = '28000';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('notify_service:' || v_ws || v_me || p_service, 0));
  delete from notify_service where workspace_id = v_ws and actor_id = v_me and service = p_service;
  insert into notify_service (id, workspace_id, actor_id, service, address_enc, token_enc, label, with_token)
  values (gen_random_uuid(), v_ws, v_me, p_service, p_address, p_token, p_label, p_token is not null);
end $$;
revoke all on function notify_service_set(text, text, text, text, uuid) from public;
grant execute on function notify_service_set(text, text, text, text, uuid) to tracker_app;

/* The caller's own, still sealed, for a test they pressed. */
create function notify_service_sealed(p_service text) returns table (id uuid, address_enc text, token_enc text)
language sql stable security definer set search_path = public, pg_temp as $$
  select s.id, s.address_enc, s.token_enc from notify_service s
  where s.workspace_id = current_workspace() and s.actor_id = current_actor() and is_member(s.workspace_id)
    and s.service = p_service and s.stopped_at is null
$$;
revoke all on function notify_service_sealed(text) from public;
grant execute on function notify_service_sealed(text) to tracker_app;

/* Stopped, once: the address and whatever waited go now, the reason stays. */
create function notify_service_end(p_id uuid, p_why text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update notify_service
  set stopped_at = now(), stopped = p_why, address_enc = null, token_enc = null, claimed_at = null
  where id = p_id and stopped_at is null;
  delete from notify_service_out where service_id = p_id;
end $$;
revoke all on function notify_service_end(uuid, text) from public;

/*
 * Asked to wait, by a 429: this one service and nobody else's, or one person
 * asking too often would stop everybody. As long as it said, and from the
 * second time running no less than a service that does not answer waits.
 * The caller has the row.
 */
create function notify_service_wait(p_id uuid, p_wait interval) returns void
language sql security definer set search_path = public, pg_temp as $$
  update notify_service
  set claimed_at = null, down_since = null, tries = 0, waits = waits + 1,
      failed_at = coalesce(failed_at, now()), error = 'rate_limited',
      next_at = greatest(next_at, now() + greatest(p_wait,
        case when waits = 0 then p_wait else least(10, power(2, least(waits - 1, 4))) * interval '1 minute' end))
  where id = p_id and stopped_at is null
$$;
revoke all on function notify_service_wait(uuid, interval) from public;

/* What a test the caller pressed came to: it arrived, its service says it is over for good, or it said to wait. */
create function notify_service_tried(p_id uuid, p_dead text, p_wait interval) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from notify_service s where s.id = p_id and s.actor_id = current_actor()
                   and s.workspace_id = current_workspace()) then
    return;
  end if;
  if p_dead is not null then
    perform notify_service_end(p_id, p_dead);
  elsif p_wait is not null then
    perform notify_service_wait(p_id, p_wait);
  else
    update notify_service
    set last_sent_at = now(), failed_at = null, error = null, down_since = null, tries = 0, waits = 0, next_at = now()
    where id = p_id and stopped_at is null;
  end if;
end $$;
revoke all on function notify_service_tried(uuid, text, interval) from public;
grant execute on function notify_service_tried(uuid, text, interval) to tracker_app;

/* ------------------------------------------------------------ the worker's */

/*
 * The notes whose hour has come and whose person has somewhere to be told:
 * a device, when this server can reach one (`p_devices`), or a service set
 * before the note was written.
 */
create function due_notes(p_limit int, p_devices boolean)
returns table (id uuid, workspace_id uuid, actor_id uuid, reason notify_reason, object_type object_kind, object_id uuid, what text)
language sql stable security definer set search_path = public, pg_temp as $$
  select n.id, n.workspace_id, n.actor_id, n.reason, n.object_type, n.object_id, n.what
  from notification n
  where n.delivered_at is null and n.deleted_at is null
    and (n.read_at is null or n.reason::text = 'signed_in')
    and n.deliver_after <= now()
    and (
      (p_devices and exists (
        select 1 from push_subscription s
        where s.actor_id = n.actor_id and s.workspace_id = n.workspace_id and s.deleted_at is null))
      or (p_devices and exists (select 1 from sign_in_push p where p.note_id = n.id))
      or exists (
        select 1 from notify_service v
        where v.actor_id = n.actor_id and v.workspace_id = n.workspace_id
          and v.stopped_at is null and v.created_at < n.created_at))
  order by n.deliver_after
  limit p_limit
$$;
revoke all on function due_notes(int, boolean) from public;
grant execute on function due_notes(int, boolean) to tracker_worker;

/*
 * A note owed to each service of its person set before it was written, and
 * not in the same moment: the note that says one was set goes everywhere
 * but there. Two hundred waiting is where it stops: what cannot be sent is
 * in the bell.
 *
 * Two workers may both have read the note as due. The second waits here for
 * the first, and finds it delivered: by then it may have been sent and its
 * row gone, so the row alone would not say so.
 */
create function notify_service_owe(p_note uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform 1 from notification n where n.id = p_note and n.delivered_at is null for update;
  if not found then
    return;
  end if;
  /* In the order everything here that takes several takes them. */
  perform 1 from notify_service s
  join notification n on n.id = p_note and s.actor_id = n.actor_id and s.workspace_id = n.workspace_id
  order by s.id for key share of s;
  insert into notify_service_out (service_id, note_id, through)
  select s.id, n.id, exists (select 1 from notify_when(array[n.actor_id]) q where q.at > now())
  from notification n
  join notify_service s on s.actor_id = n.actor_id and s.workspace_id = n.workspace_id
  where n.id = p_note and s.stopped_at is null and s.created_at < n.created_at
    and notify_service_live(s.actor_id, s.workspace_id, s.created_at)
    and (select count(*) from notify_service_out o where o.service_id = s.id) < 200
  on conflict do nothing;
end $$;
revoke all on function notify_service_owe(uuid) from public;
grant execute on function notify_service_owe(uuid) to tracker_worker;

/*
 * The oldest note owed to each of `p_n` services, those that have waited
 * longest first, and each held for five minutes by whoever took it. What
 * has been owed for an hour is not news and goes first.
 *
 * Inside its person's quiet hours — by the one rule there is for them,
 * `notify_when` — only a note they let through goes, and only until it has
 * failed: whatever waited into them, or is being tried again, would wake
 * somebody with old news.
 *
 * Whose quiet hours it is, is asked once for everybody owed something and
 * before anything is locked: it reads the list of time zones, which takes
 * as long for one person as for all of them.
 *
 * Taken first and read after, in two statements: what another worker sent
 * between the two is no longer there to be read. Nothing here waits for a
 * lock, so nobody signing out waits for it in a circle.
 */
create function notify_service_claim(p_n int)
returns table (service_id uuid, service text, address_enc text, token_enc text, tries int, live boolean, gone boolean,
               id uuid, workspace_id uuid, actor_id uuid, reason notify_reason, object_type object_kind, object_id uuid, what text)
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_quiet uuid[];
  v_took uuid[];
begin
  delete from notify_service_out o where (o.service_id, o.note_id) in (
    select x.service_id, x.note_id from notify_service_out x
    where x.created_at < now() - interval '1 hour' for update skip locked);
  select coalesce(array_agg(q.actor_id), '{}') into v_quiet
  from notify_when(array(
    select distinct s.actor_id from notify_service s
    where s.id in (select o.service_id from notify_service_out o)
      and s.stopped_at is null and s.next_at <= now()
      and (s.claimed_at is null or s.claimed_at < now() - interval '5 minutes'))) q
  where q.at > now();
  with ready as (
    select s.id from notify_service s
    where s.stopped_at is null and s.next_at <= now()
      and (s.claimed_at is null or s.claimed_at < now() - interval '5 minutes')
      and exists (select 1 from notify_service_out o
                  where o.service_id = s.id and (o.through or s.actor_id <> all (v_quiet)))
    order by s.next_at
    limit p_n
    for update of s skip locked
  ), claimed as (
    update notify_service s set claimed_at = now() from ready where s.id = ready.id returning s.id
  )
  select array_agg(c.id) into v_took from claimed c;
  if v_took is null then
    return;
  end if;
  /* Nothing left to say there: sent by another between the asking and the taking. */
  update notify_service s set claimed_at = null
  where s.id = any(v_took) and not exists (select 1 from notify_service_out o where o.service_id = s.id);
  return query
  select c.id, c.service, c.address_enc, c.token_enc, c.tries,
         notify_service_live(c.actor_id, c.workspace_id, c.created_at),
         n.id is null or n.deleted_at is not null or (n.read_at is not null and n.reason::text <> 'signed_in'),
         o.note_id, c.workspace_id, c.actor_id, n.reason, n.object_type, n.object_id, n.what
  from notify_service c
  cross join lateral (
    select x.note_id from notify_service_out x where x.service_id = c.id
    order by (x.through or c.actor_id <> all (v_quiet)) desc, x.created_at, x.note_id limit 1) o
  left join notification n on n.id = o.note_id
  where c.id = any(v_took);
end $$;
revoke all on function notify_service_claim(int) from public;
grant execute on function notify_service_claim(int) to tracker_worker;

/*
 * What came of one:
 *
 * - `sent`: it arrived, and whatever was wrong before is over;
 * - `dropped`: nothing to say any more, and nothing about the service;
 * - `refused`: this note and no other, which would be refused again. Said
 *   in Settings, and somebody answered, so it is no outage;
 * - `hold`: asked to wait that long (`notify_service_wait`), which is an
 *   answer too, and said in Settings;
 * - `later`: did not get there; tried again after `p_wait`. Three days of
 *   that and twenty tries is an address nobody is at, and it stops;
 * - `stopped`: the service says the address is no good.
 *
 * The next note to the same place goes two seconds after one that was
 * answered: a pile that waited is not poured into somebody's channel.
 *
 * The service is locked first and its queue after, as everything that ends
 * one does (`notify_service_end`, a row deleted and what goes with it): the
 * other way round, somebody signing out could be the one refused.
 */
create function notify_service_done(p_service uuid, p_note uuid, p_said text, p_error text, p_wait interval) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_over boolean;
begin
  perform 1 from notify_service where id = p_service for update;
  if p_said in ('sent', 'dropped', 'refused') then
    delete from notify_service_out where service_id = p_service and note_id = p_note;
  end if;
  if p_said = 'sent' then
    update notify_service
    set claimed_at = null, last_sent_at = now(), failed_at = null, error = null, down_since = null, tries = 0, waits = 0,
        next_at = now() + interval '2 seconds'
    where id = p_service and stopped_at is null;
  elsif p_said = 'dropped' then
    update notify_service set claimed_at = null where id = p_service;
  elsif p_said = 'refused' then
    update notify_service
    set claimed_at = null, failed_at = coalesce(failed_at, now()), error = p_error, down_since = null, tries = 0, waits = 0,
        next_at = now() + interval '2 seconds'
    where id = p_service and stopped_at is null;
  elsif p_said = 'hold' then
    perform notify_service_wait(p_service, p_wait);
  elsif p_said = 'later' then
    update notify_service_out set through = false where service_id = p_service and note_id = p_note;
    update notify_service
    set claimed_at = null, failed_at = coalesce(failed_at, now()), error = p_error,
        down_since = coalesce(down_since, now()), tries = tries + 1, next_at = now() + p_wait
    where id = p_service and stopped_at is null
    returning down_since < now() - interval '3 days' and tries >= 20 into v_over;
    if v_over then
      perform notify_service_end(p_service, 'unreachable');
    end if;
  elsif p_said = 'stopped' then
    perform notify_service_end(p_service, p_error);
  else
    raise exception 'notify_service_done: %', p_said using errcode = '22023';
  end if;
end $$;
revoke all on function notify_service_done(uuid, uuid, text, text, interval) from public;
grant execute on function notify_service_done(uuid, uuid, text, text, interval) to tracker_worker;

/* ------------------------------------------------------- it ends with its person */

create function notify_service_goes_with_membership() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform 1 from notify_service where workspace_id = new.workspace_id and actor_id = new.actor_id order by id for update;
  delete from notify_service where workspace_id = new.workspace_id and actor_id = new.actor_id;
  return new;
end $$;
revoke all on function notify_service_goes_with_membership() from public;
create trigger notify_service_goes_with_membership
  after update of deleted_at on membership
  for each row when (old.deleted_at is null and new.deleted_at is not null)
  execute function notify_service_goes_with_membership();

/* In every workspace: sessions are the account's, and so is ending them all. */
create function notify_service_signed_out() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
begin
  for v_id in select s.id from notify_service s where s.actor_id = new.actor_id and s.stopped_at is null order by s.id loop
    perform notify_service_end(v_id, 'signed_out');
  end loop;
  return new;
end $$;
revoke all on function notify_service_signed_out() from public;
create trigger notify_service_signed_out
  after update of sessions_after, calendar_links_after on app_user
  for each row when (old.sessions_after is distinct from new.sessions_after
                     or old.calendar_links_after is distinct from new.calendar_links_after)
  execute function notify_service_signed_out();
/* A reset by letter writes this line and ends every session (`auth_set_password`);
   a password changed while signed in writes another and does not come here. */
create trigger notify_service_signed_out
  after insert on security_event
  for each row when (new.kind = 'password_reset')
  execute function notify_service_signed_out();

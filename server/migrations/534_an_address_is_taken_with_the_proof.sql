/*
 * A sign-up takes its workspace's address when the email is confirmed, not
 * when the form is sent.
 *
 * The form answers the same whether an email has an account or not, and
 * what it did gave the answer away: a new email took the address made from
 * the name, a known one took nothing, and whoever chose the name could ask
 * `/api/workspaces/address` which it was.
 *
 * - `register_owner` gives an account asked for and not confirmed a random
 *   address, whatever it was passed, and marks the workspace
 *   `address_waits`.
 * - `app_user_takes_address`: the email confirmed, by whichever road, the
 *   workspace gets the next free address made from its name. One lost to
 *   somebody that instant is tried again, twice as it is and then with a
 *   random ending, as `atFreeAddress` does for the other roads.
 *
 * Rows: none changed; an account waiting now keeps the address it has.
 * Locks: `workspace` and `app_user`, no longer than it takes to add a column
 * with a constant default and a trigger.
 */

set local lock_timeout = '3s';

alter table workspace add column address_waits boolean not null default false;

create or replace function register_owner(
  p_actor_id      uuid,
  p_name          text,
  p_email         citext,
  p_password_hash text,
  p_workspace_id  uuid,
  p_ws_name       text,
  p_ws_slug       citext,
  p_confirmed     boolean default true,
  p_asked         boolean default true
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s instance_setting;
  v_waits boolean := p_asked and not p_confirmed;
  v_hash text := case when p_asked and not p_confirmed then null else p_password_hash end;
begin
  select * into s from instance_setting where id;
  if s.community then
    select * into s from instance_setting where id for update;
    if p_asked and s.claimed_at is not null and not s.sign_up_open then
      raise exception 'sign_up_closed';
    end if;
    if p_asked and p_confirmed and s.claimed_at is null then
      raise exception 'sign_up_closed';
    end if;
    if p_asked and s.claimed_at is null and s.owner_email is not null
       and p_email is distinct from s.owner_email then
      raise exception 'sign_up_closed';
    end if;
    if p_asked and s.claimed_at is null and s.owner_email is null and s.setup_token_hash is not null then
      raise exception 'sign_up_closed';
    end if;
  end if;

  insert into actor (id, name) values (p_actor_id, p_name);
  insert into app_user (actor_id, email, password_hash, email_verified_at)
    values (p_actor_id, p_email, v_hash, case when p_confirmed then now() end);
  /* Asked for and not proved: an address of no meaning, whatever was
     passed — the one its name makes is taken with the proof. */
  insert into workspace (id, name, slug, address_waits)
    values (p_workspace_id, p_ws_name,
            case when v_waits then ('w-' || left(replace(gen_random_uuid()::text, '-', ''), 20))::citext else p_ws_slug end,
            v_waits);
  insert into membership (id, workspace_id, actor_id, role, joined_at)
    values (gen_random_uuid(), p_workspace_id, p_actor_id, 'owner', now());
  insert into security_event (id, workspace_id, actor_id, kind)
    values (gen_random_uuid(), p_workspace_id, p_actor_id, 'register');
  perform starting_labels(p_workspace_id);

  if s.community and p_asked and not p_confirmed then
    insert into instance_applicant (actor_id) values (p_actor_id);
  end if;
end $$;

create function app_user_takes_address() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  w record;
begin
  for w in
    select k.id, k.name from workspace k
    join membership m on m.workspace_id = k.id
    where m.actor_id = new.actor_id and m.role = 'owner' and k.address_waits
  loop
    for i in 1..5 loop
      begin
        update workspace
        set address_waits = false,
            slug = case when i <= 2 then free_workspace_slug(w.name)
                        else (trim(both '-' from left(coalesce(slugify(w.name), 'workspace'), 33))
                              || '-' || left(md5(random()::text), 6))::citext end
        where id = w.id;
        exit;
      exception when unique_violation then
        /* Lost every time: it keeps the random one, and the person gets in. */
        if i = 5 then
          update workspace set address_waits = false where id = w.id;
        end if;
      end;
    end loop;
  end loop;
  return null;
end $$;
revoke all on function app_user_takes_address() from public;

create trigger app_user_takes_address
  after update of email_verified_at on app_user
  for each row when (old.email_verified_at is null and new.email_verified_at is not null)
  execute function app_user_takes_address();

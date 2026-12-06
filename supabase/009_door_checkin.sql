-- Jemput update 9: guests check themselves in at the door
-- Already set up Jemput before this? Paste this file into Supabase → SQL Editor → New query → Run.
-- (A brand-new setup only needs schema.sql, which already includes this.)
-- Safe to run more than once. Run 006 first if you haven't (it adds the check-in column this uses).
--
-- The hosts put up a QR code at the entrance. Guests scan it with their own phone:
--  • a phone that has opened its invitation before is recognised and checked in with one tap;
--  • otherwise the guest types the WhatsApp number the invitation was sent to;
--  • and, if the hosts allow it, people who aren't on the list can sign in with their name.
-- The code only works while the hosts have it switched on, and they can replace it at any time.

-- ─────────────────────────────────────────────────────────────
-- 1. The door code, and walk-in guests
-- ─────────────────────────────────────────────────────────────
alter table public.invitations
  add column if not exists door_token   text unique default replace(gen_random_uuid()::text, '-', ''),
  add column if not exists door_enabled boolean not null default false,
  add column if not exists door_walkins boolean not null default false;
update public.invitations set door_token = replace(gen_random_uuid()::text, '-', '') where door_token is null;

alter table public.guests add column if not exists checked_in_at timestamptz;   -- also in 006
alter table public.guests drop constraint if exists guests_source_check;
alter table public.guests add constraint guests_source_check check (source in ('personal', 'group', 'door'));

-- spam limits for the door: kept a day, never shown to anyone
create table if not exists public.door_log (
  invitation_id uuid not null references public.invitations(id) on delete cascade,
  ip            text not null default '',
  kind          text not null default 'try',   -- try: any visit · miss: a number not on the list · walkin: a walk-in signing in
  at            timestamptz not null default now()
);
alter table public.door_log add column if not exists kind text not null default 'try';
create index if not exists door_log_idx on public.door_log (invitation_id, at);
alter table public.door_log enable row level security;   -- no policies: only the functions below use it

-- ─────────────────────────────────────────────────────────────
-- 2. Shared checks: the code is on, and nobody is hammering it
--  • 400 visits in 10 minutes for the whole door (about one every second and a half)
--  • from one connection: 10 numbers that aren't on the list, and 6 walk-ins, in 10 minutes. Guests at a venue
--    often share one connection (its wifi, or a phone network), so checking in that works is never limited.
-- ─────────────────────────────────────────────────────────────
create or replace function public.door_ip() returns text language sql stable as $$
  select btrim(split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1));
$$;
create or replace function public.door_open(p_door text) returns public.invitations
language plpgsql security definer set search_path = public as $$
declare i public.invitations; v_ip text := public.door_ip();
begin
  select * into i from public.invitations where door_token = p_door and door_enabled;
  if not found then raise exception 'This check-in code is not switched on'; end if;
  delete from public.door_log where at < now() - interval '1 day';
  if (select count(*) from public.door_log where invitation_id = i.id and at > now() - interval '10 minutes') >= 400 then
    raise exception 'Lots of people are checking in right now. Please try again in a minute.';
  end if;
  if v_ip <> '' and (select count(*) from public.door_log where invitation_id = i.id and ip = v_ip and kind = 'miss' and at > now() - interval '10 minutes') >= 10 then
    raise exception 'Too many numbers tried from this connection. Please check in with the hosts at the entrance.';
  end if;
  insert into public.door_log (invitation_id, ip) values (i.id, v_ip);
  return i;
end $$;
revoke all on function public.door_open(text) from public, anon, authenticated;
revoke all on function public.door_ip() from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- 3. What the door page shows: the invitation's look and whether walk-ins can sign in
-- ─────────────────────────────────────────────────────────────
create or replace function public.get_door(p_door text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare i public.invitations;
begin
  select * into i from public.invitations where door_token = p_door and door_enabled;
  if not found then raise exception 'This check-in code is not switched on'; end if;
  return jsonb_build_object('invitation', jsonb_build_object('template', i.template, 'details', i.details, 'style', i.style, 'photo', i.photo),
                            'walkins', i.door_walkins);
end $$;
revoke all on function public.get_door(text) from public;
grant execute on function public.get_door(text) to anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- 4. Checking in: by the invitation links this phone has opened, or by WhatsApp number
-- ─────────────────────────────────────────────────────────────
create or replace function public.door_checkin(p_door text, p_tokens text[], p_phone text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  i public.invitations; g public.guests; v_phone text := public.norm_phone(p_phone); v_by_link boolean := false; v_already boolean;
begin
  i := public.door_open(p_door);
  if coalesce(array_length(p_tokens, 1), 0) > 0 then
    select * into g from public.guests where invitation_id = i.id and token = any (p_tokens[1:20]) order by created_at limit 1;
    v_by_link := found;
  end if;
  if not v_by_link then
    if length(v_phone) < 8 or length(v_phone) > 15 then
      return jsonb_build_object('found', false, 'walkins', i.door_walkins, 'asked', coalesce(btrim(p_phone), '') <> '');
    end if;
    select * into g from public.guests where invitation_id = i.id and phone_norm = v_phone
      order by (status = 'yes') desc, created_at limit 1;
    if not found then
      insert into public.door_log (invitation_id, ip, kind) values (i.id, public.door_ip(), 'miss');
      return jsonb_build_object('found', false, 'walkins', i.door_walkins, 'asked', true);
    end if;
  end if;
  v_already := g.checked_in_at is not null;
  update public.guests set checked_in_at = coalesce(checked_in_at, now()) where id = g.id returning * into g;
  -- the personal link only goes back to a phone that already had it
  return jsonb_build_object('found', true, 'already', v_already, 'name', g.name, 'at', g.checked_in_at, 'status', g.status,
                            'people', case when g.status = 'yes' then g.coming else g.seats end,
                            'token', case when v_by_link then g.token else null end);
end $$;
revoke all on function public.door_checkin(text, text[], text) from public;
grant execute on function public.door_checkin(text, text[], text) to anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- 5. Walk-ins: people not on the list sign in with their name (only when the hosts allow it)
--  • A number that is on the list checks that guest in instead of adding someone new.
--  • A name like one already on the list is flagged for the hosts, like group-link replies.
--  • At most 500 walk-ins per invitation, up to 10 people each.
-- ─────────────────────────────────────────────────────────────
create or replace function public.door_register(p_door text, p_name text, p_phone text, p_people int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  i public.invitations; g public.guests; m public.guests;
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_phone text := public.norm_phone(p_phone);
  v_people int := greatest(1, least(coalesce(p_people, 1), 10));
begin
  i := public.door_open(p_door);
  if not i.door_walkins then raise exception 'Please check in with the hosts at the entrance.'; end if;
  if char_length(v_name) < 1 or char_length(v_name) > 120 then raise exception 'Please enter your name'; end if;
  if v_phone <> '' and (length(v_phone) < 8 or length(v_phone) > 15) then raise exception 'Please check your WhatsApp number'; end if;

  if v_phone <> '' then
    select * into g from public.guests where invitation_id = i.id and phone_norm = v_phone order by (status = 'yes') desc, created_at limit 1;
    if found then
      update public.guests set checked_in_at = coalesce(checked_in_at, now()) where id = g.id returning * into g;
      return jsonb_build_object('found', true, 'already', false, 'name', g.name, 'at', g.checked_in_at, 'status', g.status,
                                'people', case when g.status = 'yes' then g.coming else g.seats end, 'token', null);
    end if;
  end if;

  if (select count(*) from public.guests where invitation_id = i.id and source = 'door') >= 500 then
    raise exception 'Please check in with the hosts at the entrance.';
  end if;
  if public.door_ip() <> '' and (select count(*) from public.door_log where invitation_id = i.id and ip = public.door_ip() and kind = 'walkin' and at > now() - interval '10 minutes') >= 6 then
    raise exception 'Lots of sign-ins from this connection. Please check in with the hosts at the entrance.';
  end if;
  insert into public.door_log (invitation_id, ip, kind) values (i.id, public.door_ip(), 'walkin');
  select * into m from public.guests where invitation_id = i.id
    and lower(regexp_replace(name, '\s+', '', 'g')) = lower(regexp_replace(v_name, '\s+', '', 'g'))
    order by created_at limit 1;

  insert into public.guests (invitation_id, name, phone, seats, side, status, coming, responded_at, checked_in_at, source, dup_of, dup_reason)
  values (i.id, v_name, left(btrim(coalesce(p_phone, '')), 40), v_people, public.default_side(i.details), 'yes', v_people, now(), now(), 'door',
          m.id, case when m.id is not null then 'Same name as ' || m.name else '' end)
  returning * into g;
  return jsonb_build_object('found', true, 'already', false, 'walkin', true, 'name', g.name, 'at', g.checked_in_at,
                            'status', g.status, 'people', g.coming, 'token', g.token);
end $$;
revoke all on function public.door_register(text, text, text, int) from public;
grant execute on function public.door_register(text, text, text, int) to anon, authenticated;

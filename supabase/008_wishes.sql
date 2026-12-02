-- Jemput update 8: the wishes wall (guestbook) for the flip-page invitation
-- Already set up Jemput before this? Paste this file into Supabase → SQL Editor → New query → Run.
-- (A brand-new setup only needs schema.sql, which already includes this.)
-- Safe to run more than once. Run 006 first if you haven't (it adds the spam log this uses).
--
-- Guests leave a short wish that everyone with the link can read. The hosts can hide or delete any of them.
-- Wishes only show when the hosts have switched them on (invitations.details.wishes = "1").

-- ─────────────────────────────────────────────────────────────
-- 1. The wishes
-- ─────────────────────────────────────────────────────────────
create table if not exists public.wishes (
  id            uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references public.invitations(id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 60),
  message       text not null check (char_length(message) between 1 and 300),
  hidden        boolean not null default false,       -- hidden by the hosts
  ip            text not null default '',             -- for the spam limits only: never shown, cleared after a day
  created_at    timestamptz not null default now()
);
create index if not exists wishes_invitation_idx on public.wishes (invitation_id, created_at desc);

alter table public.wishes enable row level security;
-- guests never touch the table directly; hosts can only read, hide and delete (the policies below say which rows)
revoke all on public.wishes from anon;
grant select, update, delete on public.wishes to authenticated;

-- Hosts see, hide and delete the wishes on their own invitations. Guests only go through the functions below.
drop policy if exists "wishes: hosts read" on public.wishes;
create policy "wishes: hosts read" on public.wishes for select to authenticated
  using (exists (select 1 from public.invitations i where i.id = invitation_id and i.owner = (select auth.uid())));
drop policy if exists "wishes: hosts hide" on public.wishes;
create policy "wishes: hosts hide" on public.wishes for update to authenticated
  using (exists (select 1 from public.invitations i where i.id = invitation_id and i.owner = (select auth.uid())))
  with check (exists (select 1 from public.invitations i where i.id = invitation_id and i.owner = (select auth.uid())));
drop policy if exists "wishes: hosts delete" on public.wishes;
create policy "wishes: hosts delete" on public.wishes for delete to authenticated
  using (exists (select 1 from public.invitations i where i.id = invitation_id and i.owner = (select auth.uid())));

-- ─────────────────────────────────────────────────────────────
-- 2. Which invitation a link opens: a personal link ("guest") or a group link ("group")
-- ─────────────────────────────────────────────────────────────
create or replace function public.invitation_for_link(p_kind text, p_token text) returns public.invitations
language sql stable security definer set search_path = public as $$
  select i.* from public.invitations i
  where (p_kind = 'guest' and i.id = (select g.invitation_id from public.guests g where g.token = p_token))
     or (p_kind = 'group' and i.group_token = p_token and i.group_enabled)
  limit 1;
$$;
revoke all on function public.invitation_for_link(text, text) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- 3. Reading the wishes (newest first, up to 200)
-- ─────────────────────────────────────────────────────────────
create or replace function public.get_wishes(p_kind text, p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare i public.invitations;
begin
  i := public.invitation_for_link(p_kind, p_token);
  if i.id is null then raise exception 'Invitation not found'; end if;
  if coalesce(i.details->>'wishes', '') <> '1' then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('name', w.name, 'message', w.message, 'at', w.created_at) order by w.created_at desc)
    from (select * from public.wishes where invitation_id = i.id and not hidden order by created_at desc limit 200) w
  ), '[]'::jsonb);
end $$;
revoke all on function public.get_wishes(text, text) from public;
grant execute on function public.get_wishes(text, text) to anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- 4. Leaving a wish
--  • Spam limits: 4 wishes in 10 minutes from one connection, 60 an hour for the whole invitation, 1,000 in all.
-- ─────────────────────────────────────────────────────────────
create or replace function public.submit_wish(p_kind text, p_token text, p_name text, p_message text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  i public.invitations; v public.wishes;
  v_name text := left(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), 60);
  v_msg  text := left(btrim(regexp_replace(coalesce(p_message, ''), '\n{3,}', E'\n\n', 'g')), 300);
  v_ip   text := btrim(split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1));
begin
  i := public.invitation_for_link(p_kind, p_token);
  if i.id is null then raise exception 'Invitation not found'; end if;
  if coalesce(i.details->>'wishes', '') <> '1' then raise exception 'Wishes are switched off for this invitation'; end if;
  -- a personal link already knows who's writing
  if p_kind = 'guest' and v_name = '' then select left(g.name, 60) into v_name from public.guests g where g.token = p_token; end if;
  if char_length(v_name) < 1 then raise exception 'Please enter your name'; end if;
  if char_length(v_msg) < 1 then raise exception 'Please write a wish'; end if;

  -- connection addresses are only kept for a day, for the spam limits
  update public.wishes set ip = '' where ip <> '' and created_at < now() - interval '1 day';
  if v_ip <> '' and (select count(*) from public.wishes where invitation_id = i.id and ip = v_ip and created_at > now() - interval '10 minutes') >= 4 then
    raise exception 'Too many wishes from this connection. Please try again in a few minutes.';
  end if;
  if (select count(*) from public.wishes where invitation_id = i.id and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Lots of wishes are coming in right now. Please try again in a few minutes.';
  end if;
  if (select count(*) from public.wishes where invitation_id = i.id) >= 1000 then
    raise exception 'This guestbook is full.';
  end if;

  insert into public.wishes (invitation_id, name, message, ip) values (i.id, v_name, v_msg, v_ip) returning * into v;
  return jsonb_build_object('name', v.name, 'message', v.message, 'at', v.created_at);
end $$;
revoke all on function public.submit_wish(text, text, text, text) from public;
grant execute on function public.submit_wish(text, text, text, text) to anon, authenticated;

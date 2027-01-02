begin;

create or replace function private.account_terms() returns text language sql immutable set search_path = '' as $$ select '2027-01-04' $$;

-- Browsers that asked for a reminder. The address belongs to the push service of the browser's maker. Only the server whose key the
-- browser subscribed with can read it: reader_hash is the fingerprint of a secret that only that server has.
create table public.push_subscriptions (
  endpoint text primary key check (char_length(endpoint) between 20 and 1000 and endpoint ~ '^https://'),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  reader_hash text not null check (reader_hash ~ '^[0-9a-f]{64}$'),
  timezone text not null,
  created_at timestamptz not null default now(),
  last_sent_on date
);
create index push_subscriptions_owner_idx on public.push_subscriptions (owner_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from public, anon, authenticated, service_role;

create function public.save_push_subscription(p_endpoint text, p_timezone text, p_reader_hash text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid := (select auth.uid());
begin
  if v_owner is null or not (select private.has_active_session()) or not (select private.has_current_terms()) then
    raise exception using errcode = '42501', message = 'Not signed in';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception using errcode = '23514', message = 'Unknown time zone';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('push:' || v_owner::text, 0));
  if (select count(*) from public.push_subscriptions where owner_id = v_owner and endpoint <> p_endpoint) >= 10 then
    raise exception using errcode = '54000', message = 'Too many devices';
  end if;
  -- One browser reminds one account: whoever turned it on last.
  insert into public.push_subscriptions (endpoint, owner_id, reader_hash, timezone) values (p_endpoint, v_owner, p_reader_hash, p_timezone)
    on conflict (endpoint) do update set owner_id = excluded.owner_id, reader_hash = excluded.reader_hash, timezone = excluded.timezone,
      last_sent_on = case when public.push_subscriptions.owner_id = excluded.owner_id then public.push_subscriptions.last_sent_on end;
end;
$$;
-- Also works for an account that is paused or has not read the new text: stopping must always be possible.
create function public.drop_push_subscription(p_endpoint text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not (select private.has_active_session()) then
    raise exception using errcode = '42501', message = 'Not signed in';
  end if;
  delete from public.push_subscriptions where endpoint = p_endpoint and owner_id = (select auth.uid());
end;
$$;

-- Browsers to remind now: between 18:00 and 21:00 where the student is, once a day, and only if an open lesson or an exam is
-- due the day after. It says neither whose browser it is nor what is due.
create function public.take_due_reminders(p_secret text) returns setof text language sql security definer set search_path = '' as $$
  with here as (
    select s.endpoint, s.owner_id, (now() at time zone s.timezone) as local from public.push_subscriptions s
    where s.reader_hash = encode(sha256(convert_to(p_secret, 'UTF8')), 'hex')
  )
  update public.push_subscriptions s set last_sent_on = h.local::date
  from here h
  where s.endpoint = h.endpoint and h.local::time >= '18:00' and h.local::time < '21:00'
    and (s.last_sent_on is null or s.last_sent_on < h.local::date)
    and exists (select 1 from public.account_consents c where c.owner_id = h.owner_id and c.terms_version = private.account_terms())
    and private.guardian_state(h.owner_id) <> 'refused'
    and (exists (select 1 from public.tasks t where t.owner_id = h.owner_id and t.completed_at is null
        and (t.due_at at time zone s.timezone)::date = h.local::date + 1)
      or exists (select 1 from public.exams e where e.owner_id = h.owner_id and e.scheduled_on = h.local::date + 1))
  returning s.endpoint;
$$;
-- The push service says that the browser is gone.
create function public.forget_push_subscription(p_secret text, p_endpoint text) returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and reader_hash = encode(sha256(convert_to(p_secret, 'UTF8')), 'hex');
$$;
revoke all on function public.save_push_subscription(text, text, text), public.drop_push_subscription(text),
  public.take_due_reminders(text), public.forget_push_subscription(text, text) from public, anon, authenticated, service_role;
grant execute on function public.save_push_subscription(text, text, text), public.drop_push_subscription(text) to authenticated;
grant execute on function public.take_due_reminders(text), public.forget_push_subscription(text, text) to anon;

-- The new table belongs to the data a student can take away.
do $$
declare v_old text := pg_get_functiondef('public.export_own_data()'::regprocedure);
        v_new text := replace(v_old, '''guardian_answers''] loop', '''guardian_answers'', ''push_subscriptions''] loop');
begin
  if v_new = v_old then raise exception 'export_own_data() has changed: add push_subscriptions by hand'; end if;
  execute v_new;
end;
$$;

commit;

begin;

-- A guardian answers through a link, without an account of their own. The link is stored as a fingerprint only, so
-- nobody who reads the database or a backup can use it. What a guardian is called or how to reach them is not stored.
create table public.guardian_links (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null default now() + interval '7 days'
);
-- Every answer stays on record with its time and the version of the text; the latest one counts.
-- The link that gave an answer keeps working, so that the guardian can take the permission back at any time.
create table public.guardian_answers (
  id bigint generated always as identity primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  token_hash text not null,
  terms_version text not null,
  allowed boolean not null,
  answered_at timestamptz not null default clock_timestamp()
);
create index guardian_answers_owner on public.guardian_answers (owner_id, id desc);
create index guardian_answers_token on public.guardian_answers (token_hash);
alter table public.guardian_links enable row level security;
alter table public.guardian_answers enable row level security;
revoke all on public.guardian_links, public.guardian_answers from public, anon, authenticated, service_role;
grant select (id, owner_id, terms_version, allowed, answered_at) on public.guardian_answers to authenticated;
create policy guardian_answers_own on public.guardian_answers for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.has_active_session()));

-- none: nobody answered. outdated: allowed under an older text.
create function private.guardian_state(p_owner uuid) returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select case when not allowed then 'refused' when terms_version = private.account_terms() then 'allowed' else 'outdated' end
    from public.guardian_answers where owner_id = p_owner order by id desc limit 1), 'none');
$$;
-- Real data comes only from the portal. A student under 18 needs the answer of the guardian for it, not only their own word.
create function private.real_data_allowed(p_owner uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.account_consents where owner_id = p_owner and terms_version = private.account_terms()
    and (private.guardian_state(p_owner) = 'allowed' or (allowed_by = 'adult' and private.guardian_state(p_owner) <> 'refused')));
$$;
-- Every table with school data asks this. A guardian who refuses closes them at once, also under a newer text.
create or replace function private.has_current_terms() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.account_consents where owner_id = (select auth.uid()) and terms_version = private.account_terms())
    and private.guardian_state((select auth.uid())) <> 'refused';
$$;

-- The student makes the link. A new one replaces one that was not used; links that gave an answer stay.
create function public.create_guardian_link(p_token_hash text) returns timestamptz language plpgsql security definer set search_path = '' as $$
declare v_owner uuid := (select auth.uid()); v_until timestamptz;
begin
  if v_owner is null or not (select private.has_active_session()) then
    raise exception using errcode = '42501', message = 'Not signed in';
  end if;
  insert into public.guardian_links as l (owner_id, token_hash) values (v_owner, p_token_hash)
    on conflict (owner_id) do update set token_hash = excluded.token_hash, expires_at = excluded.expires_at
    returning l.expires_at into v_until;
  return v_until;
end;
$$;
create function public.own_guardian() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_owner uuid := (select auth.uid());
begin
  if v_owner is null or not (select private.has_active_session()) then
    raise exception using errcode = '42501', message = 'Not signed in';
  end if;
  return jsonb_build_object('state', private.guardian_state(v_owner),
    'needed', coalesce((select allowed_by = 'guardian' from public.account_consents where owner_id = v_owner order by allowed_at desc limit 1), true),
    'answeredAt', (select answered_at from public.guardian_answers where owner_id = v_owner order by id desc limit 1),
    'linkUntil', (select expires_at from public.guardian_links where owner_id = v_owner and expires_at > now()));
end;
$$;

-- Whose link it is, or nothing.
create function private.guardian_link_owner(p_token text) returns uuid language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select owner_id from public.guardian_links where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') and expires_at > now()),
    (select owner_id from public.guardian_answers where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') limit 1));
$$;
-- Shows which account it is about, without the whole address and without any school data.
create function public.view_guardian_link(p_token text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_owner uuid := private.guardian_link_owner(p_token); v_email text;
begin
  if v_owner is null then raise exception using errcode = 'LPG02', message = 'No such link'; end if;
  select email into v_email from auth.users where id = v_owner;
  return jsonb_build_object('account', left(v_email, 1) || '•••@' || split_part(v_email, '@', 2), 'state', private.guardian_state(v_owner),
    'answeredAt', (select answered_at from public.guardian_answers where owner_id = v_owner order by id desc limit 1));
end;
$$;
create function public.answer_guardian_link(p_token text, p_allowed boolean, p_terms_version text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid := private.guardian_link_owner(p_token); v_hash text := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
begin
  if v_owner is null then raise exception using errcode = 'LPG02', message = 'No such link'; end if;
  perform private.lock_portal(v_owner);
  -- Another request may have replaced the link while this one waited.
  if private.guardian_link_owner(p_token) is distinct from v_owner then raise exception using errcode = 'LPG02', message = 'No such link'; end if;
  if p_allowed and p_terms_version is distinct from private.account_terms() then
    raise exception using errcode = '23514', message = 'Not the current terms';
  end if;
  -- The same answer twice is one answer. A refusal is always possible; only permissions are counted.
  if private.guardian_state(v_owner) <> (case when p_allowed then 'allowed' else 'refused' end)
    or not exists (select 1 from public.guardian_answers where owner_id = v_owner and token_hash = v_hash) then
    if p_allowed and (select count(*) from public.guardian_answers where owner_id = v_owner) >= 100 then
      raise exception using errcode = '54000', message = 'Row limit reached';
    end if;
    insert into public.guardian_answers (owner_id, token_hash, terms_version, allowed) values (v_owner, v_hash, private.account_terms(), p_allowed);
  end if;
  delete from public.guardian_links where token_hash = v_hash;
  if not p_allowed then
    -- Ends a reading of the portal that is under way and forgets what was not confirmed.
    update public.portal_access set run = null, session_id = null where owner_id = v_owner;
    perform private.empty_reading(v_owner);
    update public.portal_consents set ended_at = now() where owner_id = v_owner and ended_at is null;
  end if;
  return public.view_guardian_link(p_token);
end;
$$;
revoke all on function private.guardian_state(uuid), private.real_data_allowed(uuid), private.guardian_link_owner(text), public.create_guardian_link(text),
  public.own_guardian(), public.view_guardian_link(text), public.answer_guardian_link(text, boolean, text) from public, anon, authenticated, service_role;
grant execute on function public.create_guardian_link(text), public.own_guardian() to authenticated;
-- The link itself is the permission: 256 random bits.
grant execute on function public.view_guardian_link(text), public.answer_guardian_link(text, boolean, text) to anon, authenticated;

-- As before, but real data also needs the guardian. Invented readings of the local tests do not.
create or replace function public.begin_portal_reading(p_allowed_by text, p_terms_version text, p_school boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid := (select auth.uid()); v_run uuid := gen_random_uuid(); v_by text; v_terms text;
begin
  if v_owner is null or not (select private.has_active_session()) then
    raise exception using errcode = '42501', message = 'Not signed in';
  end if;
  if not (select private.has_current_terms()) then raise exception using errcode = '42501', message = 'Terms not accepted'; end if;
  if not (select private.real_data_allowed(v_owner)) then raise exception using errcode = 'LPG01', message = 'No guardian confirmed this account'; end if;
  if p_terms_version is distinct from private.portal_terms() then raise exception using errcode = '23514', message = 'Not the current terms'; end if;
  -- Checked here because the same answer as last time is not written again.
  if p_school is not true then raise exception using errcode = '23514', message = 'The school has not allowed this'; end if;
  perform private.lock_portal(v_owner);
  insert into public.portal_access as a (owner_id, run, session_id)
  values (v_owner, v_run, ((select auth.jwt()) ->> 'session_id')::uuid)
  on conflict (owner_id) do update set run = excluded.run, session_id = excluded.session_id;
  -- The same answer as last time is not written again.
  select c.allowed_by, c.terms_version into v_by, v_terms from public.portal_consents c
    where c.owner_id = v_owner and c.ended_at is null order by c.allowed_at desc limit 1;
  if not found or (v_by, v_terms) is distinct from (p_allowed_by, p_terms_version) then
    insert into public.portal_consents (owner_id, allowed_by, terms_version, school_allowed) values (v_owner, p_allowed_by, p_terms_version, p_school);
  end if;
  perform private.forget_old_readings();
  return v_run;
end;
$$;

create or replace function public.confirm_portal_import(p_revision integer, p_subjects jsonb, p_periods jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not (select private.has_active_session()) then
    raise exception using errcode = '42501', message = 'Not signed in';
  end if;
  if not (select private.has_current_terms()) then raise exception using errcode = '42501', message = 'Terms not accepted'; end if;
  if not (select private.real_data_allowed((select auth.uid()))) and exists (select 1 from public.portal_deliveries
    where owner_id = (select auth.uid()) and connection not like 'fixture-%') then
    raise exception using errcode = 'LPG01', message = 'No guardian confirmed this account';
  end if;
  -- Locks this student's reading first; one older than seven days can no longer be saved.
  perform private.forget_old_readings();
  return private.confirm_stored_import(p_revision, p_subjects, p_periods);
end;
$$;

create or replace function public.deliver_portal_batch(p_owner uuid, p_batch jsonb, p_notices jsonb default '[]'::jsonb, p_run uuid default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_stored boolean;
begin
  if p_batch->>'schemaVersion' is distinct from '1'
    or jsonb_typeof(p_batch->'subjects') is distinct from 'array'
    or jsonb_typeof(p_batch->'periods') is distinct from 'array'
    or jsonb_typeof(p_batch->'grades') is distinct from 'array'
    -- Portal rules and categories are not imported yet; refuse them instead of dropping them.
    or p_batch->'profiles' is distinct from '[]'::jsonb
  then raise exception using errcode = '22023', message = 'Unsupported portal batch'; end if;
  if jsonb_array_length(p_batch->'grades') > 1000 or exists (
    select 1 from jsonb_array_elements(p_batch->'grades') g
    where g->'category' is distinct from 'null'::jsonb
      or coalesce(char_length((p_batch->>'connection') || ':' || (g->>'externalId')), 121) > 120
  ) or exists (
    select 1 from jsonb_array_elements(p_batch->'grades') g group by g->>'externalId' having count(*) > 1
  ) then raise exception using errcode = '22023', message = 'Unsupported portal grade'; end if;
  perform private.lock_portal(p_owner);
  if p_batch->>'connection' like 'fixture-%' then
    if not (select private.local_fixtures()) then raise exception using errcode = '42501', message = 'Fixtures are for local tests'; end if;
  else
    -- It also ends with the sign-in that began it: nothing is stored after signing out or changing the password.
    perform 1 from public.portal_access a where a.owner_id = p_owner and a.run = p_run
      and exists (select 1 from auth.sessions s where s.id = a.session_id and s.user_id = p_owner and (s.not_after is null or s.not_after > now()))
      and private.real_data_allowed(p_owner)
      for share of a;
    if not found then raise exception using errcode = '55000', message = 'Portal reading was ended'; end if;
  end if;
  insert into public.portal_deliveries as d (owner_id, connection, revision, batch, notices)
  values (p_owner, p_batch->>'connection', (p_batch->>'revision')::integer, p_batch, p_notices)
  on conflict (owner_id) do update
    set connection = excluded.connection, revision = excluded.revision, batch = excluded.batch,
      notices = excluded.notices, received_at = now()
    where d.revision < excluded.revision and (d.connection = excluded.connection or not d.bound);
  v_stored := found;
  perform private.forget_old_readings();
  if v_stored then return true; end if;
  if exists (select 1 from public.portal_deliveries d where d.owner_id = p_owner and d.bound
    and d.connection <> p_batch->>'connection') then
    raise exception using errcode = '55006', message = 'Portal delivery belongs to another student';
  end if;
  return false;
end;
$$;

-- As before, with the guardian's answers and without the fingerprints of the links.
create or replace function public.export_own_data() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_result jsonb := '{}'::jsonb; v_rows jsonb; v_table text;
begin
  if (select auth.uid()) is null or not (select private.has_active_session()) then
    raise exception using errcode = '42501', message = 'Not signed in';
  end if;
  foreach v_table in array array['subjects', 'school_periods', 'grade_entries', 'grading_profiles', 'grade_targets', 'tasks',
    'exams', 'calendar_events', 'learning_evidence', 'user_settings', 'portal_deliveries', 'portal_links', 'portal_access', 'portal_consents', 'account_consents', 'guardian_answers'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(t) - ''token_hash''), ''[]''::jsonb) from public.%I t where t.owner_id = $1', v_table)
      into v_rows using (select auth.uid());
    v_result := v_result || jsonb_build_object(v_table, v_rows);
  end loop;
  select coalesce(jsonb_agg(to_jsonb(p)), '[]'::jsonb) into v_rows from public.profiles p where p.id = (select auth.uid());
  return v_result || jsonb_build_object('profiles', v_rows);
end;
$$;

commit;

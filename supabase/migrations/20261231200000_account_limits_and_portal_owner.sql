begin;

-- A reading belongs to one student of the portal. The connection carries a slow, salted fingerprint
-- of the student code in the report card's address, never the code itself.
alter table public.portal_deliveries drop constraint portal_deliveries_connection_check;
alter table public.portal_deliveries add constraint portal_deliveries_connection_check
  check (connection ~ '^(fixture-[a-z0-9-]{1,40}|lyceum-local|lyceum-[0-9a-f]{24})$');

-- Set with the first confirmed import and kept, also when its subjects are deleted later.
alter table public.portal_deliveries add column bound boolean not null default false;
update public.portal_deliveries d set bound = true
  where d.connection <> 'lyceum-local' and exists (select 1 from public.portal_links l where l.owner_id = d.owner_id);
create function private.bind_portal_student() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.portal_deliveries set bound = true where owner_id = new.owner_id and not bound;
  return null;
end;
$$;
revoke all on function private.bind_portal_student() from public, anon, authenticated, service_role;
create trigger bind_portal_student after insert on public.portal_links
  for each row execute function private.bind_portal_student();

-- The text shown when an account is created, by its date. The same date as ACCOUNT_TERMS in core.ts:
-- a new text needs a migration with the new date, and every account is asked again.
create function private.account_terms() returns text language sql immutable set search_path = '' as $$ select '2027-01-01' $$;
-- Who allowed the account, once for each text. A new answer never replaces an older one.
create table public.account_consents (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  terms_version text not null,
  allowed_by text not null check (allowed_by in ('guardian', 'adult')),
  -- What the student answered on the screen; no adult confirmed it here.
  consent_source text not null default 'self_reported' check (consent_source = 'self_reported'),
  allowed_at timestamptz not null default clock_timestamp(),
  primary key (owner_id, terms_version)
);
alter table public.account_consents enable row level security;
revoke all on public.account_consents from public, anon, authenticated, service_role;
grant select on public.account_consents to authenticated;
create policy account_consents_own on public.account_consents for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.has_active_session()));
create function private.has_current_terms() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.account_consents where owner_id = (select auth.uid()) and terms_version = private.account_terms());
$$;
-- For accounts older than the question, or than the text.
create function public.accept_account_terms(p_allowed_by text, p_terms_version text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid := (select auth.uid());
begin
  if v_owner is null or not (select private.has_active_session()) then
    raise exception using errcode = '42501', message = 'Not signed in';
  end if;
  if p_terms_version is distinct from private.account_terms() then
    raise exception using errcode = '23514', message = 'Not the current terms';
  end if;
  insert into public.account_consents (owner_id, terms_version, allowed_by) values (v_owner, p_terms_version, p_allowed_by)
    on conflict do nothing;
end;
$$;
revoke all on function private.account_terms(), private.has_current_terms(), public.accept_account_terms(text, text)
  from public, anon, authenticated, service_role;
grant execute on function private.has_current_terms(), public.accept_account_terms(text, text) to authenticated;
create or replace function private.create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_by text := new.raw_user_meta_data ->> 'allowed_by'; v_terms text := new.raw_user_meta_data ->> 'terms_version';
begin
  -- Also for a sign-up that goes straight to the login service.
  if v_by is null or v_terms is distinct from private.account_terms() then
    raise exception using errcode = '23514', message = 'Nobody allowed this account';
  end if;
  insert into public.profiles (id) values (new.id);
  insert into public.account_consents (owner_id, terms_version, allowed_by) values (new.id, v_terms, v_by);
  return new;
end;
$$;

-- Who allowed the reading. A new answer never replaces an older one: a guardian's permission stays on record.
create table public.portal_consents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  allowed_by text not null check (allowed_by in ('guardian', 'adult')),
  -- What the student answered on the screen; no adult confirmed it here.
  consent_source text not null default 'self_reported' check (consent_source = 'self_reported'),
  terms_version text not null check (terms_version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  school_allowed boolean not null check (school_allowed),
  allowed_at timestamptz not null default clock_timestamp(),
  -- Set when the student deletes the portal data.
  ended_at timestamptz
);
create index portal_consents_owner on public.portal_consents (owner_id, allowed_at desc);

-- The one reading that may still deliver. A new sign-in or "disconnect" changes the number, so a program
-- that is still finishing cannot put back what the student has just thrown away.
create table public.portal_access (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  run uuid,
  session_id uuid
);
alter table public.portal_access enable row level security;
alter table public.portal_consents enable row level security;
revoke all on public.portal_access, public.portal_consents from public, anon, authenticated, service_role;
grant select on public.portal_access, public.portal_consents to authenticated;
create policy portal_access_own on public.portal_access for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.has_active_session()));
create policy portal_consents_own on public.portal_consents for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.has_active_session()));

-- Everything that writes the portal data of one student starts here, so two requests of theirs never cross.
create function private.lock_portal(p_owner uuid) returns void language sql security definer set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('portal:' || p_owner::text, 0));
$$;
-- Empties a stored reading. Once something was confirmed, the row stays without content: it holds whose report card
-- this account takes. The confirmed grades are in the grade table.
create function private.empty_reading(p_owner uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.portal_deliveries where owner_id = p_owner and not bound;
  update public.portal_deliveries set notices = '[]'::jsonb,
    batch = batch || '{"subjects":[],"periods":[],"grades":[]}'::jsonb where owner_id = p_owner;
end;
$$;
-- A reading stays for seven days. The caller's own goes first and for certain; the others are skipped while in use,
-- because two cleanings would block each other.
create function private.forget_old_readings() returns void language plpgsql security definer set search_path = '' as $$
declare v_owner uuid := (select auth.uid());
begin
  if v_owner is not null then
    perform private.lock_portal(v_owner);
    if exists (select 1 from public.portal_deliveries where owner_id = v_owner and received_at < now() - interval '7 days') then
      perform private.empty_reading(v_owner);
    end if;
  end if;
  for v_owner in select d.owner_id from public.portal_deliveries d where d.received_at < now() - interval '7 days'
    and (not d.bound or d.notices <> '[]'::jsonb or d.batch->'grades' <> '[]'::jsonb or d.batch->'subjects' <> '[]'::jsonb
      or d.batch->'periods' <> '[]'::jsonb) for update skip locked loop
    perform private.empty_reading(v_owner);
  end loop;
end;
$$;
revoke all on function private.lock_portal(uuid), private.empty_reading(uuid), private.forget_old_readings() from public, anon, authenticated, service_role;
-- It takes nothing and gives nothing back, and the student's own reading function starts with it.
grant execute on function private.forget_old_readings() to authenticated;
-- Also while nobody uses the import, where the database can run tasks by itself.
do $$
begin
  if current_setting('cron.database_name', true) = current_database()
    and exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('lernpilot-forget-old-readings', '*/15 * * * *', 'select private.forget_old_readings()');
  end if;
end;
$$;

-- The text shown before a Lyceum connection. The same date as PORTAL_TERMS in portal-import.ts; a new text needs a
-- migration with the new date, which also ends the readings that are open (portal_access.run = null).
create function private.portal_terms() returns text language sql immutable set search_path = '' as $$ select '2027-01-01' $$;
revoke all on function private.portal_terms() from public, anon, authenticated, service_role;

create function public.begin_portal_reading(p_allowed_by text, p_terms_version text, p_school boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid := (select auth.uid()); v_run uuid := gen_random_uuid(); v_by text; v_terms text;
begin
  if v_owner is null or not (select private.has_active_session()) then
    raise exception using errcode = '42501', message = 'Not signed in';
  end if;
  if not (select private.has_current_terms()) then raise exception using errcode = '42501', message = 'Terms not accepted'; end if;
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

-- "Disconnect" and "this is not mine": forgets what was never confirmed. Confirmed grades stay.
create function public.discard_portal_import() returns void language plpgsql security definer set search_path = '' as $$
declare v_owner uuid := (select auth.uid());
begin
  if v_owner is null or not (select private.has_active_session()) then
    raise exception using errcode = '42501', message = 'Not signed in';
  end if;
  -- This waits for a delivery under way, and none can follow.
  perform private.lock_portal(v_owner);
  update public.portal_access set run = null, session_id = null where owner_id = v_owner;
  perform private.empty_reading(v_owner);
end;
$$;

-- Takes back everything that came from the portal, without the rest of the account. Subjects and periods stay:
-- they may hold the student's own grades. The permission is marked as ended.
create function public.erase_portal_data() returns void language plpgsql security definer set search_path = '' as $$
declare v_owner uuid := (select auth.uid());
begin
  if v_owner is null or not (select private.has_active_session()) then
    raise exception using errcode = '42501', message = 'Not signed in';
  end if;
  perform private.lock_portal(v_owner);
  update public.portal_access set run = null, session_id = null where owner_id = v_owner;
  delete from public.grade_entries where owner_id = v_owner and fixture_external_id is not null;
  delete from public.portal_links where owner_id = v_owner;
  delete from public.portal_deliveries where owner_id = v_owner;
  update public.portal_consents set ended_at = now() where owner_id = v_owner and ended_at is null;
end;
$$;
revoke all on function public.begin_portal_reading(text, text, boolean), public.discard_portal_import(), public.erase_portal_data() from public, anon, authenticated, service_role;
grant execute on function public.begin_portal_reading(text, text, boolean), public.discard_portal_import(), public.erase_portal_data() to authenticated;

-- As before, after the old readings went. Volatile now, so that it sees what was just removed.
alter function public.read_portal_import() rename to stored_portal_import;
alter function public.stored_portal_import() set schema private;
create function public.read_portal_import() returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
begin
  perform private.forget_old_readings();
  -- An emptied reading is no reading.
  if not exists (select 1 from public.portal_deliveries where owner_id = (select auth.uid()) and batch->'grades' <> '[]'::jsonb) then return null; end if;
  return private.stored_portal_import();
end;
$$;
-- As before, one after the other with everything else of the same student.
alter function public.confirm_portal_import(integer, jsonb, jsonb) rename to confirm_stored_import;
alter function public.confirm_stored_import(integer, jsonb, jsonb) set schema private;
revoke all on function private.confirm_stored_import(integer, jsonb, jsonb) from public, anon, authenticated, service_role;
create function public.confirm_portal_import(p_revision integer, p_subjects jsonb, p_periods jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not (select private.has_active_session()) then
    raise exception using errcode = '42501', message = 'Not signed in';
  end if;
  if not (select private.has_current_terms()) then raise exception using errcode = '42501', message = 'Terms not accepted'; end if;
  -- Locks this student's reading first; one older than seven days can no longer be saved.
  perform private.forget_old_readings();
  return private.confirm_stored_import(p_revision, p_subjects, p_periods);
end;
$$;
revoke all on function public.read_portal_import(), public.confirm_portal_import(integer, jsonb, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.read_portal_import(), public.confirm_portal_import(integer, jsonb, jsonb) to authenticated;

-- Invented readings and results are for the local tests only: tests/database/enable-fixtures.sql opens this door there.
create function private.local_fixtures() returns boolean language sql immutable set search_path = '' as $$ select false $$;
revoke all on function private.local_fixtures() from public, anon, authenticated, service_role;

-- Same as before, except for the start (only the reading that was begun last may deliver) and the end: a reading of another student replaces one that was never
-- confirmed, and is refused with its own code afterwards. The row lock puts it in line with a confirmation.
drop function public.deliver_portal_batch(uuid, jsonb, jsonb);
create function public.deliver_portal_batch(p_owner uuid, p_batch jsonb, p_notices jsonb default '[]'::jsonb, p_run uuid default null)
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
      and exists (select 1 from public.account_consents c where c.owner_id = p_owner and c.terms_version = private.account_terms())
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
revoke all on function public.deliver_portal_batch(uuid, jsonb, jsonb, uuid) from public, anon, authenticated, service_role;
grant execute on function public.deliver_portal_batch(uuid, jsonb, jsonb, uuid) to service_role;

-- The older checks measured the trimmed text only, so spaces could make a name of any size.
-- "not valid": rows saved before keep working, every new or changed one is checked.
alter table public.profiles add constraint profiles_display_name_size check (char_length(display_name) <= 80) not valid;
alter table public.subjects add constraint subjects_name_size check (char_length(name) <= 120) not valid;
alter table public.school_periods add constraint school_periods_name_size check (char_length(name) <= 120) not valid;
alter table public.grade_entries add constraint grade_entries_label_size check (char_length(label) <= 200) not valid;
alter table public.tasks add constraint tasks_title_size check (char_length(title) <= 200) not valid;
alter table public.exams add constraint exams_title_size check (char_length(title) <= 200) not valid;
alter table public.calendar_events add constraint calendar_events_title_size check (char_length(title) <= 200) not valid;

-- A number can also be long: 7.000…0 equals 7 and passed "at most four places". Its written length counts here.
alter table public.grade_targets add constraint grade_targets_target_size check (pg_catalog.scale(target) <= 4) not valid;
alter table public.grade_entries add constraint grade_entries_personal_size
  check (pg_catalog.scale(personal_value) <= 4 and pg_catalog.scale(personal_weight) <= 4) not valid;
alter table public.learning_evidence add constraint learning_evidence_points_size
  check (pg_catalog.scale(earned_points) <= 4 and pg_catalog.scale(max_points) <= 4) not valid;
-- Largest useful rules: 32 categories with names of 120 characters.
alter table public.grading_profiles add constraint grading_profiles_rules_size check (octet_length(rules::text) <= 20000) not valid;

-- The time zone list is read from disk on every use: once per statement, and only for a zone that is new.
drop trigger calendar_timezone on public.calendar_events;
create function private.validate_new_timezones() returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (select timezone from added except select name from pg_catalog.pg_timezone_names) then
    raise exception using errcode = '23514', message = 'Invalid timezone';
  end if;
  return null;
end;
$$;
create function private.validate_changed_timezones() returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (select timezone from added except select timezone from removed)
    and exists (select timezone from added except select name from pg_catalog.pg_timezone_names) then
    raise exception using errcode = '23514', message = 'Invalid timezone';
  end if;
  return null;
end;
$$;
revoke all on function private.validate_new_timezones(), private.validate_changed_timezones() from public, anon, authenticated, service_role;
create trigger calendar_timezone_insert after insert on public.calendar_events referencing new table as added
  for each statement execute function private.validate_new_timezones();
create trigger calendar_timezone_update after update on public.calendar_events referencing old table as removed new table as added
  for each statement execute function private.validate_changed_timezones();

-- How many rows one student may keep. Counted once per statement; the lock makes parallel requests wait in line.
create function private.limit_rows() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_count bigint;
begin
  for v_owner in select distinct owner_id from added loop
    perform pg_advisory_xact_lock(hashtextextended(tg_table_name || ':' || v_owner::text, 0));
    execute format('select count(*) from public.%I where owner_id = $1', tg_table_name) into v_count using v_owner;
    if v_count > tg_argv[0]::bigint then
      raise exception using errcode = '54000', message = 'Row limit reached';
    end if;
  end loop;
  return null;
end;
$$;
revoke all on function private.limit_rows() from public, anon, authenticated, service_role;

do $$
declare v_limit record;
begin
  for v_limit in select * from (values ('subjects', 200), ('school_periods', 100), ('grade_entries', 5000), ('tasks', 2000),
    ('exams', 1000), ('calendar_events', 2000), ('learning_evidence', 10000), ('grading_profiles', 1000), ('grade_targets', 5000), ('portal_consents', 1000)) as t(name, rows) loop
    execute format('create trigger limit_rows after insert on public.%I referencing new table as added
      for each statement execute function private.limit_rows(%L)', v_limit.name, v_limit.rows);
  end loop;
end;
$$;

-- The service key only delivers readings, through its function. Older projects gave it every right on these tables.
revoke all on public.profiles, public.subjects, public.school_periods,
  public.grade_entries, public.tasks, public.exams, public.calendar_events, public.user_settings from service_role;
-- The local tests still add evidence with this key; they cannot read it.
revoke select, insert on public.learning_evidence from service_role;

-- Imported grades are a copy of the portal: students adjust them, they do not remove them one by one.
-- erase_portal_data() removes them together, and deleting the account removes everything.
create policy grade_protect_original_delete on public.grade_entries as restrictive for delete to authenticated
  using (fixture_external_id is null);

-- School data waits until somebody allowed the account under the current text, also for who asks the database directly.
do $$
declare v_table text;
begin
  foreach v_table in array array['subjects', 'school_periods', 'grade_entries', 'grading_profiles', 'grade_targets', 'tasks',
    'exams', 'calendar_events', 'learning_evidence', 'user_settings', 'portal_deliveries', 'portal_links'] loop
    execute format('create policy allowed_account on public.%I as restrictive for all to authenticated
      using ((select private.has_current_terms())) with check ((select private.has_current_terms()))', v_table);
  end loop;
end;
$$;

-- Everything stored about the signed-in student, also before the current terms were accepted: so it does not go
-- through row level security, and every query names the owner.
create function public.export_own_data() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_result jsonb := '{}'::jsonb; v_rows jsonb; v_table text;
begin
  if (select auth.uid()) is null or not (select private.has_active_session()) then
    raise exception using errcode = '42501', message = 'Not signed in';
  end if;
  foreach v_table in array array['subjects', 'school_periods', 'grade_entries', 'grading_profiles', 'grade_targets', 'tasks',
    'exams', 'calendar_events', 'learning_evidence', 'user_settings', 'portal_deliveries', 'portal_links', 'portal_access', 'portal_consents', 'account_consents'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from public.%I t where t.owner_id = $1', v_table)
      into v_rows using (select auth.uid());
    v_result := v_result || jsonb_build_object(v_table, v_rows);
  end loop;
  select coalesce(jsonb_agg(to_jsonb(p)), '[]'::jsonb) into v_rows from public.profiles p where p.id = (select auth.uid());
  return v_result || jsonb_build_object('profiles', v_rows);
end;
$$;
revoke all on function public.export_own_data() from public, anon, authenticated, service_role;
grant execute on function public.export_own_data() to authenticated;

-- Deletes the signed-in student's own account, and every row with it. It takes no name or id: only
-- the caller can be deleted, and only with the password typed in the last five minutes.
create function public.delete_own_account() returns void language plpgsql security definer set search_path = '' as $$
declare v_owner uuid := (select auth.uid());
begin
  if v_owner is null or not (select private.has_active_session()) then
    raise exception using errcode = '42501', message = 'Not signed in';
  end if;
  if not exists (select 1 from auth.sessions s where s.id = ((select auth.jwt())->>'session_id')::uuid
    and s.user_id = v_owner and s.created_at > now() - interval '5 minutes')
    or not exists (select 1 from jsonb_array_elements(coalesce((select auth.jwt())->'amr', '[]'::jsonb)) a
      where a->>'method' = 'password' and (a->>'timestamp')::bigint > extract(epoch from now()) - 300) then
    raise exception using errcode = '42501', message = 'Sign in again first';
  end if;
  perform private.lock_portal(v_owner);
  delete from auth.users where id = v_owner;
  -- The login service's own log names the e-mail and the address. Where it is closed to us the account still goes.
  begin
    delete from auth.audit_log_entries where payload->>'actor_id' = v_owner::text;
  exception when undefined_table or undefined_column or insufficient_privilege then
    raise warning 'Sign-in log not cleaned (%)', sqlstate;
  end;
end;
$$;
revoke all on function public.delete_own_account() from public, anon, authenticated, service_role;
grant execute on function public.delete_own_account() to authenticated;

commit;

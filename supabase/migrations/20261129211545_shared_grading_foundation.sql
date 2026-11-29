begin;

-- Rules and their category IDs are one immutable, bounded revision.
create function private.valid_grading_rules(r jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare c jsonb;
declare percent numeric;
declare ids uuid[] := '{}';
declare category_id uuid;
begin
  if jsonb_typeof(r) is distinct from 'object' or
     not (r ?& array['mode','categories','scale','rounding','allowProvisional','missingWeight']) or
     r - array['mode','categories','scale','rounding','allowProvisional','missingWeight'] <> '{}'::jsonb or
     (r->'mode' <> 'null'::jsonb and r->>'mode' not in ('categories','direct')) or
     jsonb_typeof(r->'categories') is distinct from 'array' or
     jsonb_typeof(r->'allowProvisional') is distinct from 'boolean' or
     jsonb_typeof(r->'missingWeight') is distinct from 'string' or r->>'missingWeight' not in ('equal','unknown')
  then return false; end if;
  if jsonb_array_length(r->'categories') > 32 or
     (r->>'mode' = 'direct' and jsonb_array_length(r->'categories') > 0) then return false; end if;
  if r->'scale' <> 'null'::jsonb then
    if jsonb_typeof(r->'scale') is distinct from 'object' or
       (r->'scale') - array['min','max'] <> '{}'::jsonb or
       jsonb_typeof(r->'scale'->'min') is distinct from 'number' or
       jsonb_typeof(r->'scale'->'max') is distinct from 'number' or
       (r->'scale'->>'min')::numeric < -1000000 or (r->'scale'->>'max')::numeric > 1000000 or
       (r->'scale'->>'min')::numeric >= (r->'scale'->>'max')::numeric or
       trunc((r->'scale'->>'min')::numeric,4) <> (r->'scale'->>'min')::numeric or
       trunc((r->'scale'->>'max')::numeric,4) <> (r->'scale'->>'max')::numeric
    then return false; end if;
  end if;
  if r->'rounding' <> 'null'::jsonb then
    if jsonb_typeof(r->'rounding') is distinct from 'object' or
       (r->'rounding') - array['places','method'] <> '{}'::jsonb or
       r->'rounding'->>'method' is distinct from 'half-away-from-zero' or
       jsonb_typeof(r->'rounding'->'places') is distinct from 'number' or
       r->'rounding'->>'places' not in ('0','1','2','3','4')
    then return false; end if;
  end if;
  for c in select value from jsonb_array_elements(r->'categories') loop
    if jsonb_typeof(c) is distinct from 'object' or not (c ?& array['id','name','percent']) or
       c - array['id','name','percent'] <> '{}'::jsonb or
       jsonb_typeof(c->'name') is distinct from 'string' or char_length(btrim(c->>'name')) not between 1 and 120 or
       jsonb_typeof(c->'id') is distinct from 'string' or
       (c->>'id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then return false; end if;
    category_id := (c->>'id')::uuid;
    if category_id = any(ids) then return false; end if;
    ids := array_append(ids, category_id);
    if c->'percent' <> 'null'::jsonb then
      if jsonb_typeof(c->'percent') is distinct from 'number' then return false; end if;
      percent := (c->>'percent')::numeric;
      if percent < 0 or percent > 100 or trunc(percent, 2) <> percent then return false; end if;
    end if;
  end loop;
  return true;
end;
$$;
revoke all on function private.valid_grading_rules(jsonb) from public, anon;
grant execute on function private.valid_grading_rules(jsonb) to authenticated;

create table public.grading_profiles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid not null,
  period_id uuid not null,
  based_on uuid,
  origin text not null default 'manual' check (origin in ('manual','portal_fixture')),
  external_version integer,
  rules jsonb check (rules is null or private.valid_grading_rules(rules)),
  created_at timestamptz not null default now(),
  check ((origin = 'manual' and external_version is null) or
    (origin = 'portal_fixture' and rules is not null and external_version is not null and external_version >= 1)),
  check (rules is not null or based_on is not null),
  unique (owner_id, subject_id, period_id, id),
  unique (owner_id, subject_id, period_id, origin, id),
  unique nulls not distinct (owner_id, subject_id, period_id, origin, based_on),
  check (based_on is distinct from id),
  foreign key (owner_id, subject_id) references public.subjects(owner_id, id) deferrable initially immediate,
  foreign key (owner_id, period_id) references public.school_periods(owner_id, id) deferrable initially immediate,
  foreign key (owner_id, subject_id, period_id, origin, based_on)
    references public.grading_profiles(owner_id, subject_id, period_id, origin, id) deferrable initially immediate
);
create index on public.grading_profiles (owner_id, period_id);
alter table public.grading_profiles enable row level security;
revoke all on public.grading_profiles from public, anon, authenticated, service_role;
grant select on public.grading_profiles to authenticated;
grant insert (owner_id, subject_id, period_id, based_on, rules) on public.grading_profiles to authenticated;
create policy grading_profiles_read on public.grading_profiles for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.has_active_session()));
create policy grading_profiles_insert on public.grading_profiles for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select private.has_active_session()) and origin = 'manual');

alter table public.grade_entries
  alter column value drop not null,
  add column grading_profile_id uuid,
  add column category_id uuid,
  add column grade_kind text not null default 'assessment' check (grade_kind in ('assessment','official_total')),
  add column fixture_external_id text check (fixture_external_id ~ '^[A-Za-z0-9._:-]{1,120}$'),
  add column fixture_version integer,
  add column personal_value numeric check (personal_value between scale_min and scale_max and trunc(personal_value,4) = personal_value),
  add column personal_weight numeric check (personal_weight > 0 and personal_weight <= 1000000 and trunc(personal_weight,4) = personal_weight),
  add constraint grade_grading_scope foreign key (owner_id, subject_id, period_id, grading_profile_id)
    references public.grading_profiles(owner_id, subject_id, period_id, id) deferrable initially immediate,
  add check (grading_profile_id is null or period_id is not null),
  add check (category_id is null or (grading_profile_id is not null and grade_kind = 'assessment')),
  add check (personal_value is null and personal_weight is null or fixture_external_id is not null),
  add check ((fixture_external_id is null and fixture_version is null and grade_kind = 'assessment')
    or (fixture_external_id is not null and fixture_version is not null and fixture_version >= 1 and source = 'imported'
      and (grade_kind = 'assessment' or value is not null)));
create unique index grade_fixture_identity on public.grade_entries (owner_id, fixture_external_id) where fixture_external_id is not null;
create index grade_profile_reference on public.grade_entries (owner_id, subject_id, period_id, grading_profile_id)
  where grading_profile_id is not null;

-- No ordinary user can declare a portal original. Existing legacy source labels remain compatible.
create policy grade_protect_original_insert on public.grade_entries as restrictive for insert to authenticated
  with check (fixture_external_id is null);
create function private.guard_grading_entry() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and current_user = 'authenticated' then
    if (new.fixture_external_id is not null or old.fixture_external_id is not null) and
       ((to_jsonb(new) - array['personal_value','personal_weight','updated_at'])
        is distinct from (to_jsonb(old) - array['personal_value','personal_weight','updated_at']))
    then raise exception using errcode = '42501', message = 'Portal original is read-only'; end if;
  end if;
  if new.category_id is not null and not exists (
    select 1 from public.grading_profiles p, lateral jsonb_array_elements(p.rules->'categories') c
    where p.owner_id = new.owner_id and p.subject_id = new.subject_id and p.period_id = new.period_id
      and p.id = new.grading_profile_id and p.rules->>'mode' = 'categories' and c->>'id' = new.category_id::text
  ) then raise exception using errcode = '23514', message = 'Category does not belong to the grade profile'; end if;
  return new;
end;
$$;
revoke all on function private.guard_grading_entry() from public, anon, authenticated;
create trigger guard_grading_entry before insert or update on public.grade_entries
  for each row execute function private.guard_grading_entry();

-- One snapshot for both the Grade Center and analytics. Base tables still enforce RLS.
create function public.read_grading_scope(target_subject uuid, target_period uuid, wanted_profile uuid default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'profiles', coalesce((
      select jsonb_agg(to_jsonb(p) - 'owner_id') from public.grading_profiles p
      where p.owner_id = (select auth.uid()) and p.subject_id = target_subject and p.period_id = target_period
        and (p.id = wanted_profile or (wanted_profile is null and not exists (
          select 1 from public.grading_profiles child where child.owner_id = p.owner_id and child.subject_id = p.subject_id
            and child.period_id = p.period_id and child.origin = p.origin and child.based_on = p.id
        )))
    ), '[]'::jsonb),
    'entries', coalesce((
      select jsonb_agg(to_jsonb(g) - 'owner_id' order by g.recorded_on, g.id)
      from (select id, subject_id, period_id, label, value, scale_min, scale_max, weight, recorded_on, source,
                   grading_profile_id, category_id, grade_kind, fixture_external_id, fixture_version, personal_value, personal_weight
            from public.grade_entries
            where owner_id = (select auth.uid()) and subject_id = target_subject and period_id = target_period
            order by recorded_on, id limit 1001) g
    ), '[]'::jsonb)
  )
  where (select private.has_active_session())
    and exists (select 1 from public.subjects where owner_id = (select auth.uid()) and id = target_subject)
    and exists (select 1 from public.school_periods where owner_id = (select auth.uid()) and id = target_period);
$$;
revoke all on function public.read_grading_scope(uuid, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.read_grading_scope(uuid, uuid, uuid) to authenticated;
create index on public.grade_entries (owner_id, subject_id, period_id, recorded_on, id);

-- Pending grades remain valid rows in the Grade Center, but cannot become LA1 evidence.
create or replace function private.is_learning_grade_eligible(grade_owner uuid, grade_entry uuid) returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists (
    select 1 from public.grade_entries g join public.subjects s
      on s.id = g.subject_id and s.owner_id = g.owner_id
    where g.id = grade_entry and g.owner_id = grade_owner and g.value is not null
      and g.source in ('manual', 'imported')
      and lower(btrim(s.name)) in ('mathematics', 'mathematik', 'matemática', 'matematica')
  );
$$;

commit;

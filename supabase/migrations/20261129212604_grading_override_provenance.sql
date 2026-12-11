begin;

alter table public.grade_entries add column personal_basis_version integer
  check (personal_basis_version is null or (fixture_version is not null and personal_basis_version between 1 and fixture_version));
update public.grade_entries set personal_basis_version = fixture_version
  where personal_value is not null or personal_weight is not null;

-- Runs after guard_grading_entry, which prevents user writes to this metadata.
create function private.set_grading_override_basis() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.personal_value is null and new.personal_weight is null then
    new.personal_basis_version := null;
  elsif tg_op = 'INSERT' or
        (new.personal_value, new.personal_weight) is distinct from (old.personal_value, old.personal_weight) then
    new.personal_basis_version := new.fixture_version;
  end if;
  return new;
end;
$$;
revoke all on function private.set_grading_override_basis() from public, anon, authenticated;
create trigger set_grading_override_basis before insert or update on public.grade_entries
  for each row execute function private.set_grading_override_basis();

-- The snapshot remains one statement with caller permissions.
create or replace function public.read_grading_scope(target_subject uuid, target_period uuid, wanted_profile uuid default null)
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
      select jsonb_agg(to_jsonb(g) order by g.recorded_on, g.id)
      from (select id, subject_id, period_id, label, value, scale_min, scale_max, weight, recorded_on, source,
                   grading_profile_id, category_id, grade_kind, fixture_external_id, fixture_version,
                   personal_value, personal_weight, personal_basis_version
            from public.grade_entries
            where owner_id = (select auth.uid()) and subject_id = target_subject and period_id = target_period
            order by recorded_on, id limit 1001) g
    ), '[]'::jsonb)
  )
  where (select private.has_active_session())
    and exists (select 1 from public.subjects where owner_id = (select auth.uid()) and id = target_subject)
    and exists (select 1 from public.school_periods where owner_id = (select auth.uid()) and id = target_period);
$$;

-- Give the previously implicit empty-array cast an explicit type, as flagged by SQL lint.
create or replace function private.valid_grading_rules(r jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare c jsonb;
declare percent numeric;
declare ids uuid[] := array[]::uuid[];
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

commit;

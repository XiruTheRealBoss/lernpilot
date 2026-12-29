begin;

-- The student's own category for an imported grade. Portal originals stay untouched,
-- so the original calculation keeps ignoring it.
alter table public.grade_entries add column personal_category_id uuid,
  add constraint grade_personal_category_scope check (personal_category_id is null or
    (fixture_external_id is not null and grade_kind = 'assessment' and period_id is not null));

create or replace function private.guard_grading_entry() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and current_user = 'authenticated' then
    if (new.fixture_external_id is not null or old.fixture_external_id is not null) and
       ((to_jsonb(new) - array['personal_value','personal_weight','personal_category_id','updated_at'])
        is distinct from (to_jsonb(old) - array['personal_value','personal_weight','personal_category_id','updated_at']))
    then raise exception using errcode = '42501', message = 'Portal original is read-only'; end if;
  end if;
  if new.category_id is not null and not exists (
    select 1 from public.grading_profiles p, lateral jsonb_array_elements(p.rules->'categories') c
    where p.owner_id = new.owner_id and p.subject_id = new.subject_id and p.period_id = new.period_id
      and p.id = new.grading_profile_id and p.rules->>'mode' = 'categories' and c->>'id' = new.category_id::text
  ) then raise exception using errcode = '23514', message = 'Category does not belong to the grade profile'; end if;
  -- Category IDs stay the same across profile revisions, so any own revision of this scope may define it.
  if new.personal_category_id is not null and not exists (
    select 1 from public.grading_profiles p, lateral jsonb_array_elements(p.rules->'categories') c
    where p.owner_id = new.owner_id and p.subject_id = new.subject_id and p.period_id = new.period_id
      and p.rules->>'mode' = 'categories' and c->>'id' = new.personal_category_id::text
  ) then raise exception using errcode = '23514', message = 'Personal category does not belong to this scope'; end if;
  return new;
end;
$$;

-- Same snapshot as before, plus the personal category.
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
                   personal_value, personal_weight, personal_category_id, personal_basis_version
            from public.grade_entries
            where owner_id = (select auth.uid()) and subject_id = target_subject and period_id = target_period
            order by recorded_on, id limit 1001) g
    ), '[]'::jsonb)
  )
  where (select private.has_active_session())
    and exists (select 1 from public.subjects where owner_id = (select auth.uid()) and id = target_subject)
    and exists (select 1 from public.school_periods where owner_id = (select auth.uid()) and id = target_period);
$$;

commit;

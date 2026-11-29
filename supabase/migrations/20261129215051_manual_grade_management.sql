begin;

alter table public.subjects add column archived boolean not null default false;
alter table public.school_periods add column archived boolean not null default false;

-- Archiving keeps historical joins and LA1 references readable. Lock the scope
-- against concurrent archiving while accepting a new grade or rule revision.
create function private.require_active_grading_scope() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if (new.subject_id, new.period_id, new.grading_profile_id, new.category_id) is not distinct from
        (old.subject_id, old.period_id, old.grading_profile_id, old.category_id)
        and (new.source <> 'manual' or (
          new.value, new.weight, new.label, new.recorded_on, new.scale_min, new.scale_max
        ) is not distinct from (old.value, old.weight, old.label, old.recorded_on, old.scale_min, old.scale_max))
    then return new; end if;
  end if;
  perform 1 from public.subjects where owner_id = new.owner_id and id = new.subject_id and not archived for share;
  if not found then raise exception using errcode = '23514', message = 'Inactive grading subject'; end if;
  if new.period_id is not null then
    perform 1 from public.school_periods where owner_id = new.owner_id and id = new.period_id and not archived for share;
    if not found then raise exception using errcode = '23514', message = 'Inactive grading period'; end if;
  end if;
  return new;
end;
$$;
revoke all on function private.require_active_grading_scope() from public, anon, authenticated;
create trigger require_active_grading_scope before insert on public.grading_profiles
  for each row execute function private.require_active_grading_scope();
create trigger require_active_grading_scope before insert or update on public.grade_entries
  for each row execute function private.require_active_grading_scope();

commit;

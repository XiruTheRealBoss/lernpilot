begin;

create or replace function private.require_active_grading_scope() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare subject_ids uuid[] := array[new.subject_id];
declare period_ids uuid[] := array[]::uuid[];
declare scope_id uuid;
declare scope_archived boolean;
begin
  if new.period_id is not null then period_ids := array_append(period_ids, new.period_id); end if;
  if tg_op = 'UPDATE' then
    subject_ids := array_append(subject_ids, old.subject_id);
    if old.period_id is not null then period_ids := array_append(period_ids, old.period_id); end if;
  end if;
  -- Lock visible scopes against concurrent archiving. Missing and foreign
  -- relationships remain subject to the existing owner-composite foreign keys.
  for scope_id in select distinct x from unnest(subject_ids) x order by x loop
    select archived into scope_archived from public.subjects
      where owner_id = new.owner_id and id = scope_id for share;
    if scope_archived then raise exception using errcode = '23514', message = 'Inactive grading subject'; end if;
  end loop;
  for scope_id in select distinct x from unnest(period_ids) x order by x loop
    select archived into scope_archived from public.school_periods
      where owner_id = new.owner_id and id = scope_id for share;
    if scope_archived then raise exception using errcode = '23514', message = 'Inactive grading period'; end if;
  end loop;
  return new;
end;
$$;

commit;

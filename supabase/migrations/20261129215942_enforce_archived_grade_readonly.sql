begin;

-- Validate both ends of a transfer. An archived record cannot be corrected by
-- changing its origin or moving it to another subject in the same update.
create or replace function private.require_active_grading_scope() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare subject_ids uuid[] := array[new.subject_id];
declare period_ids uuid[] := array[]::uuid[];
declare scope_id uuid;
begin
  if new.period_id is not null then period_ids := array_append(period_ids, new.period_id); end if;
  if tg_op = 'UPDATE' then
    subject_ids := array_append(subject_ids, old.subject_id);
    if old.period_id is not null then period_ids := array_append(period_ids, old.period_id); end if;
  end if;
  for scope_id in select distinct x from unnest(subject_ids) x order by x loop
    perform 1 from public.subjects where owner_id = new.owner_id and id = scope_id and not archived for share;
    if not found then raise exception using errcode = '23514', message = 'Inactive grading subject'; end if;
  end loop;
  for scope_id in select distinct x from unnest(period_ids) x order by x loop
    perform 1 from public.school_periods where owner_id = new.owner_id and id = scope_id and not archived for share;
    if not found then raise exception using errcode = '23514', message = 'Inactive grading period'; end if;
  end loop;
  return new;
end;
$$;

commit;

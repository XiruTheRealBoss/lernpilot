begin;

alter table public.learning_evidence add constraint learning_evidence_utc_year
  check (occurred_at is null or
    (occurred_at >= timestamptz '0001-01-01 00:00:00+00'
     and occurred_at < timestamptz '10000-01-01 00:00:00+00'));

create function private.is_learning_grade_eligible(grade_owner uuid, grade_entry uuid) returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists (
    select 1 from public.grade_entries g join public.subjects s
      on s.id = g.subject_id and s.owner_id = g.owner_id
    where g.id = grade_entry and g.owner_id = grade_owner
      and g.source in ('manual', 'imported')
      and lower(btrim(s.name)) in ('mathematics', 'mathematik', 'matemática', 'matematica')
  );
$$;
revoke all on function private.is_learning_grade_eligible(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function private.is_learning_grade_eligible(uuid, uuid) to authenticated;

create or replace function private.check_learning_grade_subject() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.learning_evidence e
    where e.owner_id = new.owner_id and e.source = 'school_grade' and e.event_id = new.event_id
  ) then
    -- Let the unique constraint handle replays; current eligibility is checked on read.
    return new;
  end if;
  if not private.is_learning_grade_eligible(new.owner_id, new.grade_id) then
    raise exception using errcode = '23514', message = 'Grade is not a recognized mathematics evidence entry.';
  end if;
  return new;
end;
$$;

-- Preserve deletable historical links. Current reads obey RLS on all source tables.
create view public.current_learning_evidence with (security_invoker = true) as
  select e.* from public.learning_evidence e
  where e.source <> 'school_grade' or private.is_learning_grade_eligible(e.owner_id, e.grade_id);
revoke all on public.current_learning_evidence from public, anon, authenticated, service_role;
grant select on public.current_learning_evidence to authenticated;

commit;

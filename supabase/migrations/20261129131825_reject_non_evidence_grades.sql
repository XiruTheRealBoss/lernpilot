begin;

create or replace function private.check_learning_grade_subject() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.learning_evidence e
    where e.owner_id = new.owner_id and e.source = 'school_grade' and e.event_id = new.event_id
  ) then
    -- The unique constraint handles replay of an already captured reference.
    return new;
  end if;
  if not exists (
    select 1 from public.grade_entries g join public.subjects s
      on s.id = g.subject_id and s.owner_id = g.owner_id
    where g.id = new.grade_id and g.owner_id = new.owner_id
      and g.source in ('manual', 'imported')
      and lower(btrim(s.name)) in ('mathematics', 'mathematik', 'matemática', 'matematica')
  ) then
    raise exception using errcode = '23514', message = 'Grade is not a recognized mathematics evidence entry.';
  end if;
  return new;
end;
$$;

commit;

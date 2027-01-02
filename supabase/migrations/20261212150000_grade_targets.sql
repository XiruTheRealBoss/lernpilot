begin;

-- The student's own target average for one subject and period. No default and no
-- statement about passing. The needed grade itself is derived and never stored.
create table public.grade_targets (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid not null,
  period_id uuid not null,
  target numeric not null check (target between -1000000 and 1000000 and trunc(target, 4) = target),
  updated_at timestamptz not null default now() check (pg_catalog.isfinite(updated_at)),
  primary key (owner_id, subject_id, period_id),
  foreign key (owner_id, subject_id) references public.subjects(owner_id, id) on delete cascade,
  foreign key (owner_id, period_id) references public.school_periods(owner_id, id) on delete cascade
);
create index on public.grade_targets (owner_id, period_id);

alter table public.grade_targets enable row level security;
revoke all on public.grade_targets from public, anon, authenticated, service_role;
grant select, delete on public.grade_targets to authenticated;
grant insert (owner_id, subject_id, period_id, target) on public.grade_targets to authenticated;
grant update (target) on public.grade_targets to authenticated;

create policy grade_targets_read on public.grade_targets for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.has_active_session()));
create policy grade_targets_insert on public.grade_targets for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select private.has_active_session()));
create policy grade_targets_update on public.grade_targets for update to authenticated
  using (owner_id = (select auth.uid()) and (select private.has_active_session()))
  with check (owner_id = (select auth.uid()) and (select private.has_active_session()));
-- Archived scopes stay readable but not editable, as for grades.
create policy grade_targets_delete on public.grade_targets for delete to authenticated
  using (owner_id = (select auth.uid()) and (select private.has_active_session())
    and exists (select 1 from public.subjects s
      where s.owner_id = grade_targets.owner_id and s.id = grade_targets.subject_id and not s.archived)
    and exists (select 1 from public.school_periods p
      where p.owner_id = grade_targets.owner_id and p.id = grade_targets.period_id and not p.archived));

create trigger require_active_grading_scope before insert or update on public.grade_targets
  for each row execute function private.require_active_grading_scope();
create trigger grade_targets_updated before update on public.grade_targets
  for each row execute function private.set_updated_at();

commit;

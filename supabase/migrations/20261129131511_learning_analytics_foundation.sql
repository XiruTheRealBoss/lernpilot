begin;

create table public.learning_topics (
  subject_code text not null check (subject_code = 'mathematics'),
  code text not null check (code ~ '^[a-z][a-z0-9-]{1,63}$'),
  title text not null check (char_length(title) between 1 and 120),
  primary key (subject_code, code)
);

create table public.topic_dependencies (
  subject_code text not null,
  prerequisite_code text not null,
  topic_code text not null,
  primary key (subject_code, prerequisite_code, topic_code),
  foreign key (subject_code, prerequisite_code) references public.learning_topics,
  foreign key (subject_code, topic_code) references public.learning_topics,
  check (prerequisite_code <> topic_code)
);
create index on public.topic_dependencies (subject_code, topic_code);

create table public.assessment_items (
  id uuid primary key,
  subject_code text not null,
  topic_code text not null,
  difficulty text check (difficulty in ('introductory', 'intermediate', 'advanced')),
  max_points numeric not null check (max_points > 0 and max_points <= 1000000 and trunc(max_points, 4) = max_points),
  foreign key (subject_code, topic_code) references public.learning_topics,
  unique (id, subject_code, topic_code, max_points)
);
create index on public.assessment_items (subject_code, topic_code);

-- The owner pair prevents attaching another account's grade, independently of the API.
create unique index grade_entries_la_owner_id_idx on public.grade_entries (owner_id, id);
create table public.learning_evidence (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  schema_version smallint not null check (schema_version = 1),
  event_id uuid not null,
  subject_code text not null check (subject_code = 'mathematics'),
  source text not null check (source in ('manual', 'school_grade', 'diagnostic_test', 'ai_tutor')),
  topic_code text,
  item_id uuid,
  attempt_id uuid,
  attempt_number integer check (attempt_number between 1 and 10000),
  grade_id uuid,
  earned_points numeric,
  max_points numeric,
  occurred_at timestamptz(3) check (pg_catalog.isfinite(occurred_at)),
  difficulty text check (difficulty in ('introductory', 'intermediate', 'advanced')),
  assessment_method text not null,
  verification text not null,
  hints_used integer check (hints_used between 0 and 1000),
  created_at timestamptz not null default now(),
  unique (owner_id, source, event_id),
  foreign key (subject_code, topic_code) references public.learning_topics,
  foreign key (item_id, subject_code, topic_code, max_points)
    references public.assessment_items (id, subject_code, topic_code, max_points),
  foreign key (owner_id, grade_id) references public.grade_entries (owner_id, id) on delete cascade,
  check (
    (source = 'school_grade' and grade_id is not null and event_id = grade_id
      and topic_code is null and item_id is null and attempt_id is null and attempt_number is null
      and earned_points is null and max_points is null and occurred_at is null
      and hints_used is null and difficulty is null and assessment_method = 'grade_reference' and verification = 'unverified')
    or
    (source <> 'school_grade' and grade_id is null and occurred_at is not null
      and earned_points is not null and max_points is not null
      and max_points > 0 and max_points <= 1000000 and earned_points between 0 and max_points
      and trunc(earned_points, 4) = earned_points and trunc(max_points, 4) = max_points
      and (
        (source = 'manual' and item_id is null and attempt_id is null and attempt_number is null and hints_used is null
          and assessment_method = 'self_reported' and verification = 'unverified')
        or
        (source in ('diagnostic_test', 'ai_tutor') and topic_code is not null and item_id is not null
          and attempt_id is not null and attempt_number is not null
          and ((assessment_method = 'deterministic' and verification = 'server_verified')
            or (assessment_method in ('self_reported', 'ai_assessed') and verification = 'unverified')))
      ))
  )
);
create index on public.learning_evidence (owner_id, id);
create index on public.learning_evidence (owner_id, grade_id) where grade_id is not null;
create index on public.learning_evidence (subject_code, topic_code);
create index on public.learning_evidence (item_id, subject_code, topic_code, max_points);
create unique index learning_evidence_attempt_unique
  on public.learning_evidence (owner_id, item_id, attempt_id) where attempt_id is not null;
create unique index learning_evidence_manual_duplicate
  on public.learning_evidence (owner_id, subject_code, topic_code, occurred_at, earned_points, max_points)
  nulls not distinct where source = 'manual';

-- Legacy subject records have no canonical code. Accept only explicit math labels at capture.
create function private.check_learning_grade_subject() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (
    select 1 from public.grade_entries g join public.subjects s
      on s.id = g.subject_id and s.owner_id = g.owner_id
    where g.id = new.grade_id and g.owner_id = new.owner_id
      and lower(btrim(s.name)) in ('mathematics', 'mathematik', 'matemática', 'matematica')
  ) then
    raise exception using errcode = '23514', message = 'Grade is not a recognized mathematics entry.';
  end if;
  return new;
end;
$$;
revoke all on function private.check_learning_grade_subject() from public, anon, authenticated, service_role;
create trigger learning_grade_subject before insert on public.learning_evidence
  for each row when (new.source = 'school_grade') execute function private.check_learning_grade_subject();

alter table public.learning_topics enable row level security;
alter table public.topic_dependencies enable row level security;
alter table public.assessment_items enable row level security;
alter table public.learning_evidence enable row level security;

revoke all on public.learning_topics, public.topic_dependencies, public.assessment_items, public.learning_evidence
  from public, anon, authenticated, service_role;
grant select on public.learning_topics, public.topic_dependencies, public.assessment_items to authenticated;
create policy catalog_read on public.learning_topics for select to authenticated using ((select private.has_active_session()));
create policy catalog_read on public.topic_dependencies for select to authenticated using ((select private.has_active_session()));
create policy catalog_read on public.assessment_items for select to authenticated using ((select private.has_active_session()));

grant select, delete on public.learning_evidence to authenticated;
grant insert (owner_id, schema_version, event_id, subject_code, source, topic_code, grade_id,
  earned_points, max_points, occurred_at, difficulty, assessment_method, verification,
  item_id, attempt_id, attempt_number, hints_used) on public.learning_evidence to authenticated;
create policy evidence_read on public.learning_evidence for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.has_active_session()));
create policy evidence_client_write on public.learning_evidence for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select private.has_active_session())
    and source in ('manual', 'school_grade') and verification = 'unverified');
create policy evidence_delete on public.learning_evidence for delete to authenticated
  using (owner_id = (select auth.uid()) and (select private.has_active_session()));

-- Fixture lane for local tests. No application runtime uses the fixture key.
grant insert on public.learning_evidence to service_role;
grant select (owner_id) on public.learning_evidence to service_role;

-- Provisional technical fixtures. The catalog is not a curriculum.
insert into public.learning_topics values
  ('mathematics', 'fractions', 'Bruchrechnung'),
  ('mathematics', 'powers', 'Potenzgesetze'),
  ('mathematics', 'expressions', 'Termumformung'),
  ('mathematics', 'linear-equations', 'Lineare Gleichungen'),
  ('mathematics', 'roots', 'Wurzelrechnung'),
  ('mathematics', 'quadratic-equations', 'Quadratische Gleichungen'),
  ('mathematics', 'quadratic-functions', 'Quadratische Funktionen');
insert into public.topic_dependencies values
  ('mathematics', 'expressions', 'linear-equations'),
  ('mathematics', 'quadratic-equations', 'quadratic-functions');
insert into public.assessment_items values
  ('84e3179b-13f0-4c89-a7ab-b71c3531960a', 'mathematics', 'fractions', 'introductory', 5),
  ('01572da8-0388-4825-8641-d304a3de4ff0', 'mathematics', 'linear-equations', 'introductory', 10);

commit;

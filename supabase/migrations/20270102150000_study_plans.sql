begin;

alter table public.exams add constraint exams_owner_id_id_key unique (owner_id, id);

-- One thing to study on one day before an exam. The app works out the days (src/modules/exams/planSessions.ts); here they are kept and ticked off.
create table public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  exam_id uuid not null,
  day date not null check (pg_catalog.isfinite(day)),
  position smallint not null check (position between 0 and 199),
  kind text not null check (kind in ('learn', 'review')),
  topic text not null check (char_length(btrim(topic)) between 1 and 120),
  done_at timestamptz check (pg_catalog.isfinite(done_at)),
  foreign key (owner_id, exam_id) references public.exams(owner_id, id) on delete cascade
);
create index study_sessions_exam_idx on public.study_sessions (owner_id, exam_id, day, position);

alter table public.study_sessions enable row level security;
revoke all on public.study_sessions from public, anon, authenticated, service_role;
grant select, delete on public.study_sessions to authenticated;
grant insert (owner_id, exam_id, day, position, kind, topic) on public.study_sessions to authenticated;
grant update (done_at) on public.study_sessions to authenticated;
create policy study_sessions_own on public.study_sessions for all to authenticated
  using (owner_id = (select auth.uid()) and (select private.has_active_session()))
  with check (owner_id = (select auth.uid()) and (select private.has_active_session()));
create policy allowed_account on public.study_sessions as restrictive for all to authenticated
  using ((select private.has_current_terms())) with check ((select private.has_current_terms()));
create trigger limit_rows after insert on public.study_sessions referencing new table as added
  for each statement execute function private.limit_rows(10000);

-- A new plan takes the place of the old one in one step. What was already ticked off stays, as long as its topic is still in the plan.
create function public.replace_study_plan(p_exam uuid, p_sessions jsonb) returns boolean language plpgsql security invoker set search_path = '' as $$
declare v_owner uuid := (select auth.uid());
begin
  if jsonb_array_length(p_sessions) > 200 then
    raise exception using errcode = '23514', message = 'Too many sessions';
  end if;
  perform 1 from public.exams where id = p_exam and owner_id = v_owner;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('plan:' || p_exam::text, 0));
  delete from public.study_sessions s where s.exam_id = p_exam and s.owner_id = v_owner
    and (s.done_at is null or s.topic not in (select r.topic from jsonb_to_recordset(p_sessions) as r(topic text) where r.topic is not null));
  insert into public.study_sessions (owner_id, exam_id, day, position, kind, topic)
    select v_owner, p_exam, r.day, r.place - 1, r.kind, r.topic
    from rows from (jsonb_to_recordset(p_sessions) as (day date, kind text, topic text)) with ordinality as r(day, kind, topic, place)
    where not exists (select 1 from public.study_sessions s where s.owner_id = v_owner and s.exam_id = p_exam and s.day = r.day and s.topic = r.topic);
  return true;
end;
$$;
revoke all on function public.replace_study_plan(uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.replace_study_plan(uuid, jsonb) to authenticated;

-- The new table belongs to the data a student can take away.
do $$
declare v_old text := pg_get_functiondef('public.export_own_data()'::regprocedure);
        v_new text := replace(v_old, '''push_subscriptions''] loop', '''push_subscriptions'', ''study_sessions''] loop');
begin
  if v_new = v_old then raise exception 'export_own_data() has changed: add study_sessions by hand'; end if;
  execute v_new;
end;
$$;

commit;

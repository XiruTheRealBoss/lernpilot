begin;

-- Portal data reaches an account in two separate steps: a trusted delivery stores
-- the reading, and only the student's confirmation turns it into grades. The
-- student confirms a stored reading and never supplies portal originals.
create table public.portal_deliveries (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  -- Fictional readings only. A real connection needs its own reviewed migration.
  connection text not null check (connection ~ '^fixture-[a-z0-9-]{1,40}$'),
  revision integer not null check (revision >= 1),
  batch jsonb not null check (jsonb_typeof(batch) = 'object' and octet_length(batch::text) <= 1000000),
  notices jsonb not null default '[]'::jsonb check (jsonb_typeof(notices) = 'array' and octet_length(notices::text) <= 20000),
  received_at timestamptz not null default now()
);

-- Which own subject or period belongs to which portal entry.
create table public.portal_links (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  connection text not null,
  kind text not null check (kind in ('subject', 'period')),
  external_id text not null check (external_id ~ '^[A-Za-z0-9._:-]{1,120}$'),
  subject_id uuid,
  period_id uuid,
  primary key (owner_id, connection, kind, external_id),
  check ((kind = 'subject' and subject_id is not null and period_id is null)
    or (kind = 'period' and period_id is not null and subject_id is null)),
  unique (owner_id, subject_id, connection),
  unique (owner_id, period_id, connection),
  foreign key (owner_id, subject_id) references public.subjects(owner_id, id) on delete cascade,
  foreign key (owner_id, period_id) references public.school_periods(owner_id, id) on delete cascade
);

alter table public.portal_deliveries enable row level security;
alter table public.portal_links enable row level security;
revoke all on public.portal_deliveries, public.portal_links from public, anon, authenticated, service_role;
grant select on public.portal_deliveries, public.portal_links to authenticated;
create policy portal_deliveries_read on public.portal_deliveries for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.has_active_session()));
create policy portal_links_read on public.portal_links for select to authenticated
  using (owner_id = (select auth.uid()) and (select private.has_active_session()));

-- Trusted side only. Returns false when the reading is not newer than the stored one.
create function public.deliver_portal_batch(p_owner uuid, p_batch jsonb, p_notices jsonb default '[]'::jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_batch->>'schemaVersion' is distinct from '1'
    or jsonb_typeof(p_batch->'subjects') is distinct from 'array'
    or jsonb_typeof(p_batch->'periods') is distinct from 'array'
    or jsonb_typeof(p_batch->'grades') is distinct from 'array'
    -- Portal rules and categories are not imported yet; refuse them instead of dropping them.
    or p_batch->'profiles' is distinct from '[]'::jsonb
  then raise exception using errcode = '22023', message = 'Unsupported portal batch'; end if;
  if jsonb_array_length(p_batch->'grades') > 1000 or exists (
    select 1 from jsonb_array_elements(p_batch->'grades') g
    where g->'category' is distinct from 'null'::jsonb
      or coalesce(char_length((p_batch->>'connection') || ':' || (g->>'externalId')), 121) > 120
  ) or exists (
    select 1 from jsonb_array_elements(p_batch->'grades') g group by g->>'externalId' having count(*) > 1
  ) then raise exception using errcode = '22023', message = 'Unsupported portal grade'; end if;
  insert into public.portal_deliveries as d (owner_id, connection, revision, batch, notices)
  values (p_owner, p_batch->>'connection', (p_batch->>'revision')::integer, p_batch, p_notices)
  on conflict (owner_id) do update
    set revision = excluded.revision, batch = excluded.batch, notices = excluded.notices, received_at = now()
    where d.connection = excluded.connection and d.revision < excluded.revision;
  return found;
end;
$$;
revoke all on function public.deliver_portal_batch(uuid, jsonb, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.deliver_portal_batch(uuid, jsonb, jsonb) to service_role;

-- One snapshot for the preview, with the caller's own permissions. Null without a delivery.
create function public.read_portal_import() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'received_at', d.received_at, 'batch', d.batch, 'notices', d.notices,
    'links', coalesce((select jsonb_agg(jsonb_build_object('kind', l.kind, 'external_id', l.external_id,
        'id', coalesce(l.subject_id, l.period_id)))
      from public.portal_links l where l.owner_id = d.owner_id and l.connection = d.connection), '[]'::jsonb),
    'subjects', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'archived', s.archived) order by s.name, s.id)
      from public.subjects s where s.owner_id = d.owner_id), '[]'::jsonb),
    'periods', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'archived', p.archived,
        'starts_on', p.starts_on, 'ends_on', p.ends_on) order by p.starts_on desc, p.id)
      from public.school_periods p where p.owner_id = d.owner_id), '[]'::jsonb),
    'entries', coalesce((select jsonb_agg(jsonb_build_object('external_id', substr(g.fixture_external_id, char_length(d.connection) + 2),
        'subject_id', g.subject_id, 'period_id', g.period_id, 'kind', g.grade_kind, 'label', g.label, 'value', g.value,
        'scale_min', g.scale_min, 'scale_max', g.scale_max, 'weight', g.weight, 'recorded_on', g.recorded_on,
        'personal_value', g.personal_value, 'personal_weight', g.personal_weight))
      from public.grade_entries g where g.owner_id = d.owner_id
        and pg_catalog.starts_with(g.fixture_external_id, d.connection || ':')), '[]'::jsonb)
  )
  from public.portal_deliveries d where d.owner_id = (select auth.uid());
$$;
revoke all on function public.read_portal_import() from public, anon, authenticated, service_role;
grant execute on function public.read_portal_import() to authenticated;

-- Runs with elevated rights because students may not write portal originals. It
-- therefore takes no grade from the caller: only the confirmed revision and which
-- own subjects and periods to use. Personal adjustments are never touched.
create function public.confirm_portal_import(p_revision integer, p_subjects jsonb, p_periods jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_owner uuid := auth.uid();
declare v_delivery public.portal_deliveries%rowtype;
declare v_row record;
declare v_id uuid;
declare v_result jsonb;
begin
  if private.has_active_session() is not true then
    raise exception using errcode = '42501', message = 'Active session required';
  end if;
  select * into v_delivery from public.portal_deliveries where owner_id = v_owner for update;
  if not found or v_delivery.revision is distinct from p_revision then
    raise exception using errcode = '55000', message = 'Portal delivery changed';
  end if;

  for v_row in
    select s->>'externalId' as external_id, s->>'name' as name, (c->>'id')::uuid as own_id
    from jsonb_array_elements(v_delivery.batch->'subjects') s
    join jsonb_array_elements(p_subjects) c on c->>'externalId' = s->>'externalId'
    where not exists (select 1 from public.portal_links l where l.owner_id = v_owner
      and l.connection = v_delivery.connection and l.kind = 'subject' and l.external_id = s->>'externalId')
  loop
    if v_row.own_id is null then
      insert into public.subjects (owner_id, name) values (v_owner, v_row.name) returning id into v_id;
    else
      select id into v_id from public.subjects where owner_id = v_owner and id = v_row.own_id and not archived for share;
      if not found then raise exception using errcode = '23503', message = 'Unknown subject'; end if;
    end if;
    insert into public.portal_links (owner_id, connection, kind, external_id, subject_id)
    values (v_owner, v_delivery.connection, 'subject', v_row.external_id, v_id);
  end loop;

  for v_row in
    select p->>'externalId' as external_id, p->>'name' as name, (p->>'startsOn')::date as starts_on,
      (p->>'endsOn')::date as ends_on, (c->>'id')::uuid as own_id
    from jsonb_array_elements(v_delivery.batch->'periods') p
    join jsonb_array_elements(p_periods) c on c->>'externalId' = p->>'externalId'
    where not exists (select 1 from public.portal_links l where l.owner_id = v_owner
      and l.connection = v_delivery.connection and l.kind = 'period' and l.external_id = p->>'externalId')
  loop
    if v_row.own_id is null then
      insert into public.school_periods (owner_id, name, starts_on, ends_on)
      values (v_owner, v_row.name, v_row.starts_on, v_row.ends_on) returning id into v_id;
    else
      select id into v_id from public.school_periods where owner_id = v_owner and id = v_row.own_id and not archived for share;
      if not found then raise exception using errcode = '23503', message = 'Unknown period'; end if;
    end if;
    insert into public.portal_links (owner_id, connection, kind, external_id, period_id)
    values (v_owner, v_delivery.connection, 'period', v_row.external_id, v_id);
  end loop;

  -- Same exclusions as the preview: no scale, archived, moved, or a personal value outside a new scale.
  with written as (
    insert into public.grade_entries as e (owner_id, subject_id, period_id, label, value, scale_min, scale_max,
      weight, recorded_on, source, grade_kind, fixture_external_id, fixture_version)
    select v_owner, s.id, p.id, g.label, g.value, (g.scale->>'min')::numeric, (g.scale->>'max')::numeric,
      g.weight, g."recordedOn", 'imported', g.kind, v_delivery.connection || ':' || g."externalId", v_delivery.revision
    from jsonb_to_recordset(v_delivery.batch->'grades') as g("externalId" text, subject text, period text, label text,
      kind text, value numeric, scale jsonb, weight numeric, "recordedOn" date)
    join public.portal_links ls on ls.owner_id = v_owner and ls.connection = v_delivery.connection
      and ls.kind = 'subject' and ls.external_id = g.subject
    join public.portal_links lp on lp.owner_id = v_owner and lp.connection = v_delivery.connection
      and lp.kind = 'period' and lp.external_id = g.period
    join public.subjects s on s.owner_id = v_owner and s.id = ls.subject_id and not s.archived
    join public.school_periods p on p.owner_id = v_owner and p.id = lp.period_id and not p.archived
    where jsonb_typeof(g.scale) = 'object'
    on conflict (owner_id, fixture_external_id) where fixture_external_id is not null do update
      set label = excluded.label, value = excluded.value, scale_min = excluded.scale_min, scale_max = excluded.scale_max,
        weight = excluded.weight, recorded_on = excluded.recorded_on, fixture_version = excluded.fixture_version
      where (e.subject_id, e.period_id, e.grade_kind) = (excluded.subject_id, excluded.period_id, excluded.grade_kind)
        and (e.label, e.value, e.scale_min, e.scale_max, e.weight, e.recorded_on) is distinct from
          (excluded.label, excluded.value, excluded.scale_min, excluded.scale_max, excluded.weight, excluded.recorded_on)
        and (e.personal_value is null or e.personal_value between excluded.scale_min and excluded.scale_max)
    returning (e.xmax = 0) as created
  )
  select jsonb_build_object('created', count(*) filter (where created), 'updated', count(*) filter (where not created))
    into v_result from written;
  return v_result;
end;
$$;
revoke all on function public.confirm_portal_import(integer, jsonb, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.confirm_portal_import(integer, jsonb, jsonb) to authenticated;

commit;

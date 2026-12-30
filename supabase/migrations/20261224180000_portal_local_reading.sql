begin;

-- Besides fictional readings, accept the one connection where the student signs in to
-- the school portal in person and the reading stays in the local database.
alter table public.portal_deliveries drop constraint portal_deliveries_connection_check;
alter table public.portal_deliveries add constraint portal_deliveries_connection_check
  check (connection ~ '^(fixture-[a-z0-9-]{1,40}|lyceum-local)$');

commit;

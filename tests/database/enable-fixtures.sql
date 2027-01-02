-- Local test database only, once after the migrations: node scripts/local-supabase.ts db query --file tests/database/enable-fixtures.sql
-- It lets the service key store invented readings and results. Never run it on a database with real students.
create or replace function private.local_fixtures() returns boolean language sql immutable set search_path = '' as $$ select true $$;
grant insert on public.learning_evidence to service_role;

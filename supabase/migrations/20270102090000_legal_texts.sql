begin;

-- The terms of use and the privacy page belong to what an account agrees to. Same value as ACCOUNT_TERMS in core.ts;
-- src/design/Legal.test.tsx fails when a text changes without a new version.
create or replace function private.account_terms() returns text language sql immutable set search_path = '' as $$ select '2027-01-03' $$;

commit;

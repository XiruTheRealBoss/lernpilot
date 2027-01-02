begin;

-- The text now names the deadlines below, so every account is asked again. The same date as ACCOUNT_TERMS in core.ts.
create or replace function private.account_terms() returns text language sql immutable set search_path = '' as $$ select '2027-01-02' $$;

-- Deletes what is past its deadline; docs/DATA_RETENTION.md lists them all. Runs every day, and deletes nothing twice.
create function private.forget_expired() returns void language plpgsql security definer set search_path = '' as $$
declare v_owner uuid;
begin
  perform private.forget_old_readings();
  delete from public.guardian_links where expires_at <= now();
  -- Somebody typed an address and nobody opened the link: seven days after the last e-mail.
  delete from auth.users where email_confirmed_at is null and last_sign_in_at is null
    and greatest(created_at, confirmation_sent_at) < now() - interval '7 days';
  -- A guardian refused and did not change their mind for 30 days.
  for v_owner in select owner_id from public.guardian_answers group by owner_id having max(answered_at) < now() - interval '30 days' loop
    continue when private.guardian_state(v_owner) <> 'refused';
    perform private.lock_portal(v_owner);
    -- The guardian may have answered while this waited.
    if private.guardian_state(v_owner) = 'refused' then
      delete from auth.users where id = v_owner;
      begin
        delete from auth.audit_log_entries where payload->>'actor_id' = v_owner::text;
      exception when undefined_table or undefined_column or insufficient_privilege then
        raise warning 'Sign-in log not cleaned (%)', sqlstate;
      end;
    end if;
  end loop;
  -- The login service's own log names e-mail and address of the computer.
  begin
    delete from auth.audit_log_entries where created_at < now() - interval '90 days';
  exception when undefined_table or undefined_column or insufficient_privilege then
    raise warning 'Sign-in log not cleaned (%)', sqlstate;
  end;
end;
$$;
-- For the server, where the database cannot run tasks by itself. It takes nothing and gives nothing back, and whoever
-- calls it can only delete what is due anyway. One call at a time; the others leave at once.
create function public.forget_expired_data() returns void language plpgsql security definer set search_path = '' as $$
begin
  if pg_try_advisory_xact_lock(hashtextextended('forget-expired', 0)) then perform private.forget_expired(); end if;
end;
$$;
revoke all on function private.forget_expired(), public.forget_expired_data() from public, anon, authenticated, service_role;
grant execute on function public.forget_expired_data() to anon;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('lernpilot-forget-expired', '23 3 * * *', 'select public.forget_expired_data()');
  end if;
end;
$$;

commit;

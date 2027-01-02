begin;

-- While a refusal counts, only the link that gave it can allow the account again. Before, the student could make a new link,
-- or use an older one, and undo the refusal of the guardian alone.
create or replace function public.create_guardian_link(p_token_hash text) returns timestamptz language plpgsql security definer set search_path = '' as $$
declare v_owner uuid := (select auth.uid()); v_until timestamptz;
begin
  if v_owner is null or not (select private.has_active_session()) then
    raise exception using errcode = '42501', message = 'Not signed in';
  end if;
  if private.guardian_state(v_owner) = 'refused' then
    raise exception using errcode = 'LPG03', message = 'Only the link that refused can allow again';
  end if;
  insert into public.guardian_links as l (owner_id, token_hash) values (v_owner, p_token_hash)
    on conflict (owner_id) do update set token_hash = excluded.token_hash, expires_at = excluded.expires_at
    returning l.expires_at into v_until;
  return v_until;
end;
$$;

-- As before, except for LPG03.
create or replace function public.answer_guardian_link(p_token text, p_allowed boolean, p_terms_version text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid := private.guardian_link_owner(p_token); v_hash text := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
begin
  if v_owner is null then raise exception using errcode = 'LPG02', message = 'No such link'; end if;
  perform private.lock_portal(v_owner);
  -- Another request may have replaced the link while this one waited.
  if private.guardian_link_owner(p_token) is distinct from v_owner then raise exception using errcode = 'LPG02', message = 'No such link'; end if;
  if p_allowed and p_terms_version is distinct from private.account_terms() then
    raise exception using errcode = '23514', message = 'Not the current terms';
  end if;
  -- The first refusal after the last permission decides. A later one from another link must not take its place.
  if p_allowed and private.guardian_state(v_owner) = 'refused' and v_hash is distinct from (
    select token_hash from public.guardian_answers where owner_id = v_owner
      and id > coalesce((select max(id) from public.guardian_answers where owner_id = v_owner and allowed), 0) order by id limit 1) then
    raise exception using errcode = 'LPG03', message = 'Only the link that refused can allow again';
  end if;
  -- The same answer twice is one answer. A refusal is always possible; only permissions are counted.
  if private.guardian_state(v_owner) <> (case when p_allowed then 'allowed' else 'refused' end)
    or not exists (select 1 from public.guardian_answers where owner_id = v_owner and token_hash = v_hash) then
    if p_allowed and (select count(*) from public.guardian_answers where owner_id = v_owner) >= 100 then
      raise exception using errcode = '54000', message = 'Row limit reached';
    end if;
    insert into public.guardian_answers (owner_id, token_hash, terms_version, allowed) values (v_owner, v_hash, private.account_terms(), p_allowed);
  end if;
  delete from public.guardian_links where token_hash = v_hash;
  if not p_allowed then
    -- Ends a reading of the portal that is under way and forgets what was not confirmed.
    update public.portal_access set run = null, session_id = null where owner_id = v_owner;
    perform private.empty_reading(v_owner);
    update public.portal_consents set ended_at = now() where owner_id = v_owner and ended_at is null;
  end if;
  return public.view_guardian_link(p_token);
end;
$$;

commit;

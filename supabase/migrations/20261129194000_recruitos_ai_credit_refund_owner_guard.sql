-- Harden AI credit refunds with the current, transaction-locked workspace owner assertion.
-- This migration runs after the tenant-consent migration that defines the shared assertion.
create or replace function public.recruitos_ai_credit_refund(p_tenant_id uuid, p_generation_id text, p_actor_id text, p_reason text, p_idempotency_key text)
returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_original public.ai_credit_ledger%rowtype; v_link public.ai_credit_reservation_entitlement_links%rowtype;
  v_existing public.ai_credit_ledger%rowtype; v_entry public.ai_credit_ledger%rowtype;
begin
  if p_tenant_id is null or p_generation_id is null or length(btrim(p_generation_id)) not between 1 and 128
    or p_actor_id is null or length(btrim(p_actor_id)) not between 1 and 128
    or p_reason is null or length(btrim(p_reason)) not between 3 and 500
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' then
    raise exception 'Invalid AI credit refund request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  -- Reuse the same active owner membership + owner snapshot assertion as consent mutations.
  -- Its FOR SHARE membership lock is held through the refund transaction.
  perform public.recruitos_assert_ai_consent_owner(p_tenant_id, p_actor_id);
  select * into v_original from public.ai_credit_ledger l where l.tenant_id = p_tenant_id
    and l.idempotency_key = 'ai-generation:' || p_generation_id and l.entry_type = 'usage' and l.credits_delta < 0;
  if not found then raise exception 'Committed AI generation usage was not found' using errcode = 'P0002'; end if;
  select * into v_link from public.ai_credit_reservation_entitlement_links l where l.tenant_id = p_tenant_id and l.generation_id = p_generation_id;
  if not found then raise exception 'AI generation entitlement audit link is missing' using errcode = 'P0002'; end if;
  select * into v_existing from public.ai_credit_ledger l where l.tenant_id = p_tenant_id and l.idempotency_key = p_idempotency_key;
  if found then
    if v_existing.entry_type <> 'refund' or v_existing.reference_id is distinct from p_generation_id
      or v_existing.bucket is distinct from v_original.bucket or v_existing.credits_delta <> abs(v_original.credits_delta)
      or v_existing.reason is distinct from p_reason or v_existing.actor_id is distinct from p_actor_id then
      raise exception 'AI refund idempotency conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('allowed', true, 'duplicate', true, 'status', 'refunded', 'entry', to_jsonb(v_existing));
  end if;
  if exists (select 1 from public.ai_credit_ledger l where l.tenant_id = p_tenant_id and l.entry_type = 'refund' and l.reference_id = p_generation_id) then
    raise exception 'AI generation has already been refunded' using errcode = '23505';
  end if;
  insert into public.ai_credit_ledger (tenant_id, entry_type, bucket, credits_delta, month, idempotency_key, reference_id, reason, actor_id, expires_at)
  values (p_tenant_id, 'refund', v_original.bucket, abs(v_original.credits_delta), v_original.month, p_idempotency_key, p_generation_id, btrim(p_reason), p_actor_id, v_original.expires_at)
  returning * into v_entry;
  insert into public.ai_credit_reservation_audit_events (tenant_id, generation_id, reservation_id, snapshot_id, event_type, actor_id)
  values (p_tenant_id, p_generation_id, v_link.reservation_id, v_link.snapshot_id, 'refunded', p_actor_id)
  on conflict (tenant_id, generation_id, event_type) do nothing;
  return jsonb_build_object('allowed', true, 'duplicate', false, 'status', 'refunded', 'entry', to_jsonb(v_entry));
end;
$$;

revoke all on function public.recruitos_ai_credit_refund(uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.recruitos_ai_credit_refund(uuid,text,text,text,text) to service_role;
comment on function public.recruitos_ai_credit_refund(uuid,text,text,text,text) is
  'Idempotent tenant-scoped AI credit refund; requires the currently active workspace owner membership and owner snapshot.';

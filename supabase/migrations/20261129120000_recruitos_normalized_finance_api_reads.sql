-- Replace finance list/detail RPCs after the normalized invoice and follow-up registry exists.
create or replace function public.recruitos_list_finance_workspace_registry(
  p_tenant_id uuid,p_view text,p_query text,p_status text,p_client_id text,p_invoice_id text,
  p_agreement_id text,p_candidate_id text,p_owner_id text,p_owner text,p_date_from date,p_date_to date,
  p_follow_up_from date,p_follow_up_to date,p_limit integer,p_offset integer
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_workspace_updated_at timestamptz;
  v_state_updated_at timestamptz;
  v_total bigint;
  v_rows jsonb;
begin
  if coalesce(auth.role(),'')<>'service_role' then
    raise exception using errcode='42501',message='RecruitOS finance registry RPC is service-role only.';
  end if;
  if p_tenant_id is null or p_view is null or p_view not in ('invoices','collections')
    or coalesce(char_length(btrim(p_query)),0)>120
    or coalesce(char_length(p_client_id),0)>128 or coalesce(char_length(p_invoice_id),0)>128
    or coalesce(char_length(p_agreement_id),0)>128 or coalesce(char_length(p_candidate_id),0)>128
    or coalesce(char_length(p_owner_id),0)>128 or coalesce(char_length(p_owner),0)>128
    or (p_date_from is not null and p_date_to is not null and p_date_from>p_date_to)
    or (p_follow_up_from is not null and p_follow_up_to is not null and p_follow_up_from>p_follow_up_to)
    or (p_view='invoices' and p_status is not null and p_status not in ('Draft','Pending Approval','Approved','Sent','Partially Paid','Overdue','Paid','Credited'))
    or (p_view='collections' and p_status is not null and p_status not in ('Pending','Partial','Collected','Overdue','Voided'))
    or (p_view='invoices' and (p_owner_id is not null or p_owner is not null or p_follow_up_from is not null or p_follow_up_to is not null))
    or (p_view='collections' and (p_agreement_id is not null or p_candidate_id is not null))
    or p_limit is null or p_limit<1 or p_limit>50 or p_offset is null or p_offset<0 or p_offset>500000 then
    raise exception using errcode='22023',message='Invalid finance registry query.';
  end if;
  perform 1 from public.agencies where id=p_tenant_id for share;
  if not found then raise exception using errcode='P0002',message='Workspace not found.'; end if;
  select updated_at into v_workspace_updated_at from public.workspace_stores
  where tenant_id=p_tenant_id and store_key='workspace' for share;
  if not found then
    return jsonb_build_object('projection_ready',false,'rows','[]'::jsonb,'total',0);
  end if;
  select workspace_updated_at into v_state_updated_at from public.recruitos_finance_registry_state
  where tenant_id=p_tenant_id for share;
  if not found or v_workspace_updated_at is distinct from v_state_updated_at then
    return jsonb_build_object('projection_ready',false,'rows','[]'::jsonb,'total',0);
  end if;

  if p_view='invoices' then
    with filtered as materialized (
      select i.*,
        coalesce((select sum(case when n.kind='Debit' then n.amount_minor else -n.amount_minor end)
          from public.invoice_adjustments n where n.tenant_id=i.tenant_id and n.invoice_id=i.invoice_id
            and n.status='Issued' and n.archived_at is null),0)::bigint as adjustment_minor,
        coalesce((select sum(a.amount_minor) from public.payment_allocations a
          join public.payments p on p.tenant_id=a.tenant_id and p.payment_id=a.payment_id and p.status='Recorded'
          where a.tenant_id=i.tenant_id and a.invoice_id=i.invoice_id),0)::bigint as allocated_minor
      from public.invoices i
      where i.tenant_id=p_tenant_id and i.archived_at is null
        and (p_status is null or i.status=p_status)
        and (p_client_id is null or i.client_id=p_client_id)
        and (p_invoice_id is null or i.invoice_id=p_invoice_id or i.invoice_number=p_invoice_id)
        and (p_agreement_id is null or i.agreement_id=p_agreement_id)
        and (p_candidate_id is null or exists(select 1 from public.invoice_items li
          where li.tenant_id=i.tenant_id and li.invoice_id=i.invoice_id and li.candidate_id=p_candidate_id and li.archived_at is null))
        and (p_date_from is null or i.issue_date>=p_date_from)
        and (p_date_to is null or i.issue_date<=p_date_to)
        and (coalesce(btrim(p_query),'')='' or
          to_tsvector('simple'::regconfig,concat_ws(' ',i.invoice_number,i.invoice_id,i.client_id,i.client_name_snapshot,i.agreement_id))
            @@ plainto_tsquery('simple'::regconfig,btrim(p_query))
          or exists(select 1 from public.invoice_items li where li.tenant_id=i.tenant_id and li.invoice_id=i.invoice_id
            and li.archived_at is null and to_tsvector('simple'::regconfig,concat_ws(' ',li.candidate_id,li.description))
              @@ plainto_tsquery('simple'::regconfig,btrim(p_query))))
    ), page as (
      select *,greatest(0,total_minor+adjustment_minor-allocated_minor)::bigint as balance_minor,
        (select count(*)::integer from public.invoice_items li where li.tenant_id=f.tenant_id and li.invoice_id=f.invoice_id and li.archived_at is null) as line_count,
        (select count(*)::integer from public.invoice_adjustments n where n.tenant_id=f.tenant_id and n.invoice_id=f.invoice_id and n.archived_at is null) as adjustment_count
      from filtered f order by issue_date desc nulls last,updated_at desc,invoice_id asc
      limit p_limit offset p_offset
    ), totals as (select count(*)::bigint as total from filtered)
    select totals.total,coalesce(jsonb_agg(jsonb_build_object(
      'id',page.invoice_id,'invoice',page.invoice_number,'clientId',page.client_id,
      'agreementId',page.agreement_id,'issued',page.issue_date::text,'dueDate',page.due_date::text,'currency',page.currency,
      'subtotal',round(page.subtotal_minor::numeric/100,2),'tax',round(page.tax_minor::numeric/100,2),
      'tds',round(page.tds_minor::numeric/100,2),'amount',round(page.total_minor::numeric/100,2),
      'total',round(page.total_minor::numeric/100,2),'balance',round(page.balance_minor::numeric/100,2),
      'creditBalance',round(greatest(0,-(page.total_minor+page.adjustment_minor))::numeric/100,2),
      'status',page.status,'lineItemCount',page.line_count,'adjustmentCount',page.adjustment_count,
      'candidateIds',coalesce((select jsonb_agg(li.candidate_id order by li.candidate_id) from public.invoice_items li
        where li.tenant_id=page.tenant_id and li.invoice_id=page.invoice_id and li.archived_at is null),'[]'::jsonb),
      'createdAt',page.created_at,'updatedAt',page.updated_at
    ) order by page.issue_date desc nulls last,page.updated_at desc,page.invoice_id asc)
      filter(where page.invoice_id is not null),'[]'::jsonb)
    into v_total,v_rows from totals left join page on true group by totals.total;
  else
    with filtered as materialized (
      select p.*,
        f.owner_id,f.owner_name_snapshot,f.follow_up_date,f.follow_up_note,f.outcome,f.next_follow_up_at,
        coalesce(f.collection_status,case when p.status='Voided' then 'Voided' else 'Collected' end) as public_status,
        (select count(*)::integer from public.payment_allocations a where a.tenant_id=p.tenant_id and a.payment_id=p.payment_id) as allocation_count,
        (select min(i.due_date) from public.payment_allocations a join public.invoices i
          on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
          where a.tenant_id=p.tenant_id and a.payment_id=p.payment_id and i.archived_at is null) as invoice_due_date
      from public.payments p
      left join public.collection_followups f on f.tenant_id=p.tenant_id and f.payment_id=p.payment_id and f.archived_at is null
      where p.tenant_id=p_tenant_id
        and (p_status is null or coalesce(f.collection_status,case when p.status='Voided' then 'Voided' else 'Collected' end)=p_status)
        and (p_client_id is null or p.client_id=p_client_id)
        and (p_invoice_id is null or exists(select 1 from public.payment_allocations a
          join public.invoices i on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
          where a.tenant_id=p.tenant_id and a.payment_id=p.payment_id
            and (a.invoice_id=p_invoice_id or i.invoice_number=p_invoice_id)))
        and (p_owner_id is null or f.owner_id=p_owner_id)
        and (p_owner is null or lower(coalesce(f.owner_name_snapshot,''))=lower(p_owner))
        and (p_date_from is null or coalesce((select min(i.due_date) from public.payment_allocations a
          join public.invoices i on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
          where a.tenant_id=p.tenant_id and a.payment_id=p.payment_id),p.received_on)>=p_date_from)
        and (p_date_to is null or coalesce((select min(i.due_date) from public.payment_allocations a
          join public.invoices i on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
          where a.tenant_id=p.tenant_id and a.payment_id=p.payment_id),p.received_on)<=p_date_to)
        and (p_follow_up_from is null or f.follow_up_date>=p_follow_up_from)
        and (p_follow_up_to is null or f.follow_up_date<=p_follow_up_to)
        and (coalesce(btrim(p_query),'')='' or
          to_tsvector('simple'::regconfig,concat_ws(' ',p.payment_id,p.payment_reference,p.client_id,p.payment_method))
            @@ plainto_tsquery('simple'::regconfig,btrim(p_query))
          or exists(select 1 from public.payment_allocations a join public.invoices i
            on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
            where a.tenant_id=p.tenant_id and a.payment_id=p.payment_id
              and to_tsvector('simple'::regconfig,i.invoice_number) @@ plainto_tsquery('simple'::regconfig,btrim(p_query))))
    ), page as (
      select * from filtered order by follow_up_date asc nulls last,invoice_due_date asc nulls last,
        received_on desc,updated_at desc,payment_id asc limit p_limit offset p_offset
    ), totals as (select count(*)::bigint as total from filtered)
    select totals.total,coalesce(jsonb_agg(jsonb_build_object(
      'id',page.payment_id,'invoiceId',case when page.allocation_count=1 then (select a.invoice_id from public.payment_allocations a
        where a.tenant_id=page.tenant_id and a.payment_id=page.payment_id limit 1) else null end,
      'invoice',case when page.allocation_count=1 then (select i.invoice_number from public.payment_allocations a
        join public.invoices i on i.tenant_id=a.tenant_id and i.invoice_id=a.invoice_id
        where a.tenant_id=page.tenant_id and a.payment_id=page.payment_id limit 1) else null end,
      'clientId',page.client_id,'paymentReference',page.payment_reference,
      'received',round(page.amount_minor::numeric/100,2),'currency',page.currency,'paymentMethod',page.payment_method,
      'status',page.public_status,'receivedAt',page.received_on::text,'dueDate',page.invoice_due_date::text,
      'followUpOwnerId',page.owner_id,'followUpDate',page.follow_up_date::text,
      'createdAt',page.created_at,'updatedAt',page.updated_at
    ) order by page.follow_up_date asc nulls last,page.invoice_due_date asc nulls last,page.received_on desc,page.updated_at desc,page.payment_id asc)
      filter(where page.payment_id is not null),'[]'::jsonb)
    into v_total,v_rows from totals left join page on true group by totals.total;
  end if;
  return jsonb_build_object('projection_ready',true,'rows',coalesce(v_rows,'[]'::jsonb),'total',coalesce(v_total,0));
end;
$function$;

create or replace function public.recruitos_get_finance_workspace_record(p_tenant_id uuid,p_view text,p_record_id text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_workspace_updated_at timestamptz;
  v_state_updated_at timestamptz;
  v_record jsonb;
  v_invoice public.invoices%rowtype;
  v_payment public.payments%rowtype;
  v_adjustment_minor bigint;
  v_allocated_minor bigint;
  v_credit_balance_minor bigint;
  v_line_count integer;
  v_adjustment_count integer;
  v_allocation_count integer;
  v_followup public.collection_followups%rowtype;
begin
  if coalesce(auth.role(),'')<>'service_role' then
    raise exception using errcode='42501',message='RecruitOS finance detail RPC is service-role only.';
  end if;
  if p_tenant_id is null or p_view is null or p_view not in ('invoices','collections') or p_record_id is null
    or char_length(p_record_id) not between 1 and 128 or p_record_id<>btrim(p_record_id)
    or p_record_id ~ '[[:cntrl:]]' or position('/' in p_record_id)>0 or position(chr(92) in p_record_id)>0 then
    raise exception using errcode='22023',message='Finance detail query is invalid.';
  end if;
  perform 1 from public.agencies where id=p_tenant_id for share;
  if not found then raise exception using errcode='P0002',message='Finance detail tenant does not exist.'; end if;
  select updated_at into v_workspace_updated_at from public.workspace_stores
  where tenant_id=p_tenant_id and store_key='workspace' for share;
  if not found then return jsonb_build_object('projection_ready',false,'record',null); end if;
  select workspace_updated_at into v_state_updated_at from public.recruitos_finance_registry_state
  where tenant_id=p_tenant_id for share;
  if not found or v_workspace_updated_at is distinct from v_state_updated_at then
    return jsonb_build_object('projection_ready',false,'record',null);
  end if;
  if p_view='invoices' then
    select * into v_invoice from public.invoices where tenant_id=p_tenant_id and invoice_id=p_record_id and archived_at is null;
    if not found then return jsonb_build_object('projection_ready',true,'record',null); end if;
    select coalesce(sum(case when kind='Debit' then amount_minor else -amount_minor end),0)::bigint
      into v_adjustment_minor from public.invoice_adjustments
      where tenant_id=p_tenant_id and invoice_id=p_record_id and status='Issued' and archived_at is null;
    v_credit_balance_minor := greatest(0,-(v_invoice.total_minor+v_adjustment_minor));
    select coalesce(sum(a.amount_minor),0)::bigint into v_allocated_minor
      from public.payment_allocations a join public.payments p on p.tenant_id=a.tenant_id and p.payment_id=a.payment_id
      where a.tenant_id=p_tenant_id and a.invoice_id=p_record_id and p.status='Recorded';
    select count(*)::integer into v_line_count from public.invoice_items where tenant_id=p_tenant_id and invoice_id=p_record_id and archived_at is null;
    select count(*)::integer into v_adjustment_count from public.invoice_adjustments where tenant_id=p_tenant_id and invoice_id=p_record_id and archived_at is null;
    v_record:=jsonb_build_object(
      'id',v_invoice.invoice_id,'invoice',v_invoice.invoice_number,'clientId',v_invoice.client_id,'agreementId',v_invoice.agreement_id,
      'issued',v_invoice.issue_date::text,'dueDate',v_invoice.due_date::text,'currency',v_invoice.currency,
      'subtotal',round(v_invoice.subtotal_minor::numeric/100,2),'tax',round(v_invoice.tax_minor::numeric/100,2),
      'tds',round(v_invoice.tds_minor::numeric/100,2),'total',round(v_invoice.total_minor::numeric/100,2),
      'balance',round(greatest(0,v_invoice.total_minor+v_adjustment_minor-v_allocated_minor)::numeric/100,2),
      'creditBalance',round(v_credit_balance_minor::numeric/100,2),
      'status',v_invoice.status,'lineItemCount',v_line_count,'adjustmentCount',v_adjustment_count,
      'createdAt',v_invoice.created_at,'updatedAt',v_invoice.updated_at
    );
  else
    select * into v_payment from public.payments where tenant_id=p_tenant_id and payment_id=p_record_id;
    if not found then return jsonb_build_object('projection_ready',true,'record',null); end if;
    select count(*)::integer into v_allocation_count from public.payment_allocations where tenant_id=p_tenant_id and payment_id=p_record_id;
    select * into v_followup from public.collection_followups where tenant_id=p_tenant_id and payment_id=p_record_id and archived_at is null;
    v_record:=jsonb_build_object(
      'id',v_payment.payment_id,
      'invoiceId',case when v_allocation_count=1 then (select invoice_id from public.payment_allocations where tenant_id=p_tenant_id and payment_id=p_record_id limit 1) else null end,
      'clientId',v_payment.client_id,'paymentReference',v_payment.payment_reference,
      'received',round(v_payment.amount_minor::numeric/100,2),'currency',v_payment.currency,'paymentMethod',v_payment.payment_method,
      'status',case when v_payment.status='Voided' then 'Voided' else coalesce(v_followup.collection_status,'Collected') end,
      'receivedAt',v_payment.received_on::text,'followUpOwnerId',v_followup.owner_id,'followUpDate',v_followup.follow_up_date::text,
      'createdAt',v_payment.created_at,'updatedAt',v_payment.updated_at
    );
  end if;
  return jsonb_build_object('projection_ready',true,'record',v_record);
end;
$function$;

revoke all on function public.recruitos_list_finance_workspace_registry(uuid,text,text,text,text,text,text,text,text,text,date,date,date,date,integer,integer)
  from public,anon,authenticated,service_role;
grant execute on function public.recruitos_list_finance_workspace_registry(uuid,text,text,text,text,text,text,text,text,text,date,date,date,date,integer,integer)
  to service_role;
revoke all on function public.recruitos_get_finance_workspace_record(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.recruitos_get_finance_workspace_record(uuid,text,text) to service_role;

comment on function public.recruitos_list_finance_workspace_registry(uuid,text,text,text,text,text,text,text,text,text,date,date,date,date,integer,integer) is 'Tenant-scoped paginated finance read from normalized invoices, invoice items, adjustments, payments and collection follow-ups.';
comment on function public.recruitos_get_finance_workspace_record(uuid,text,text) is 'Returns one exact tenant-scoped normalized invoice or payment/collection detail projection.';
 then
    raise exception using errcode = '22023', message = 'A finance amount is invalid.';
  end if;
  v_amount := p_value::numeric;
  if v_amount < 0 or (not p_allow_zero and v_amount = 0)
    or v_amount > 99999999999999.99 then
    raise exception using errcode = '22023', message = 'A finance amount is outside the supported range.';
  end if;
  return round(v_amount * 100)::bigint;
end;
$function$;


-- Database-level defense in depth for candidate consent and post-submission source/vendor ownership.
do $$ begin
  if to_regclass('public.candidates') is null or to_regclass('public.submissions') is null then
    raise exception 'Apply the candidate registry and candidate submission migrations before candidate guardrails.';
  end if;
end $$;

create or replace function public.recruitos_guard_candidate_consent_and_ownership()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if new.consent_status <> 'Not captured' or new.consent_date is not null or new.consent_withdrawn_at is not null then
      raise exception 'New candidate consent must start as not captured; use the server-mediated evidence workflow' using errcode = '55000';
    end if;
    return new;
  end if;
  if new.consent_date is distinct from old.consent_date then
    raise exception 'Candidate consent evidence date is immutable outside the evidence workflow' using errcode = '55000';
  end if;
  if old.consent_status = 'Withdrawn' and new.consent_status <> 'Withdrawn' then
    raise exception 'Withdrawn candidate consent cannot be re-enabled without new verified evidence' using errcode = '55000';
  end if;
  if old.consent_status = 'Not captured' and new.consent_status = 'Captured' then
    raise exception 'Candidate consent cannot be self-asserted as captured' using errcode = '55000';
  end if;
  if old.consent_status = 'Captured' and new.consent_status = 'Not captured' then
    raise exception 'Captured candidate consent cannot be cleared through a profile update' using errcode = '55000';
  end if;
  if new.consent_status = 'Withdrawn' and old.consent_status <> 'Withdrawn'
     and new.consent_withdrawn_at is null then
    raise exception 'Candidate consent withdrawal requires a server timestamp' using errcode = '22023';
  end if;
  if old.consent_status = 'Withdrawn' and old.consent_withdrawn_at is not null
     and new.consent_withdrawn_at is distinct from old.consent_withdrawn_at then
    raise exception 'Candidate consent withdrawal timestamp is immutable' using errcode = '55000';
  end if;
  if (new.source is distinct from old.source or new.vendor_id is distinct from old.vendor_id)
     and exists (
       select 1 from public.submissions s
       where s.tenant_id = old.tenant_id and s.candidate_record_id = old.candidate_record_id
     ) then
    raise exception 'Candidate source/vendor ownership is immutable after a requirement submission' using errcode = '55000';
  end if;
  return new;
end;
$$;

drop trigger if exists candidates_consent_ownership_guard on public.candidates;
create trigger candidates_consent_ownership_guard
before insert or update on public.candidates
for each row execute function public.recruitos_guard_candidate_consent_and_ownership();

revoke all on function public.recruitos_guard_candidate_consent_and_ownership() from public, anon, authenticated, service_role;
comment on function public.recruitos_guard_candidate_consent_and_ownership() is 'Enforces one-way candidate consent withdrawal and freezes source/vendor attribution after first submission.';

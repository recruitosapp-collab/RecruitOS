-- Tighten the capture method invariant for the consent event ledger.
-- Kept separate so an already-applied base ledger migration can be hardened safely.
alter table public.candidate_consent_events
  add constraint candidate_consent_events_capture_method_required
  check (action <> 'captured' or method is not null);

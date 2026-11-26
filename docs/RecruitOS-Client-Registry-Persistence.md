# RecruitOS Client CRM relational persistence

## Scope
This increment adds a tenant-scoped relational write-side projection for the existing Clients and Leads & CRM workspace register. Workspace JSON remains the compatibility read model. No browser direct database access or production migration is introduced.

## Tables
- clients: company profile, client code, primary contact snapshot, owner/source/status/follow-up and server audit attribution.
- client_contacts: primary and additional contact projections. Additional contacts are retained and deactivated rather than deleted; a deactivated contact ID cannot be reused for different contact facts.
- client_activities: append-only activity history with actor and occurrence time.
- client_events: append-only server-attributed client profile/lifecycle changes.

All tables use tenant-aware keys and foreign keys, RLS is enabled, and direct table access is revoked. Client ID and assigned client code are immutable. A client is retained and marked Inactive rather than deleted.

## Atomic persistence
The Node workspace handler validates and server-stamps client records. When the client register changes, or when collections/bank statements change, it calls the service-role-only recruitos_record_client_registry RPC. The RPC locks the tenant and workspace row, checks the expected snapshot, projects all clients/contacts/activities, validates invoice/payment client references, and then either writes the workspace snapshot or calls recruitos_record_collection_finance in the same PostgreSQL transaction.

A missing RPC/schema or concurrent workspace change fails closed. There is no fallback to a non-atomic cloud JSON write for these changes.

## Legacy behavior
No migration-time backfill occurs. The first subsequent client, collection or bank-statement mutation projects the complete client register. Historical activities without a verifiable actor are attributed to legacy-import. Missing invoice client IDs are not guessed; they remain a preflight warning requiring manual mapping. Historical invoice company-name snapshot differences are warnings, not blockers, because issued invoices preserve the legal name at issue time. Existing payments with unresolved client IDs block foreign-key validation.

## Read cutover
Client list/detail reads still come from workspace JSON. The relational tables are a write-side projection only. Server-side paginated client reads, relational contact/activity APIs, and invoice/payment foreign-key cutover remain separate release gates.

## Verification and safety
Run client_registry_preflight.sql before applying the migration and client_registry_postflight.sql after applying it in a disposable non-production PostgreSQL project. The payment-to-client FK is initially NOT VALID and must only be validated after all historical references are reconciled. No production/shared database was accessed or modified. CI is intentionally deferred; no workflow run is used as a progress proxy.

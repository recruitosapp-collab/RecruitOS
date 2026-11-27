# RecruitOS build-phase configuration snapshot

**Read-only inventory date:** 2026-11-27  
**Repository:** recruitosapp-collab/RecruitOS  
**Purpose:** Preserve a minimal configuration/test-data baseline while the product remains in build phase. This is not a customer-data backup and is not a restore source.

## Owner confirmation

The owner confirmed that RecruitOS has no client/customer production data. Heavyweight customer-data export/restore work is therefore not a cutover prerequisite at this stage. Do not copy any Preview tenant payload into a production tenant. Do not initialize empty production stores over existing data.

## Read-only Supabase inventory

Connected project: RecruitOS, Mumbai (ap-south-1), PostgreSQL 17.12.

| Item | Observed count |
|---|---:|
| Agencies/tenant rows | 2 |
| Workspace-store rows | 7 |
| Role-store rows | 2 |
| Role entries | 18 total (9 per role store) |
| User entries | 0 |
| Membership rows | 0 |
| Durable session rows | 0 |
| Session-store array entries | 0 |
| AI credit ledger entries | 0 |
| Private Storage objects | 0 |
| RecruitOS private document buckets | 1 |
| Applied Supabase migrations | 10 |
| Disposable Supabase branches | 0 |

The settings store is an object with a single top-level billing key. The billing object has planId and subscription keys. Values are deliberately not copied into this repository. The workspace store is an object; no candidate/customer records were exported or inspected.

The role stores contain 9 entries each. No user records or active memberships were found in the quick inventory.

## Preservation and safety boundary

- This document preserves only non-secret key names and aggregate counts.
- No tenant UUIDs, user identifiers, emails, phone numbers, subscription values, API keys, or document contents are included.
- No encrypted customer-data archive was created because the owner confirmed there is no customer production dataset and the actual Render tenant binding remains unverified.
- No Preview tenant was selected or copied.
- No Supabase migration, write, restore, or production cutover was performed.
- The single private bucket had zero objects at the time of the read-only query; Render filesystem/private disk contents were not inspected.
- This snapshot is informational only. Re-run the small read-only inventory if test configuration changes materially.

## Next priority

Continue Cloudflare Worker-native route parity, AI/billing APIs, isolated staging tests and release gates. Revisit encrypted customer-data export/restore only when actual customer data or a production cutover requires it.

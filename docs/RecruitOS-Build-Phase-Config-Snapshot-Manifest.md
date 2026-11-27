# RecruitOS build-phase configuration snapshot manifest

Read-only inventory refreshed 28 November 2026 from the connected RecruitOS Supabase project. This is a small configuration/integrity snapshot, not a restorable database backup. The owner confirms RecruitOS is still in build phase and has no client/customer production data.

No agency UUIDs, user records, platform-admin identities, settings values, secret values, private document bytes or Preview-to-production data were copied. Tenant identifiers are represented only by SHA-256 fingerprints.

## Essential inventory

| Item | Count / state |
| --- | ---: |
| Agencies | 2 |
| Workspace stores | 7 |
| Supabase Auth users | 0 |\n| Supabase Auth identities | 0 |\n| Workspace memberships | 0 |
| Durable sessions | 0 |
| AI credit ledger entries | 0 |
| Platform admin allowlist entries | 1 (identity not read) |
| Platform admin audit events | 0 |
| Embedded user records in workspace stores | 0 |
| Document references in workspace stores | 0 |
| Objects in private Storage bucket | 0 |
| New subscription/plan/Cashfree/entitlement/DPDP tables from pending PR migrations | 0 present |
| Applied Supabase migrations | 10 |
| Latest applied migration | `20261125063811` |

The private bucket is `recruitos-private-documents`, `public=false`, 15,728,640-byte limit, allowed MIME type `application/octet-stream`. Its object count is zero. No Supabase Auth user/identity, workspace user/test-user row or document file was found in the inspected tables/bucket.

## Small role configuration snapshot

Both tenant role stores have the same 2,906-byte payload and SHA-256 digest. The payload contains nine built-in roles; no custom role or user assignment was copied.

| Role ID | Display name | Team management | Editable | Modules |
| --- | --- | ---: | ---: | --- |
| `owner` | Agency Owner | Yes | Yes | Dashboard, Leads & CRM, Agreements, Requirements, Candidates, Interviews, Placements, Invoices, Documents, Collections, Recruiters, Vendors, Reports, AI Assistant, Settings |
| `super-admin` | Super Admin | Yes | Yes | Dashboard, Leads & CRM, Agreements, Requirements, Candidates, Interviews, Placements, Invoices, Documents, Collections, Recruiters, Vendors, Reports, AI Assistant, Settings |
| `business-development-manager` | Business Development Manager | No | Yes | Dashboard, Leads & CRM, Agreements, Reports |
| `account-manager` | Account Manager | No | Yes | Dashboard, Leads & CRM, Agreements, Requirements, Candidates, Interviews, Placements, Invoices, Documents |
| `recruitment-manager` | Recruitment Manager | Yes | Yes | Dashboard, Leads & CRM, Requirements, Candidates, Interviews, Placements, Documents, Recruiters, Reports |
| `recruiter` | Recruiter | No | Yes | Dashboard, Leads & CRM, Requirements, Candidates, Interviews, Placements, Documents |
| `finance-manager` | Finance Manager | No | Yes | Dashboard, Leads & CRM, Agreements, Invoices, Documents, Collections, Reports |
| `operations-executive` | Operations Executive | No | Yes | Dashboard, Leads & CRM, Requirements, Candidates, Interviews, Placements, Invoices, Documents, Collections, Vendors |
| `viewer` | Viewer | No | No | Dashboard, Leads & CRM, Agreements, Requirements, Candidates, Interviews, Placements, Invoices, Documents, Collections, Recruiters, Vendors, Reports, AI Assistant |

All nine entries are marked built-in. The two tenant role payloads are byte-identical; this does not identify either tenant as production.

The only top-level key in the populated settings payload is `billing` (JSON object). Its value was not read or copied because it may contain commercial/entitlement configuration. The populated tenant's users store and workspace store are empty JSON values; the other tenant's sessions store is also an empty JSON array.

## Per-tenant store fingerprints

| Tenant fingerprint | Store | Items | Bytes | SHA-256 |
| --- | --- | ---: | ---: | --- |
| `2691318abcbec94c` | roles | 9 | 2,906 | `edd682c12e2777f771f4c332a2cff1c6f588bae9a0ece7f3c5d8e1528bf03f27` |
| `2691318abcbec94c` | sessions | 0 | 2 | `4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945` |
| `a96e7d2f0473a61f` | audit-events | 0 | 2 | `4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945` |
| `a96e7d2f0473a61f` | roles | 9 | 2,906 | `edd682c12e2777f771f4c332a2cff1c6f588bae9a0ece7f3c5d8e1528bf03f27` |
| `a96e7d2f0473a61f` | settings | 1 | 419 | `bee7260e2fb236518b7f21bfd969d21a6bdc682fe88146fa9c0b2e4715c619cd` |
| `a96e7d2f0473a61f` | users | 0 | 2 | `4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945` |
| `a96e7d2f0473a61f` | workspace | 0 | 2 | `44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a` |

## Cutover implications

- This manifest preserves only built-in role configuration and integrity metadata; it is not an encrypted export or restore package.
- No heavyweight customer-data export/restore workflow was run.
- No tenant was classified as production or Preview; the two tenant fingerprints remain distinct.
- No Preview tenant data was copied into another tenant.
- Render's `RECRUITOS_TENANT_ID` and attached filesystem remain outside this read-only Supabase inventory and are not verified.
- Re-run this compact manifest before a later cutover; do not initialize or overwrite either tenant from the other.

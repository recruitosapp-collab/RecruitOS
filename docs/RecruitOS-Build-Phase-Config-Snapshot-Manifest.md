# RecruitOS build-phase configuration snapshot manifest

Read-only inventory captured 27 November 2026. This is a small integrity manifest, not a restorable data backup. No tenant payloads, user records, document bytes, secret values or Preview data were copied.

## Essential inventory

| Item | Count |
| --- | ---: |
| Agencies | 2 |
| Workspace stores | 7 |
| Active workspace memberships | 0 |
| Durable sessions | 0 |
| AI credit ledger entries | 0 |
| Platform admin allowlist entries | 1 |
| Platform admin audit events | 0 |
| Objects in recruitos-private-documents | 0 |

The users store is an empty JSON array for the populated tenant. No user/test-user records were found in the inventory. The workspace store is empty. No documents store or private Storage objects were found in the inspected bucket.

## Per-tenant configuration fingerprints

Tenant IDs are intentionally omitted. SHA-256 fingerprints distinguish the two agency rows without exposing their UUIDs.

| Tenant fingerprint | Store | Items | Bytes | SHA-256 |
| --- | --- | ---: | ---: | --- |
| 2691318abcbec94c | roles | 9 | 2,906 | edd682c12e2777f771f4c332a2cff1c6f588bae9a0ece7f3c5d8e1528bf03f27 |
| a96e7d2f0473a61f | audit-events | 0 | 2 | 4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945 |
| a96e7d2f0473a61f | roles | 9 | 2,906 | edd682c12e2777f771f4c332a2cff1c6f588bae9a0ece7f3c5d8e1528bf03f27 |
| a96e7d2f0473a61f | settings | 1 | 419 | bee7260e2fb236518b7f21bfd969d21a6bdc682fe88146fa9c0b2e4715c619cd |
| a96e7d2f0473a61f | users | 0 | 2 | 4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945 |
| a96e7d2f0473a61f | workspace | 0 | 2 | 44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a |

The settings payload was not read or copied. Only its byte length and SHA-256 digest were recorded. The identical roles checksums indicate the same role payload is present for both tenants; this does not establish which tenant is production.

## Cutover implications

- Owner confirms RecruitOS is still in build phase with no client/customer production data.
- No Preview tenant was selected as production or copied into another tenant.
- No heavyweight export/restore workflow was run.
- This manifest is not an encrypted backup and cannot restore configuration.
- The Render tenant binding and any attached Render filesystem remain unverified.
- Before any production cutover, re-run this read-only manifest and compare fingerprints; do not initialize or overwrite either tenant from the other.

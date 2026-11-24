import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))

test('vendor portal API scopes every vendor read and write to the authenticated tenant and vendor membership', async () => {
  const source = await readFile(join(root, 'server/index.js'), 'utf8')
  const start = source.indexOf("const vendorPortalRoute = url.pathname === '/api/vendor/portal'")
  const end = source.indexOf('const vendorApiParts =', start)
  assert.ok(start >= 0 && end > start, 'vendor portal routes must be registered')
  const routes = source.slice(start, end)
  assert.match(routes, /currentTenantId\(\)/)
  assert.match(source, /vendorRecord\.status !== 'Active'/)
  assert.match(source, /actor\.roleId !== 'vendor'/)
  const workspaceStart = source.indexOf("if (url.pathname === '/api/workspace' && request.method === 'PUT')")
  const workspaceEnd = source.indexOf("if (url.pathname === '/api/documents' && request.method === 'GET')", workspaceStart)
  const workspaceWrite = source.slice(workspaceStart, workspaceEnd)
  assert.match(workspaceWrite, /changedVendorRecords/)
  assert.match(workspaceWrite, /permissions\.canManageTeam/)
  assert.match(workspaceWrite, /platform_tenant_vendor_members/)
  assert.match(workspaceWrite, /recruitos_revoke_tenant_user_sessions/)
  assert.match(routes, /eq\('tenant_id', tenantId\)/)
  assert.match(routes, /eq\('vendor_partner_id', partner\.id\)/)
  assert.match(routes, /eq\('app_user_id', actor\.id\)/)
  assert.match(routes, /member\.status !== 'active'/)
  assert.match(routes, /member\.role_code === 'vendor_viewer'/)
  assert.match(routes, /item\.vendorShared === true/)
  assert.match(routes, /input\.consentConfirmed !== true/)
  assert.match(routes, /writePrivateFile\(cvDataUrl, privateDocumentsDirectory\)/)
  assert.match(routes, /readPrivateFile\(submission\.cv_file_key, privateDocumentsDirectory/)
  assert.match(routes, /deletePrivateFile\(cvFile\.privateFileKey, privateDocumentsDirectory\)/)
  assert.match(routes, /vendorSubmissionCvMatch/)
  assert.match(routes, /vendorSubmissionMessagesMatch/)
  assert.match(routes, /platform_tenant_vendor_submission_messages/)
  assert.match(routes, /vendorMember\.role_code === 'vendor_viewer'/)
  assert.match(routes, /candidate_email_digest: emailDigest/)
  assert.match(routes, /existingAgencyCandidate/)
  assert.match(routes, /already exists in the agency candidate records/)
  assert.match(routes, /error\.code === '23505' \? 409/)
  assert.match(routes, /publicUser\(actor\)\.permissions\.canManageTeam/)
  assert.match(routes, /member\.role_code !== 'vendor_owner'/)
  assert.match(routes, /vendorTeamRoute && request\.method === 'POST'/)
  assert.match(routes, /vendorTeamInvitationMatch && request\.method === 'DELETE'/)
  assert.match(routes, /createTenantNotification\(tenantId, vendorMember\.app_user_id/)
  assert.match(routes, /\.eq\('tenant_id', tenantId\)\.eq\('id', vendorSubmissionMatch\[1\]\)/)
})

test('vendor submission schema enforces tenant scope, consent, duplicate protection and service-role-only access', async () => {
  const migration = await readFile(join(root, 'supabase/migrations/20261121262000_recruitos_vendor_candidate_submissions.sql'), 'utf8')
  assert.match(migration, /foreign key \(tenant_id,vendor_partner_id\)[\s\S]*references public\.platform_tenant_vendor_partners\(tenant_id,id\)/)
  assert.match(migration, /candidate_email_digest text not null/)
  assert.match(migration, /unique index if not exists platform_tenant_vendor_submissions_candidate_requirement_uidx[\s\S]*tenant_id,requirement_id,candidate_email_digest/)
  assert.match(migration, /consent_confirmed boolean not null check \(consent_confirmed = true\)/)
  assert.match(migration, /alter table public\.platform_tenant_vendor_submissions enable row level security/)
  assert.match(migration, /revoke all on public\.platform_tenant_vendor_submissions from public,anon,authenticated/)
  assert.match(migration, /grant select,insert,update,delete on public\.platform_tenant_vendor_submissions to service_role/)
  const cvMigration = await readFile(join(root, 'supabase/migrations/20261121263000_recruitos_vendor_submission_cv_storage.sql'), 'utf8')
  assert.match(cvMigration, /cv_file_key uuid/)
  assert.match(cvMigration, /cv_file_size between 1 and 15728640/)
  const messagesMigration = await readFile(join(root, 'supabase/migrations/20261121264000_recruitos_vendor_submission_messages.sql'), 'utf8')
  assert.match(messagesMigration, /author_role text not null check \(author_role in \('agency','vendor'\)\)/)
  assert.match(messagesMigration, /revoke all on public\.platform_tenant_vendor_submission_messages from public,anon,authenticated/)
})

test('vendor portal UI does not render agency finance or unrestricted candidate workspace data', async () => {
  const [portal, app, requirements, review, workspace, team, messages] = await Promise.all([
    readFile(join(root, 'src/VendorPortal.jsx'), 'utf8'),
    readFile(join(root, 'src/App.jsx'), 'utf8'),
    readFile(join(root, 'src/Requirements.jsx'), 'utf8'),
    readFile(join(root, 'src/VendorSubmissions.jsx'), 'utf8'),
    readFile(join(root, 'src/WorkspaceModules.jsx'), 'utf8'),
    readFile(join(root, 'src/VendorTeamInvitations.jsx'), 'utf8'),
    readFile(join(root, 'src/VendorSubmissionMessages.jsx'), 'utf8'),
  ])
  assert.match(app, /user\.roleId === 'vendor' \|\| user\.vendorRecordId/)
  assert.match(app, /<VendorPortal \/>/)
  assert.match(portal, /\/api\/vendor\/portal/)
  assert.match(portal, /\/api\/vendor\/submissions/)
  assert.match(portal, /consentConfirmed/)
  assert.match(portal, /portal\.vendor\?\.memberRole === 'vendor_viewer'/)
  assert.match(portal, /type="file" accept=/)
  assert.match(portal, /downloadVendorCv\(item\.id/)
  assert.match(requirements, /vendorShared: false/)
  assert.match(requirements, /Share this requirement with empanelled vendors/)
  assert.match(review, /\/api\/vendor\/submissions/)
  assert.match(review, /method: 'PATCH'/)
  assert.match(workspace, /<VendorSubmissions \/>/)
  assert.match(portal, /<VendorTeamInvitations \/>/)
  assert.match(team, /\/api\/vendor\/team\/invitations/)
  assert.match(team, /vendor_viewer/)
  assert.match(team, /method: 'DELETE'/)
  assert.match(messages, /\/api\/vendor\/submissions\//)
  assert.match(portal, /<VendorSubmissionMessages submissionId=\{item\.id\} readOnly=/)
  assert.match(review, /<VendorSubmissionMessages submissionId=\{item\.id\} \/>/)
})

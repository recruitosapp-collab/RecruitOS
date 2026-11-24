import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const sourceRoot = fileURLToPath(new URL('../src/', import.meta.url))
const serverRoot = fileURLToPath(new URL('./', import.meta.url))

test('agency vendor invitation panel is connected to create, list and revoke API routes', async () => {
  const [panel, workspace, server] = await Promise.all([
    readFile(join(sourceRoot, 'VendorInvitations.jsx'), 'utf8'),
    readFile(join(sourceRoot, 'WorkspaceModules.jsx'), 'utf8'),
    readFile(join(serverRoot, 'index.js'), 'utf8'),
  ])

  assert.match(workspace, /import VendorInvitations from ['"]\.\/VendorInvitations['"]/)
  assert.match(workspace, /<VendorInvitations vendor=\{item\} \/>/)
  assert.match(panel, /fetch\('\/api\/vendors\/' \+ encodeURIComponent\(vendor\.id\) \+ '\/invitations'/)
  assert.match(panel, /method: 'POST'/)
  assert.match(panel, /fetch\('\/api\/vendor\/invitations\/' \+ encodeURIComponent\(invitation\.id\)/)
  assert.match(panel, /method: 'DELETE'/)
  assert.match(panel, /vendor_recruiter/)
  assert.match(panel, /vendor_owner/)
  assert.match(panel, /vendor_viewer/)
  assert.match(panel, /Copy acceptance link/)
  assert.match(server, /vendorApiRoute && request\.method === 'GET'/)
  assert.match(server, /vendorApiRoute && request\.method === 'POST'/)
  assert.match(server, /vendorInvitationRevokeRoute && request\.method === 'DELETE'/)
  assert.doesNotMatch(panel, /window\.prompt/)
})

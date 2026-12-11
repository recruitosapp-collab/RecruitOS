import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const [server, workerRoute, cloudStore, tenantStore] = await Promise.all([
  readFile(new URL('server/index.js', root), 'utf8'),
  readFile(new URL('worker-api/workspaceRoutes.js', root), 'utf8'),
  readFile(new URL('server/cloudStore.js', root), 'utf8'),
  readFile(new URL('worker-api/tenantStore.js', root), 'utf8'),
]);

test('Node and Worker workspace writes share the same placement projection helper', () => {
  assert.ok(server.includes("from './placementPersistence.js'"));
  assert.ok(workerRoute.includes("from '../server/placementPersistence.js'"));
  assert.ok(server.includes('toPlacementPersistenceRows({'));
  assert.ok(workerRoute.includes('toPlacementPersistenceRows({'));
});

test('cloud and Worker stores call the same tenant-scoped placement transaction RPC', () => {
  assert.ok(cloudStore.includes("supabase.rpc('recruitos_record_placement_workflow'"));
  assert.ok(tenantStore.includes("'/rest/v1/rpc/recruitos_record_placement_workflow'"));
  for (const key of ['p_placements','p_offer_documents','p_offer_document_events','p_guarantees','p_guarantee_events','p_deleted_placement_ids']) {
    assert.ok(cloudStore.includes(key));
    assert.ok(tenantStore.includes(key));
  }
});

test('placement writes fail closed rather than falling back to non-atomic workspace writes', () => {
  assert.ok(workerRoute.includes("code: 'PLACEMENT_PERSISTENCE_UNAVAILABLE'"));
  assert.ok(server.includes("code:'PLACEMENT_PERSISTENCE_UNAVAILABLE'"));
  assert.ok(workerRoute.includes('if (placementProjection.hasChanges)'));
  assert.ok(server.includes('if (placementProjection?.hasChanges)'));
});

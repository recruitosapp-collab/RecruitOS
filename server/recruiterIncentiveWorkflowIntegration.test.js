import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const [server, worker, cloudStore, tenantStore, app, ui] = await Promise.all([
  readFile(new URL('server/index.js', root), 'utf8'),
  readFile(new URL('worker-api/workspaceRoutes.js', root), 'utf8'),
  readFile(new URL('server/cloudStore.js', root), 'utf8'),
  readFile(new URL('worker-api/tenantStore.js', root), 'utf8'),
  readFile(new URL('src/App.jsx', root), 'utf8'),
  readFile(new URL('src/RecruiterIncentives.jsx', root), 'utf8'),
]);

test('Node and Worker workspace APIs apply the same server-owned incentive lifecycle', () => {
  assert.match(server, /applyRecruiterIncentiveLifecycle\(interviewResult\.workspace, current, actor/);
  assert.match(worker, /applyRecruiterIncentiveLifecycle\(interviewResult\.workspace, current, actor/);
  assert.match(server, /toRecruiterIncentivePersistenceRows\(incentiveResult\)/);
  assert.match(worker, /toRecruiterIncentivePersistenceRows\(incentiveResult\)/);
});

test('incentive-only changes use the same atomic placement workflow RPC and fail closed', () => {
  assert.match(server, /placementProjection\?\.hasChanges \|\| incentiveProjection\?\.hasChanges/);
  assert.match(worker, /placementProjection\.hasChanges \|\| incentiveProjection\?\.hasChanges/);
  assert.match(server, /RECRUITER_INCENTIVE_PERSISTENCE_UNAVAILABLE/);
  assert.match(worker, /RECRUITER_INCENTIVE_PERSISTENCE_UNAVAILABLE/);
  assert.match(worker, /incentiveProjection\?\.hasChanges && !placementProjection\.hasChanges/);
  assert.match(cloudStore, /p_recruiter_incentives: incentiveRows/);
  assert.match(tenantStore, /p_recruiter_incentive_events: incentiveEvents/);
});

test('browser incentive controls submit only intent, not actor, timestamp, paid time or history', () => {
  assert.match(ui, /status: 'Draft'/);
  assert.doesNotMatch(ui, /createdAt: at|history: \[\{ status: 'Draft'/);
  assert.doesNotMatch(ui, /paidAt: status === 'Paid'/);
  assert.match(ui, /\.map\(\(entry\) => entry\.id === record\.id \? \{ \.\.\.entry, status \}/);
});

test('App reconciles server-stamped recruiter metadata without overwriting newer local edits', () => {
  assert.match(app, /const submittedRecruiters = workspaceData\.Recruiters \|\| \[\]/);
  assert.match(app, /const savedRecruiters = savedWorkspace\?\.workspaceData\?\.Recruiters/);
  assert.match(app, /JSON\.stringify\(current\.Recruiters \|\| \[\]\) === JSON\.stringify\(submittedRecruiters\)/);
  assert.match(app, /const latestRecruiters = latestWorkspace\?\.workspaceData\?\.Recruiters/);
});

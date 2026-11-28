import test from 'node:test';
import assert from 'node:assert/strict';
import {
  listSubmissionsFromWorkspace,
  normalizeSubmissionRegistryPage,
  parseSubmissionListQuery,
} from './submissionRegistryQuery.js';

const nestedWorkspace = {
  candidates: [{
    id: 'candidate-1',
    name: 'Private Candidate',
    submissions: [{
      id: 'submission-1',
      requirementId: 'requirement-1',
      clientId: 'client-1',
      recruiterId: 'recruiter-1',
      vendorId: 'vendor-1',
      source: 'Direct',
      stage: 'Screening',
      submittedAt: '2026-11-20T10:00:00.000Z',
      updatedAt: '2026-11-21T10:00:00.000Z',
    }],
  }],
};

test('submission query validates stage, relationship filters and bounded pagination', () => {
  const parsed = parseSubmissionListQuery(new URLSearchParams(
    'status=Screening&clientId=client-1&requirementId=requirement-1&candidateId=candidate-1&recruiterId=recruiter-1&vendorId=vendor-1&page=2&pageSize=10',
  ));
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.value, {
    status: 'Screening', clientId: 'client-1', requirementId: 'requirement-1',
    candidateId: 'candidate-1', recruiterId: 'recruiter-1', vendorId: 'vendor-1',
    page: 2, pageSize: 10, offset: 10,
  });
});

test('submission query rejects unknown stages, oversized IDs and excessive offsets', () => {
  for (const query of [
    'status=Unknown',
    'clientId=' + 'x'.repeat(129),
    'page=10001&pageSize=50',
  ]) {
    assert.equal(parseSubmissionListQuery(new URLSearchParams(query)).ok, false, query);
  }
});

test('nested compatibility submissions are flattened with stable candidate IDs and bounded filters', () => {
  const query = parseSubmissionListQuery(new URLSearchParams('status=Screening&candidateId=candidate-1')).value;
  const page = listSubmissionsFromWorkspace(nestedWorkspace, query);
  assert.equal(page.total, 1);
  assert.equal(page.rows[0].id, 'submission-1');
  assert.equal(page.rows[0].candidateId, 'candidate-1');
  assert.equal(page.rows[0].candidateName, 'Private Candidate');
  assert.equal(page.rows[0].status, 'Screening');
});

test('top-level compatibility submissions take precedence and duplicate IDs fail closed', () => {
  const query = parseSubmissionListQuery(new URLSearchParams()).value;
  const topLevel = {
    submissions: [{
      id: 'submission-2', candidateId: 'candidate-2', requirementId: 'requirement-2',
      stage: 'Submitted', updatedAt: '2026-11-22T10:00:00.000Z',
    }],
    candidates: nestedWorkspace.candidates,
  };
  assert.equal(listSubmissionsFromWorkspace(topLevel, query).rows[0].id, 'submission-2');
  assert.throws(() => listSubmissionsFromWorkspace({
    submissions: [topLevel.submissions[0], topLevel.submissions[0]],
  }, query), /invalid or duplicate/);
});

test('RPC normalization accepts relational rows and omits compatibility markers from data', () => {
  const query = parseSubmissionListQuery(new URLSearchParams('page=2&pageSize=10')).value;
  const page = normalizeSubmissionRegistryPage({
    rows: [{
      id: 'submission-3', candidateId: 'candidate-3', requirementId: 'requirement-3',
      stage: 'Interview', status: 'Interview', source: 'Referral',
      pipelineHistory: [{ eventId: '00000000-0000-4000-8000-000000000001', fromStage: 'Submitted', toStage: 'Interview', action: 'stage_changed', occurredAt: '2026-11-23T10:00:00.000Z', notes: 'must-not-leak' }],
    }],
    total: 11,
    projection_ready: true,
  }, query);
  assert.equal(page.projectionReady, true);
  assert.equal(page.source, 'relational');
  assert.equal(page.page, 2);
  assert.equal(page.rows[0].candidateName, undefined);
  assert.equal(page.rows[0].pipelineHistory.length, 1);
  assert.equal(page.rows[0].pipelineHistory[0].toStage, 'Interview');
  assert.equal(page.rows[0].pipelineHistory[0].notes, undefined);
  assert.throws(() => normalizeSubmissionRegistryPage({
    rows: [{ id: 'submission-3', candidateId: 'candidate-3', requirementId: 'requirement-3', stage: 'Interview' }],
    total: 0,
    projection_ready: false,
  }, query), /invalid page|inconsistent compatibility marker/);
});

test('RPC normalization rejects missing metadata, invalid stages and duplicate IDs', () => {
  const query = parseSubmissionListQuery(new URLSearchParams()).value;
  assert.throws(() => normalizeSubmissionRegistryPage({ rows: [], total: 0 }, query), /invalid page/);
  assert.throws(() => normalizeSubmissionRegistryPage({
    rows: [{ id: 'submission-1', candidateId: 'candidate-1', requirementId: 'requirement-1', stage: 'Unknown' }],
    total: 1,
    projection_ready: true,
  }, query), /invalid submission row/);
  assert.throws(() => normalizeSubmissionRegistryPage({
    rows: [
      { id: 'submission-1', candidateId: 'candidate-1', requirementId: 'requirement-1', stage: 'Screening' },
      { id: 'submission-1', candidateId: 'candidate-1', requirementId: 'requirement-1', stage: 'Screening' },
    ],
    total: 2,
    projection_ready: true,
  }, query), /duplicate submission IDs/);
});

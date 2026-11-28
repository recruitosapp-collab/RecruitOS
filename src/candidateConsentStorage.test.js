import test from 'node:test';
import assert from 'node:assert/strict';
import { updateCandidateConsent } from './candidateConsentStorage.js';

test('candidate consent client posts same-origin authenticated requests without tenant selectors', async () => {
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, init) => {
    captured = { url: String(url), init };
    return new Response(JSON.stringify({ candidate: { id: 'candidate-1', consentStatus: 'Captured' }, interviews: [] }), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    const result = await updateCandidateConsent('candidate-1', 'capture', { consentDate: '2026-11-27', noticeVersion: 'privacy-v1' });
    assert.equal(result.candidate.id, 'candidate-1');
    assert.equal(captured.url, '/api/candidates/candidate-1/consent');
    assert.equal(captured.init.method, 'POST');
    assert.equal(captured.init.credentials, 'same-origin');
    assert.equal(JSON.parse(captured.init.body).action, 'capture');
    assert.equal(JSON.stringify(captured).includes('tenantId'), false);
  } finally { globalThis.fetch = originalFetch; }
});

test('candidate consent client rejects invalid identifiers and actions before network access', async () => {
  await assert.rejects(() => updateCandidateConsent('', 'capture'), /invalid/);
  await assert.rejects(() => updateCandidateConsent('candidate-1', 'erase'), /invalid/);
});

test('candidate consent client rejects malformed server responses', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ candidate: { id: 'other' }, interviews: [] }), { status: 200 });
  try { await assert.rejects(() => updateCandidateConsent('candidate-1', 'withdraw', { reason: 'Candidate requested withdrawal' }), /invalid candidate consent record/i); }
  finally { globalThis.fetch = originalFetch; }
});

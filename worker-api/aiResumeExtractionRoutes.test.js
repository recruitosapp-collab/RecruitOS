import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAiResumeExtractionRoute } from './aiGenerationRoutes.js';

const owner = {
  id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566',
  name: 'Owner',
  roleId: 'owner',
  isOwner: true,
  active: true,
};
const token = 'worker-session-token-abcdefghijklmnopqrstuvwxyz';
const fixedNow = Date.parse('2026-11-28T03:00:00.000Z');

function toDataUrl(value) {
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value, 'utf8');
  return 'data:text/plain;base64,' + bytes.toString('base64');
}

function request(body, {
  path = '/api/ai/extract-resume',
  method = 'POST',
  headers = {},
  contentType = 'application/json',
} = {}) {
  return new Request('https://recruitos.test' + path, {
    method,
    headers: {
      Cookie: 'recruitos_session=' + token,
      'Content-Type': contentType,
      ...headers,
    },
    body: method === 'GET' || body === undefined ? undefined : JSON.stringify(body),
  });
}

function harness({
  actor = owner,
  session = { userId: owner.id, expiresAt: fixedNow + 60_000 },
  roles = [{ id: 'owner', name: 'Agency Owner', modules: ['AI Assistant'], canEdit: true }],
} = {}) {
  const events = [];
  const stores = {
    async readStore(key) {
      events.push('read:' + key);
      if (key === 'users') return actor ? [actor] : [];
      if (key === 'roles') return roles;
      return null;
    },
  };
  const sessions = {
    async get(value) {
      events.push('session:get');
      assert.equal(value, token);
      return session;
    },
    async revoke() { events.push('session:revoke'); },
  };
  return { stores, sessions, events, now: () => fixedNow };
}

test('unmatched paths are not handled by Worker resume extraction', async () => {
  assert.equal(await handleAiResumeExtractionRoute(
    request({ fileName: 'resume.txt', dataUrl: toDataUrl('Hello') }, { path: '/api/ai/other' }),
    harness(),
  ), null);
});

test('extracts bounded UTF-8 TXT locally without storing or invoking external AI', async () => {
  const h = harness();
  const source = '  Rajesh Yadav\r\nSenior Recruiter\tIndia  ';
  const response = await handleAiResumeExtractionRoute(
    request({ fileName: 'resume.txt', dataUrl: toDataUrl(source) }),
    h,
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    text: 'Rajesh Yadav\nSenior Recruiter\tIndia',
    fileName: 'resume.txt',
    format: 'txt',
    warnings: [],
    extractedAt: new Date(fixedNow).toISOString(),
    stored: false,
    processing: 'local-worker-text-decoding',
  });
  assert.deepEqual(h.events, ['read:users', 'session:get', 'read:roles']);
});

test('accepts a UTF-8 BOM and normalizes line endings', async () => {
  const response = await handleAiResumeExtractionRoute(
    request({ fileName: 'resume.TXT', dataUrl: toDataUrl('\uFEFFFirst line\rSecond line') }),
    harness(),
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).text, 'First line\nSecond line');
});

test('rejects PDF and DOCX instead of pretending to extract them', async () => {
  for (const fileName of ['resume.pdf', 'resume.docx']) {
    const response = await handleAiResumeExtractionRoute(
      request({ fileName, dataUrl: toDataUrl('not a document') }),
      harness(),
    );
    assert.equal(response.status, 415);
    assert.equal((await response.json()).code, 'AI_RESUME_FORMAT_UNSUPPORTED');
  }
});

test('rejects path-like and control-character filenames', async () => {
  for (const fileName of ['../resume.txt', 'folder\\resume.txt', 'resume\n.txt']) {
    const response = await handleAiResumeExtractionRoute(
      request({ fileName, dataUrl: toDataUrl('Resume') }),
      harness(),
    );
    assert.equal(response.status, 415);
  }
});

test('rejects non-text data URLs and malformed base64', async () => {
  const wrongMime = await handleAiResumeExtractionRoute(
    request({ fileName: 'resume.txt', dataUrl: 'data:application/pdf;base64,SGVsbG8=' }),
    harness(),
  );
  assert.equal(wrongMime.status, 400);
  assert.equal((await wrongMime.json()).code, 'AI_RESUME_DATA_URL_INVALID');

  const malformed = await handleAiResumeExtractionRoute(
    request({ fileName: 'resume.txt', dataUrl: 'data:text/plain;base64,%%%=' }),
    harness(),
  );
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).code, 'AI_RESUME_DATA_INVALID');
});

test('rejects invalid UTF-8 and unsupported control characters', async () => {
  const invalidUtf8 = await handleAiResumeExtractionRoute(
    request({ fileName: 'resume.txt', dataUrl: toDataUrl(Buffer.from([0xff, 0xfe])) }),
    harness(),
  );
  assert.equal(invalidUtf8.status, 400);
  assert.equal((await invalidUtf8.json()).code, 'AI_RESUME_UTF8_INVALID');

  const control = await handleAiResumeExtractionRoute(
    request({ fileName: 'resume.txt', dataUrl: toDataUrl('A\u0000B') }),
    harness(),
  );
  assert.equal(control.status, 400);
  assert.equal((await control.json()).code, 'AI_RESUME_TEXT_INVALID');
});

test('rejects empty text and text beyond the 200 KB decoded limit', async () => {
  const empty = await handleAiResumeExtractionRoute(
    request({ fileName: 'resume.txt', dataUrl: toDataUrl('') }),
    harness(),
  );
  assert.equal(empty.status, 400);

  const tooLarge = await handleAiResumeExtractionRoute(
    request({ fileName: 'resume.txt', dataUrl: toDataUrl('x'.repeat(200_001)) }),
    harness(),
  );
  assert.equal(tooLarge.status, 413);
  assert.equal((await tooLarge.json()).code, 'AI_RESUME_TOO_LARGE');
});

test('accepts the exact 200 KB decoded text boundary', async () => {
  const source = 'x'.repeat(200_000);
  const response = await handleAiResumeExtractionRoute(
    request({ fileName: 'resume.txt', dataUrl: toDataUrl(source) }),
    harness(),
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).text.length, 200_000);
});

test('rejects a request body larger than the 280 KB streaming limit', async () => {
  const body = { fileName: 'resume.txt', dataUrl: toDataUrl('x'.repeat(210_000)) };
  const response = await handleAiResumeExtractionRoute(request(body), harness());
  assert.equal(response.status, 413);
});

test('requires a signed-in active AI-enabled workspace user', async () => {
  const signedOut = harness({ session: null });
  const unauthenticated = await handleAiResumeExtractionRoute(
    request({ fileName: 'resume.txt', dataUrl: toDataUrl('Resume') }),
    signedOut,
  );
  assert.equal(unauthenticated.status, 401);
  assert.equal(signedOut.events.includes('read:roles'), false);

  const recruiter = { ...owner, isOwner: false, roleId: 'recruiter' };
  const denied = harness({ actor: recruiter, roles: [{ id: 'recruiter', modules: ['Candidates'], canEdit: true }] });
  const forbidden = await handleAiResumeExtractionRoute(
    request({ fileName: 'resume.txt', dataUrl: toDataUrl('Resume') }),
    denied,
  );
  assert.equal(forbidden.status, 403);
});

test('enforces same-origin, POST and JSON content type', async () => {
  const h = harness();
  const wrongMethod = await handleAiResumeExtractionRoute(
    request(undefined, { method: 'GET' }),
    h,
  );
  assert.equal(wrongMethod.status, 405);

  const wrongOrigin = await handleAiResumeExtractionRoute(
    request({ fileName: 'resume.txt', dataUrl: toDataUrl('Resume') }, { headers: { Origin: 'https://attacker.example' } }),
    h,
  );
  assert.equal(wrongOrigin.status, 403);

  const wrongType = await handleAiResumeExtractionRoute(
    request({ fileName: 'resume.txt', dataUrl: toDataUrl('Resume') }, { contentType: 'text/plain' }),
    h,
  );
  assert.equal(wrongType.status, 415);
});

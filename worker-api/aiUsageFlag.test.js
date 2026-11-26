import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Worker AI usage routes remain disabled in preview and production until the RPC migration is validated', async () => {
  const configText = await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  const config = JSON.parse(configText);
  assert.equal(config.previews?.vars?.RECRUITOS_WORKER_AI_USAGE_ROUTES_ENABLED, 'false');
  assert.equal(config.vars?.RECRUITOS_WORKER_AI_USAGE_ROUTES_ENABLED, 'false');
});

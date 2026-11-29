import test from 'node:test';
import assert from 'node:assert/strict';
import { withPrivateFileWriteRollback } from './privateFileWriteRollback.js';

function fileStore({ failRemove = null } = {}) {
  const removed = [];
  return {
    removed,
    async write(value) {
      return { privateFile: true, privateFileKey: `private-${value}` };
    },
    async read() {
      return '';
    },
    async remove(key) {
      removed.push(key);
      if (key === failRemove) throw new Error('storage delete failed');
    },
  };
}

test('removes every newly written private object when document metadata persistence fails', async () => {
  const files = fileStore();
  await assert.rejects(withPrivateFileWriteRollback(files, async (tracked) => {
    await tracked.write('one');
    await tracked.write('two');
    throw new Error('workspace store write failed');
  }), /workspace store write failed/);
  assert.deepEqual(files.removed, ['private-one', 'private-two']);
});

test('keeps newly written private objects after the document metadata is persisted', async () => {
  const files = fileStore();
  const result = await withPrivateFileWriteRollback(files, async (tracked) => {
    await tracked.write('one');
    return { saved: true };
  });
  assert.deepEqual(result, { saved: true });
  assert.deepEqual(files.removed, []);
});

test('attempts every cleanup and reports an incomplete rollback', async () => {
  const files = fileStore({ failRemove: 'private-one' });
  await assert.rejects(withPrivateFileWriteRollback(files, async (tracked) => {
    await tracked.write('one');
    await tracked.write('two');
    throw new Error('workspace store write failed');
  }), /rollback was incomplete/);
  assert.deepEqual(files.removed, ['private-one', 'private-two']);
});

test('rejects a storage adapter response without a private-file rollback reference', async () => {
  const files = fileStore();
  files.write = async () => ({ privateFile: true });
  await assert.rejects(withPrivateFileWriteRollback(files, (tracked) => tracked.write('one')), /rollback reference/);
  assert.deepEqual(files.removed, []);
});

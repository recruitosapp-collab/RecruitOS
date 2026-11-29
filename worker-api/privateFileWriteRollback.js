export async function withPrivateFileWriteRollback(files, operation) {
  if (!files || typeof files.write !== 'function' || typeof files.remove !== 'function' || typeof operation !== 'function') {
    throw new TypeError('Private document write rollback dependencies are invalid.');
  }

  const createdKeys = new Set();
  const trackedFiles = Object.freeze({
    async write(...args) {
      const metadata = await files.write(...args);
      const privateFileKey = String(metadata?.privateFileKey || '').trim();
      if (metadata?.privateFile !== true || !privateFileKey) {
        throw new Error('Private document storage did not return a rollback reference.');
      }
      createdKeys.add(privateFileKey);
      return metadata;
    },
    read: (...args) => files.read(...args),
    remove: (...args) => files.remove(...args),
  });

  try {
    return await operation(trackedFiles);
  } catch (error) {
    const cleanup = await Promise.allSettled([...createdKeys].map((key) => files.remove(key)));
    if (cleanup.some((result) => result.status === 'rejected')) {
      const rollbackError = new Error('Document write failed and private storage rollback was incomplete.');
      rollbackError.cause = error;
      throw rollbackError;
    }
    throw error;
  }
}

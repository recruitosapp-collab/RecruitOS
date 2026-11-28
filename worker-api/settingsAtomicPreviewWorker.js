import { runSettingsAtomicSmoke } from './settingsAtomicRuntimeSmoke.js';

async function runAndReport() {
  const result = await runSettingsAtomicSmoke();
  console.log('RECRUITOS_SETTINGS_ATOMIC_SMOKE', JSON.stringify(result));
  if (result.failed !== 0 || result.passed !== 10 || result.upstreamRequestCount !== 0) {
    throw new Error('RecruitOS settings atomic smoke failed.');
  }
  return result;
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.pathname !== '/__smoke') {
      return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }
    const result = await runAndReport();
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  },

  async scheduled() {
    await runAndReport();
  },
};

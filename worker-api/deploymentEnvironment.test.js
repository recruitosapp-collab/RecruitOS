import test from 'node:test';
import assert from 'node:assert/strict';
import { isPreviewDeployment } from './deploymentEnvironment.js';

const productionHost = 'recruitos.recruitos-app.workers.dev';
const branchPreviewHost = 'pr-123.recruitos.recruitos-app.workers.dev';

test('keeps the exact Production workers.dev hostname classified as Production without a marker', () => {
  assert.equal(isPreviewDeployment({ hostname: productionHost }), false);
});

test('classifies an unmarked custom hostname as Preview to fail closed', () => {
  assert.equal(isPreviewDeployment({ hostname: 'preview.recruitos.example' }), true);
});

test('classifies an explicit custom-domain Preview marker as Preview', () => {
  assert.equal(isPreviewDeployment({ hostname: 'preview.recruitos.example', deploymentEnvironment: 'preview' }), true);
});

test('normalizes whitespace and case in the explicit Preview marker', () => {
  assert.equal(isPreviewDeployment({ hostname: 'preview.recruitos.example', deploymentEnvironment: '  PREVIEW  ' }), true);
});

test('an explicit Preview marker overrides a Production-looking hostname', () => {
  assert.equal(isPreviewDeployment({ hostname: productionHost, deploymentEnvironment: 'preview' }), true);
});

test('a Production marker cannot classify a custom hostname as Production', () => {
  assert.equal(isPreviewDeployment({ hostname: 'recruitos.example', deploymentEnvironment: 'production' }), true);
});

test('normalizes hostname case and a trailing dot for the exact Production hostname', () => {
  assert.equal(isPreviewDeployment({ hostname: 'RECRUITOS.RECRUITOS-APP.WORKERS.DEV.' }), false);
});

test('classifies branch Preview workers.dev hostnames as Preview', () => {
  assert.equal(isPreviewDeployment({ hostname: branchPreviewHost }), true);
});

test('a Production marker cannot override a branch Preview hostname', () => {
  assert.equal(isPreviewDeployment({ hostname: branchPreviewHost, deploymentEnvironment: 'production' }), true);
});

test('an explicit Production marker opts out only on the exact Production hostname', () => {
  assert.equal(isPreviewDeployment({ hostname: productionHost, deploymentEnvironment: ' Production ' }), false);
});

test('an unknown non-empty marker is treated as Preview on a custom hostname', () => {
  assert.equal(isPreviewDeployment({ hostname: 'preview.recruitos.example', deploymentEnvironment: 'stagin' }), true);
});

test('an unknown non-empty marker cannot classify the Production hostname as Production', () => {
  assert.equal(isPreviewDeployment({ hostname: productionHost, deploymentEnvironment: 'prod' }), true);
});

test('an empty marker preserves the exact-host fallback and Preview classification elsewhere', () => {
  assert.equal(isPreviewDeployment({ hostname: branchPreviewHost, deploymentEnvironment: '   ' }), true);
  assert.equal(isPreviewDeployment({ hostname: 'preview.recruitos.example', deploymentEnvironment: '' }), true);
});

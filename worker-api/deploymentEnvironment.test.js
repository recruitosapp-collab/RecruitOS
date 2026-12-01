import test from 'node:test';
import assert from 'node:assert/strict';
import { isPreviewDeployment } from './deploymentEnvironment.js';

const productionHost = 'recruitos.recruitos-app.workers.dev';
const stablePreviewHost = 'recruitos-platform-preview.recruitos-app.workers.dev';
const branchPreviewHost = 'pr-123.recruitos.recruitos-app.workers.dev';

test('keeps ephemeral workers.dev branch Previews recognized without an explicit marker', () => {
  assert.equal(isPreviewDeployment({ hostname: branchPreviewHost }), true);
  assert.equal(isPreviewDeployment({ hostname: stablePreviewHost }), true);
});

test('does not classify the Production workers.dev hostname as Preview by default', () => {
  assert.equal(isPreviewDeployment({ hostname: productionHost }), false);
});

test('classifies a custom Preview domain using the explicit deployment marker', () => {
  assert.equal(isPreviewDeployment({
    hostname: 'preview.recruitos.example',
    deploymentEnvironment: 'preview',
  }), true);
});

test('normalizes whitespace and case in the explicit Preview marker', () => {
  assert.equal(isPreviewDeployment({
    hostname: 'preview.recruitos.example',
    deploymentEnvironment: '  PREVIEW  ',
  }), true);
});

test('an explicit Preview marker wins over a Production-looking hostname and fails closed', () => {
  assert.equal(isPreviewDeployment({
    hostname: productionHost,
    deploymentEnvironment: 'preview',
  }), true);
});

test('does not classify an unmarked custom hostname as Preview', () => {
  assert.equal(isPreviewDeployment({ hostname: 'preview.recruitos.example' }), false);
});

test('normalizes hostname case and a trailing dot for branch Preview detection', () => {
  assert.equal(isPreviewDeployment({ hostname: 'PR-123.RECRUITOS-APP.WORKERS.DEV.' }), true);
});

test('does not classify an unrelated workers.dev hostname as a RecruitOS Preview', () => {
  assert.equal(isPreviewDeployment({ hostname: 'example.workers.dev' }), false);
});

test('an explicit Production marker overrides a branch Preview workers.dev hostname', () => {
  assert.equal(isPreviewDeployment({
    hostname: branchPreviewHost,
    deploymentEnvironment: 'production',
  }), false);
});

test('an unknown non-empty marker is treated as Preview on a custom hostname', () => {
  assert.equal(isPreviewDeployment({
    hostname: 'preview.recruitos.example',
    deploymentEnvironment: 'stagin',
  }), true);
});

test('an unknown non-empty marker cannot silently classify the Production hostname as Production', () => {
  assert.equal(isPreviewDeployment({
    hostname: productionHost,
    deploymentEnvironment: 'prod',
  }), true);
});

test('an empty marker preserves workers.dev branch Preview fallback', () => {
  assert.equal(isPreviewDeployment({
    hostname: branchPreviewHost,
    deploymentEnvironment: '   ',
  }), true);
});

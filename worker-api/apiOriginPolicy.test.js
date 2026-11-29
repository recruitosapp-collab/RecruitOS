import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hasPreviewApiOriginCollision,
  isRenderHostname,
  sameUrlOrigin,
  validApiOrigin,
} from './apiOriginPolicy.js';

test('accepts only an HTTPS origin matching the explicit host allowlist', () => {
  assert.equal(validApiOrigin('https://api.recruitos.example', 'api.recruitos.example'), true);
  for (const value of [
    'http://api.recruitos.example',
    'https://user:pass@api.recruitos.example',
    'https://api.recruitos.example:8443',
    'https://api.recruitos.example/base',
    'https://api.recruitos.example/?x=1',
    'https://api.recruitos.example/#fragment',
    'https://other.example',
    'not a URL',
  ]) {
    assert.equal(validApiOrigin(value, 'api.recruitos.example'), false, value);
  }
  assert.equal(validApiOrigin('https://api.recruitos.example', ''), false);
});

test('compares origins without paths and normalizes host casing', () => {
  assert.equal(sameUrlOrigin('https://API.RecruitOS.example/path', 'https://api.recruitos.example/'), true);
  assert.equal(sameUrlOrigin('https://api.recruitos.example', 'https://other.example'), false);
  assert.equal(sameUrlOrigin('invalid', 'https://api.recruitos.example'), false);
});

test('identifies Render hosts without matching lookalike domains', () => {
  assert.equal(isRenderHostname('https://recruitos-api.onrender.com'), true);
  assert.equal(isRenderHostname('https://onrender.com'), true);
  assert.equal(isRenderHostname('https://onrender.com.attacker.test'), false);
  assert.equal(isRenderHostname('https://notonrender.com'), false);
});

test('Preview cannot use Render or the explicitly configured Production API origin', () => {
  assert.equal(hasPreviewApiOriginCollision('https://recruitos-api.onrender.com'), true);
  assert.equal(hasPreviewApiOriginCollision('https://preview-api.example.test', 'https://preview-api.example.test'), true);
  assert.equal(hasPreviewApiOriginCollision('https://preview-api.example.test', 'https://prod-api.example.test'), false);
  assert.equal(hasPreviewApiOriginCollision('', 'https://prod-api.example.test'), false);
});

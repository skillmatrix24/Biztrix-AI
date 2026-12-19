import test from 'node:test';
import assert from 'node:assert/strict';
import { localAiLimitAllows, AI_LIMIT } from '@/lib/server/ai-guard';
import * as ai from '@/app/actions/ai-actions';

test('every AI action refuses a caller without an ID token', async () => {
  for (const [name, fn] of Object.entries(ai)) {
    await assert.rejects((fn as any)('', {}), /UNAUTHORIZED/, name);
  }
});

test('per-user AI cap blocks after the limit and frees up after the window', () => {
  const t0 = 1_000_000;
  for (let i = 0; i < AI_LIMIT.maxRequests; i++) assert.equal(localAiLimitAllows('u1', t0 + i), true);
  assert.equal(localAiLimitAllows('u1', t0 + 100), false);
  assert.equal(localAiLimitAllows('u2', t0 + 100), true, 'other users are not affected');
  assert.equal(localAiLimitAllows('u1', t0 + AI_LIMIT.windowMs + 200), true);
});

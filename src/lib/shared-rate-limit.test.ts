import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeAdmin } from '@/firebase/admin';
import { sharedRateLimitAllows } from '@/lib/server/rate-limit';

const policy = { maxRequests: 1, windowMs: 60_000 };

test('shared limiter stays open until RATE_LIMIT_HMAC_SECRET is configured', async () => {
  const prev = process.env.RATE_LIMIT_HMAC_SECRET;
  delete process.env.RATE_LIMIT_HMAC_SECRET;
  try {
    assert.equal(await sharedRateLimitAllows('t', '1.2.3.4', policy), true);
  } finally {
    if (prev !== undefined) process.env.RATE_LIMIT_HMAC_SECRET = prev;
  }
});

test('shared limiter enforces the Firestore verdict once the secret is set', async () => {
  const prev = process.env.RATE_LIMIT_HMAC_SECRET;
  process.env.RATE_LIMIT_HMAC_SECRET = 'test_secret_at_least_16_chars';
  const { db } = initializeAdmin();
  const orig = db.runTransaction;
  (db as any).runTransaction = async () => ({ allowed: false, remaining: 0, resetAt: Date.now() });
  try {
    assert.equal(await sharedRateLimitAllows('t', '1.2.3.4', policy), false);
  } finally {
    (db as any).runTransaction = orig;
    if (prev === undefined) delete process.env.RATE_LIMIT_HMAC_SECRET;
    else process.env.RATE_LIMIT_HMAC_SECRET = prev;
  }
});

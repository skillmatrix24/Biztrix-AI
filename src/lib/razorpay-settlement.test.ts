import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { initializeAdmin } from '@/firebase/admin';
import { settleRazorpayPayment } from '@/lib/server/razorpay-settlement';
import { POST as verifyPost } from '@/app/api/payments/verify/route';

const SECRET = 'tenant_secret_123';

// Minimal Firestore stub: an unpaid order plus one active Razorpay gateway with a private secret.
function stubDb(order: Record<string, any> | null) {
  const { db } = initializeAdmin();
  const orig = { doc: db.doc, collection: db.collection };
  (db as any).doc = (path: string) => ({
    get: async () => {
      if (path.includes('/orders/')) return { exists: !!order, data: () => order };
      if (path.endsWith('privateConfig/gateways')) return { exists: true, data: () => ({ gw1: { apiSecret: SECRET } }) };
      return { exists: false, data: () => undefined };
    },
  });
  (db as any).collection = () => {
    const q: any = { where: () => q, limit: () => q, get: async () => ({ empty: false, docs: [{ id: 'gw1', data: () => ({}) }] }) };
    return q;
  };
  return () => Object.assign(db, orig);
}

test('verify route rejects a checkout callback without a signature', async () => {
  const res = await verifyPost(new Request('http://x/api/payments/verify', {
    method: 'POST',
    body: JSON.stringify({ businessId: 'b1', razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_1' }),
  }));
  assert.equal(res.status, 400);
});

test('settlement rejects a forged checkout signature', async () => {
  const restore = stubDb({ businessId: 'b1', status: 'created' });
  try {
    const res = await settleRazorpayPayment({
      businessId: 'b1', razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_1', razorpay_signature: 'forged',
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.message, 'Invalid signature');
  } finally {
    restore();
  }
});

test('settlement refuses an order that belongs to another tenant', async () => {
  const restore = stubDb({ businessId: 'other_biz', status: 'created' });
  try {
    const sig = crypto.createHmac('sha256', SECRET).update('order_1|pay_1').digest('hex');
    const res = await settleRazorpayPayment({
      businessId: 'b1', razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_1', razorpay_signature: sig,
    });
    assert.equal(res.status, 403);
  } finally {
    restore();
  }
});

test('already-paid orders are idempotent', async () => {
  const restore = stubDb({ businessId: 'b1', status: 'paid' });
  try {
    const res = await settleRazorpayPayment({ businessId: 'b1', razorpay_order_id: 'o', razorpay_payment_id: 'p', trustedWebhook: true });
    assert.equal(res.status, 200);
    assert.equal(res.body.message, 'Already processed');
  } finally {
    restore();
  }
});

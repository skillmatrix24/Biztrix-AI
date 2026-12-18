import { NextResponse } from 'next/server';
import { applySubscriptionEvent, BillingError, verifyWebhookSignature } from '@/lib/server/platform-billing';

/** Razorpay webhook for Biztrix's own (platform) account: subscription.* events. */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifyWebhookSignature(raw, request.headers.get('x-razorpay-signature') || '')) {
    return NextResponse.json({ success: false, message: 'Invalid signature' }, { status: 401 });
  }
  try {
    const applied = await applySubscriptionEvent(JSON.parse(raw));
    return NextResponse.json({ success: true, applied });
  } catch (err) {
    // A permanent problem (e.g. business deleted) must not make Razorpay retry and then disable the webhook.
    if (err instanceof BillingError && err.status === 404) return NextResponse.json({ success: true, applied: false });
    // 500 makes Razorpay retry; applying the same event twice is harmless.
    console.error('[billing/webhook]', err);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}

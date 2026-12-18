import { NextResponse } from 'next/server';
import { syncSubscriptionFromRazorpay, verifyCheckoutSignature } from '@/lib/server/platform-billing';

/**
 * Browser fast path after platform Checkout. The signature proves this payment belongs to this
 * subscription; business and module come from the subscription's own notes, never the body.
 */
export async function POST(request: Request) {
  try {
    const { razorpay_payment_id, razorpay_subscription_id, razorpay_signature } = await request.json();
    if (!razorpay_payment_id || !razorpay_subscription_id || !razorpay_signature) {
      return NextResponse.json({ success: false, message: 'Missing required fields' }, { status: 400 });
    }
    if (!verifyCheckoutSignature(razorpay_payment_id, razorpay_subscription_id, razorpay_signature)) {
      return NextResponse.json({ success: false, message: 'Invalid signature' }, { status: 400 });
    }
    const applied = await syncSubscriptionFromRazorpay(razorpay_subscription_id);
    // Not applied yet (e.g. UPI mandate still processing): the webhook will finish it.
    return NextResponse.json({ success: true, applied });
  } catch (err) {
    console.error('[billing/verify]', err);
    return NextResponse.json({ success: false, message: 'Verification failed' }, { status: 500 });
  }
}

import { NextResponse } from 'next/server';
import { expireDue } from '@/lib/server/platform-billing';
import { safeEqual } from '@/lib/server/razorpay-settlement';

/** Called by Cloud Scheduler with `Authorization: Bearer $CRON_SECRET`. */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ success: false, message: 'Sweep not configured' }, { status: 503 });
  if (!safeEqual(request.headers.get('authorization') || '', `Bearer ${secret}`)) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  try {
    return NextResponse.json({ success: true, ...(await expireDue()) });
  } catch (err) {
    console.error('[billing/sweep]', err);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}

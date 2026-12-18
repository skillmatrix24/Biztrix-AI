import { NextResponse } from 'next/server';
import { settleRazorpayPayment } from '@/lib/server/razorpay-settlement';

/**
 * Browser checkout callback: verifies the Razorpay signature and settles the order.
 * The webhook calls settleRazorpayPayment directly, so this route always requires a signature.
 */
export async function POST(request: Request) {
  try {
    const { razorpay_payment_id, razorpay_order_id, razorpay_signature, businessId, orderId } = await request.json();

    if (!businessId || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return NextResponse.json({ success: false, message: "Missing required fields" }, { status: 400 });
    }

    const result = await settleRazorpayPayment({
      businessId: String(businessId),
      razorpay_order_id: String(razorpay_order_id),
      razorpay_payment_id: String(razorpay_payment_id),
      razorpay_signature: String(razorpay_signature),
      orderId: orderId ? String(orderId) : undefined,
    });
    return NextResponse.json(result.body, { status: result.status });
  } catch {
    return NextResponse.json({ success: false, message: "Invalid request" }, { status: 400 });
  }
}

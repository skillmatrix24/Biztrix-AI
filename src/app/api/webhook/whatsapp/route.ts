import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { initializeAdmin } from '@/firebase/admin';
import { sendWhatsAppText } from '@/app/actions/whatsapp-actions';
import {
  recordInboundWhatsAppStop,
  recordAuthenticatedInboundWhatsAppMessage,
} from '@/app/actions/consent-actions';
import { COMPLIANCE_CONSTANTS } from '@/lib/compliance-constants';

/**
 * @fileOverview WhatsApp Webhook Handler for Meta Cloud API.
 * Server-side Firebase initialization to prevent client-bundle errors.
 * Entitlement: Restricted to businesses with 'feat_whatsapp' or 'suite_growth'.
 * Security: Enforces Meta HMAC-SHA256 (X-Hub-Signature-256) signature verification on POST requests.
 */

/**
 * Validates Meta WhatsApp Webhook POST HMAC-SHA256 signature (X-Hub-Signature-256).
 * Fails closed if the secret is unconfigured, if signature header is missing,
 * malformed, or if timing-safe digest comparison fails.
 */
export function verifyMetaSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  appSecret: string | undefined
): { isValid: boolean; status?: number; error?: string } {
  // Fail closed: Webhook secret must be present in environment
  if (!appSecret || !appSecret.trim()) {
    return {
      isValid: false,
      status: 403,
      error: 'WHATSAPP_APP_SECRET is not configured on server',
    };
  }

  // Reject missing signature
  if (!signatureHeader || !signatureHeader.trim()) {
    return {
      isValid: false,
      status: 401,
      error: 'Missing X-Hub-Signature-256 header',
    };
  }

  // Check prefix format sha256=
  if (!signatureHeader.startsWith('sha256=')) {
    return {
      isValid: false,
      status: 401,
      error: 'Malformed signature header: missing sha256= prefix',
    };
  }

  const signatureHex = signatureHeader.slice(7).trim();
  // Digest must be 64 hexadecimal characters
  if (!/^[0-9a-fA-F]{64}$/.test(signatureHex)) {
    return {
      isValid: false,
      status: 401,
      error: 'Invalid signature digest format: expected 64 hex characters',
    };
  }

  const expectedHex = crypto
    .createHmac('sha256', appSecret.trim())
    .update(rawBody, 'utf8')
    .digest('hex');

  const sigBuffer = Buffer.from(signatureHex.toLowerCase(), 'hex');
  const expectedBuffer = Buffer.from(expectedHex.toLowerCase(), 'hex');

  if (sigBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(sigBuffer, expectedBuffer)) {
    return {
      isValid: false,
      status: 401,
      error: 'Invalid webhook signature',
    };
  }

  return { isValid: true };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');

  const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN;

  // Fail closed: Webhook verification MUST NOT succeed if verify token is unconfigured
  if (!expectedToken || !expectedToken.trim()) {
    console.warn('WhatsApp Webhook rejected: WHATSAPP_VERIFY_TOKEN is not configured in server environment.');
    return new Response('Webhook verification token not configured on server', { status: 403 });
  }

  if (mode === 'subscribe' && token && token === expectedToken.trim()) {
    return new Response(challenge || '', { status: 200 });
  }
  
  return new Response('Verification failed', { status: 403 });
}

export async function POST(request: Request) {
  // 1. Authenticate Meta Webhook POST Signature (HMAC-SHA256)
  // Read raw request body exactly once before JSON parsing
  const rawBody = await request.text();
  const signatureHeader =
    request.headers.get('x-hub-signature-256') ||
    request.headers.get('X-Hub-Signature-256');

  const verification = verifyMetaSignature(
    rawBody,
    signatureHeader,
    process.env.WHATSAPP_APP_SECRET
  );

  if (!verification.isValid) {
    console.warn(`WhatsApp Webhook POST rejected: ${verification.error}`);
    return new Response(verification.error || 'Unauthorized webhook request', {
      status: verification.status || 401,
    });
  }

  // 2. Safe JSON parsing after signature verification
  let body: any;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'Malformed JSON payload' }, { status: 400 });
  }

  // 1. Basic Validation
  if (!body.object) return NextResponse.json({ status: 'ok' });

  const entry = body.entry?.[0];
  const changes = entry?.changes?.[0];
  const value = changes?.value;
  const metadata = value?.metadata;

  if (!value) return NextResponse.json({ status: 'ok' });

  try {
    const { admin, db } = initializeAdmin();

    // 2. Resolve Business Context using Phone Number ID
    const phoneId = metadata?.phone_number_id;
    if (!phoneId) return NextResponse.json({ status: 'ok' });

    const bizSnap = await db
      .collection('businesses')
      .where('whatsappApiConfig.phoneId', '==', String(phoneId))
      .limit(1)
      .get();
    
    if (bizSnap.empty) return NextResponse.json({ error: 'Business node not found' }, { status: 404 });
    
    const businessDoc = bizSnap.docs[0];
    const businessId = businessDoc.id;
    const businessData = businessDoc.data() || {};

    // 3. Early Entitlement Gate (Fix P1: Inbound Logic Leak)
    // Only process automation or logging if the business has a paid WhatsApp addon.
    // 'suite_solar' alone does NOT grant access.
    const activeAddonIds = businessData?.activeAddonIds || [];
    const isEntitled = activeAddonIds.includes('feat_whatsapp') || activeAddonIds.includes('suite_growth');

    if (!isEntitled) {
      // Return 200 OK to Meta to acknowledge receipt, but stop all business processing.
      return NextResponse.json({ status: 'ok', info: 'WHATSAPP_MODULE_NOT_ACTIVE' });
    }

    const config = businessData.whatsappApiConfig;

    // 4. Handle Status Updates (Ticks: Sent, Delivered, Read)
    if (value.statuses && value.statuses.length > 0) {
      const statusUpdate = value.statuses[0];
      const messageId = statusUpdate.id; // wam_id
      const status = statusUpdate.status; // delivered, read, etc.
      const recipientPhone = statusUpdate.recipient_id;

      if (recipientPhone && messageId) {
        const messagesCol = db
          .collection('businesses')
          .doc(businessId)
          .collection('chats')
          .doc(String(recipientPhone))
          .collection('messages');
        const msgSnap = await messagesCol.where('wam_id', '==', String(messageId)).limit(1).get();

        if (!msgSnap.empty) {
          await msgSnap.docs[0].ref.update({
            status: status,
            updatedAt: new Date().toISOString(),
          });
        }
      }
      return NextResponse.json({ status: 'status_updated' });
    }

    // 5. Handle Incoming Messages
    if (value.messages && value.messages.length > 0) {
      const message = value.messages[0];
      const from = String(message.from || '').trim(); 
      const text = (
        message.text?.body ||
        message.button?.text ||
        message.interactive?.button_reply?.title ||
        message.interactive?.list_reply?.title ||
        ""
      ).trim();
      const messageId = message.id;

      if (!from) {
        return NextResponse.json({ status: 'ok' });
      }

      // 5a. Persist authoritative HMAC-verified inbound message record via Admin SDK
      // Used as tamper-resistant server evidence for `inbound_optin_msg_id` consent verification.
      if (messageId && phoneId) {
        const recordRes = await recordAuthenticatedInboundWhatsAppMessage({
          businessId,
          businessPhoneNumberId: String(phoneId),
          wamId: String(messageId),
          fromPhone: from,
          text,
          messageType: String(message.type || 'text'),
          webhookSignatureVerified: true,
        });
        if (!recordRes.success) {
          throw new Error(`Inbound message audit write failed: ${recordRes.error}`);
        }
      }

      const chatRef = db.collection('businesses').doc(businessId).collection('chats').doc(from);
      const messagesCol = chatRef.collection('messages');

      // Resolve Customer Name
      const last10 = from.slice(-10);
      let customerName = "Customer Node";
      try {
        const custSnap = await db
          .collection('businesses')
          .doc(businessId)
          .collection('customers')
          .where('phone', '==', last10)
          .limit(1)
          .get();
        if (!custSnap.empty) {
          customerName = custSnap.docs[0].data()?.name || customerName;
        } else {
          const directCust = await db
            .collection('businesses')
            .doc(businessId)
            .collection('customers')
            .doc(`c_${last10}`)
            .get();
          if (directCust.exists) {
            customerName = directCust.data()?.name || customerName;
          }
        }
      } catch (custErr) {
        console.warn('Customer resolution notice:', custErr);
      }

      const serverNow = new Date().toISOString();

      // Update Chat Root with atomic increment
      await chatRef.set({
        id: from,
        customerName,
        lastMessage: text || "Media Received",
        lastMessageAt: serverNow,
        lastInboundAt: serverNow,
        unreadCount: admin.firestore.FieldValue.increment(1),
        updatedAt: serverNow,
      }, { merge: true });

      // Add to Message Thread
      await messagesCol.add({
        wam_id: messageId,
        text: text || "Inbound Attachment",
        direction: 'inbound',
        type: 'text',
        timestamp: serverNow,
        status: 'read'
      });

      // 5b. WhatsApp STOP / Opt-Out Handling (Statutory Marketing Consent Withdrawal)
      const normalizedUpper = text.toUpperCase().trim();
      const isOptOutKeyword = (COMPLIANCE_CONSTANTS.OPT_OUT_KEYWORDS as readonly string[]).includes(normalizedUpper);

      if (isOptOutKeyword) {
        const stopRes = await recordInboundWhatsAppStop(businessId, from);
        if (!stopRes.success) {
          throw new Error(`Failed to record inbound STOP: ${stopRes.error}`);
        }

        // Send clear opt-out confirmation if WhatsApp sending is enabled
        if (businessData.whatsappEnabled && config?.phoneId) {
          const optOutConfirmation = `You have unsubscribed from promotional updates from ${businessData.name || "this business"}. Essential transactional invoices and OTPs will still be delivered when requested.`;
          try {
            const res = await sendWhatsAppText(
              businessId,
              { phoneId: config.phoneId },
              from,
              optOutConfirmation
            );

            if (res.success) {
              await messagesCol.add({
                wam_id: res.data?.messages?.[0]?.id || `stop_reply_${Date.now()}`,
                text: optOutConfirmation,
                direction: 'outbound',
                type: 'text',
                timestamp: serverNow,
                status: 'sent',
                isAutoReply: true
              });
            }
          } catch (replyErr) {
            console.warn("Opt-out reply delivery notice:", replyErr);
          }
        }

        return NextResponse.json({ status: 'opt_out_processed', recipient: from });
      }

      // 6. Keyword Automation (Optional)
      if (businessData.whatsappEnabled && config?.isVerified) {
        const kwSnap = await db
          .collection('businesses')
          .doc(businessId)
          .collection('whatsappKeywords')
          .where('isEnabled', '==', true)
          .get();
        const keywords = kwSnap.docs.map(d => d.data());

        const lowercaseText = text.toLowerCase();
        const match = keywords.find(k => {
          const kwList = String(k.keywords || '').toLowerCase().split(',').map((s: string) => s.trim()).filter(Boolean);
          return k.matchType === 'exact' ? kwList.includes(lowercaseText) : kwList.some((s: string) => lowercaseText.includes(s));
        });

        if (match) {
          const res = await sendWhatsAppText(
            businessId,
            { phoneId: config.phoneId },
            from,
            match.template
          );

          if (res.success) {
            await messagesCol.add({
              wam_id: res.data?.messages?.[0]?.id || `auto_${Date.now()}`,
              text: match.template,
              direction: 'outbound',
              type: 'text',
              timestamp: serverNow,
              status: 'sent',
              isAutoReply: true
            });
          }
        }
      }
    }

    return NextResponse.json({ status: 'node_processed' });
  } catch (error: any) {
    console.error('Critical Webhook Database or Processing Failure:', error);
    return NextResponse.json({ status: 'error', error: error?.message || 'Database operation failed' }, { status: 500 });
  }
}

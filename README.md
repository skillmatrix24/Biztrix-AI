# Biztrix AI

Multi-tenant business OS (billing, CRM, inventory, loyalty, WhatsApp automation, storefronts) built on Next.js 15 + Firebase.

## Setup

```bash
npm ci
cp .env.example .env.local   # fill in the secrets
npm run dev
```

## Scripts

- `npm run dev` – dev server on port 3000
- `npm run build` – production build (fails on type errors)
- `npm run typecheck` / `npm run lint`

## Security notes

- Every export of a `'use server'` file is a public endpoint. Verify the caller's ID token
  (`authenticateMerchantServer`) inside each one, and keep server-only helpers in `src/lib/server/`.
- Webhook-only logic lives in `src/lib/server/whatsapp-core.ts` and `src/lib/server/whatsapp-inbound.ts`.
- Production secrets are listed in `.env.example` and must be declared in `apphosting.yaml`.

## Platform billing (autopay)

Plan: `docs/plans/platform-billing.md`. Paid modules are billed on Biztrix's own Razorpay account
(Subscriptions enabled), one autopay subscription per module.

- Set `PLATFORM_RAZORPAY_KEY_ID`, `PLATFORM_RAZORPAY_KEY_SECRET`, `PLATFORM_RAZORPAY_WEBHOOK_SECRET`, `CRON_SECRET`.
- Razorpay webhook: `https://<domain>/api/billing/webhook`, events `subscription.*`.
- Deploy the index: `firebase deploy --only firestore:indexes`.
- Hourly expiry sweep:

```bash
gcloud scheduler jobs create http biztrix-billing-sweep --schedule="0 * * * *" --time-zone="Asia/Kolkata" \
  --http-method=POST --uri="https://<domain>/api/billing/sweep" --headers="Authorization=Bearer <CRON_SECRET>"
```

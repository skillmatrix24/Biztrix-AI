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

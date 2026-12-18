# Platform Billing Plan (Biztrix AI)

## Primary goal

A business can switch on a paid module only by starting an autopay subscription for it, or by taking a one-time free trial. Renewals are charged automatically. The module switches itself off when a charge finally fails or the subscription is cancelled. Nobody can unlock paid modules for free by editing their own data.

## Owner decisions (2026-12-19)

- **Collect with Biztrix's own Razorpay account.** Use platform keys only, never a tenant's gateway.
- **Give existing tenants 14 days of grace.** Modules they switched on for free keep working for 14 days after launch. After that they need a subscription.
- **Use autopay from day one.** Billing runs on Razorpay Subscriptions (UPI AutoPay, card or e-mandate). Prepaid one-off orders are not used.

## Current state (verified 2026-12-19)

- **Activation without payment.**
  - `src/app/marketplace/client-page.tsx` (`executeActivation`, `handleDeactivate`) writes `activeAddonIds` on `businesses/{id}` straight from the browser.
  - `src/app/settings/subscription/client-page.tsx` (toggle around L195-230) does the same.
  - Both pages also write a log to `businesses/{id}/subscriptions/{moduleId}`. No payment is taken.
- **Rules let admins change plan fields.**
  - `firestore.rules` L423 is `allow update: if isBusinessAdmin(businessId) || isPlatformOwner();`.
  - So any business admin can change `activeAddonIds`, `status`, `trialEndDate` and `whatsappEnabled`.
- **Signup sets the plan from the browser.**
  - `firestore.rules` L422 (`create`) only checks `ownerId`.
  - Signup (`src/app/signup/client-page.tsx` L517-527) writes `status: "trial"` and `trialEndDate` from the browser, so a crafted signup could write `status: "pro"` instead.
- **Code that reads these fields.**
  - `lib/marketplace-catalog.ts`: `isBusinessTrialExpired` ~L1159, `evaluateCoreQuota` L1201/L1255, `resolveModuleActivationStatus` L405.
  - `lib/server/whatsapp-core.ts`: `verifyEntitlement` at L56 also trusts `whatsappEnabled === true`.
  - `lib/cleanup-audit.ts` and `lib/cleanup-client.ts`: `pro` status protects a tenant from purge.
- **Owner tools that stay.** The platform owner's manual grants (`owner/users/client-page.tsx` L278) and `extendBusinessTrialAction` (`cleanup-actions.ts` ~L320) remain.

## Design decisions

1. **One Razorpay subscription per module per business.**
   - Each module gets its own mandate, so switching one off never touches the others.
   - This also avoids a Razorpay limit: changing an existing subscription's plan is not supported for UPI or e-mandate. Never call `subscriptions.update` to change modules.
   - Trade-off: someone who buys three modules approves three mandates. The UI should say so.
2. **The server stores the source of truth in `businesses/{id}/subscriptions/{moduleId}`.**
   - Fields: `{ status, cycle, razorpaySubscriptionId, planId, currentPeriodEnd, trialUsed, lastPaymentId, cancelAtPeriodEnd }`.
   - `status` is one of `'trial' | 'pending_auth' | 'active' | 'past_due' | 'halted' | 'cancelled' | 'expired' | 'grace'`.
   - `activeAddonIds` stays as a cache that only the server writes. It is rebuilt from these docs, so existing readers keep working.
3. **Razorpay plans are created when first needed and cached.**
   - Cache key: `platformPlans/{moduleId}_{cycle}_{amountPaise}`.
   - Creating one calls `razorpay.plans.create({ period: 'monthly'|'yearly', interval: 1, item: { name, amount, currency: 'INR' } })`.
   - The amount comes from the catalog price plus GST, computed on the server. A price change creates a new plan; existing subscribers keep their old plan.
4. **Two choices on every paid module: "Start 14-day free trial" and "Buy now".**
   - **Free trial**: no mandate, once per module. `startTrial` sets `status: 'trial'`, `currentPeriodEnd = now + 14 days` (catalog `trialDays`, default 14), and `trialUsed: true`.
   - **Buy now**: creates the autopay subscription with no `start_at`. The first charge is taken today and the module turns on as soon as it is paid.
   - **Subscribing during a trial**: the subscription uses `start_at` = trial end, so the user loses no trial days and is not charged twice.
   - **Rules for showing the options**:
     - "Start trial" shows only when `isTrialAvailable` is true and `trialUsed` is not set.
     - "Buy now" always shows.
     - The server checks both rules again, so a hidden button cannot be bypassed.
5. **Webhooks drive state. The browser callback is only a fast path.**
   - `subscription.authenticated` → `pending_auth`
   - `subscription.activated` / `subscription.charged` → `active`, with `currentPeriodEnd = subscription.current_end`
   - `subscription.pending` → `past_due` (access continues while Razorpay retries)
   - `subscription.halted` → `halted` (access off)
   - `subscription.cancelled` / `completed` → `cancelled` (access off at the period end)
6. **A daily sweep is the safety net.**
   - `/api/billing/sweep` runs with `CRON_SECRET` from Cloud Scheduler.
   - It switches off anything whose `currentPeriodEnd + 3 days < now`: expired trials, grace that has ended, and webhooks that never arrived.
   - Readers also check `currentPeriodEnd`, so a missed sweep never grants free days.
7. **New environment secrets:** `PLATFORM_RAZORPAY_KEY_ID`, `PLATFORM_RAZORPAY_KEY_SECRET`, `PLATFORM_RAZORPAY_WEBHOOK_SECRET` and `CRON_SECRET`.

## Phase 0 — Documentation discovery

**How this serves the primary goal:** Payment code uses only APIs that exist in the installed Razorpay SDK and in this repo.

Allowed APIs (installed SDK, `node_modules/razorpay/dist/types/`):
- **Create a plan:** `razorpay.plans.create({ period, interval, item: { name, amount, currency } })`. Defined in `plans.d.ts`, L16-21 and L59.
- **Create a subscription:** `razorpay.subscriptions.create({ plan_id, total_count, customer_notify, start_at?, expire_by?, notes })`. Defined in `subscriptions.d.ts`, L16-50 and L286. Use `total_count` 120 for monthly and 10 for yearly.
- **Cancel a subscription:** `razorpay.subscriptions.cancel(id, cancelAtCycleEnd)`. Defined in `subscriptions.d.ts` L362. Pass `true` for a user cancel, `false` for an owner revoke.
- **Read the period end:** the `current_end` field on a subscription (L135).
- **Checkout:** the browser opens Razorpay Checkout with `subscription_id` instead of `order_id`.
  - Signature to check: HMAC-SHA256 of `razorpay_payment_id + "|" + subscription_id`.
  - Compare it with `safeEqual` from `src/lib/server/razorpay-settlement.ts`.
  - The script tag and launch code can be copied from `src/app/loyalty/join/[businessId]/client-page.tsx` L517/L559.
- **Webhook signature:** HMAC-SHA256 of the raw body. Copy the pattern from `src/app/api/webhook/razorpay/route.ts`.
- **Auth for server actions:** `authenticateMerchantServer({ idToken, requestedBusinessId, allowedRoles: ['owner','admin'] })`. In the browser, use `getClientIdToken()`.
- **Pricing:** `calculateMarketplacePrice` (`lib/marketplace-catalog.ts:373`). For GST, use `calculateGST` (`lib/mock-db.ts`).

Anti-patterns:
- Never accept an amount, plan or status from the browser.
- No client SDK writes to `activeAddonIds`, `status` or `trialEndDate` after Phase 4.
- Never use `subscriptions.update` to change modules.
- Don't trust the checkout callback alone. Only webhook events extend paid periods.
- Don't add a billing SaaS dependency.

## Phase 1 — Server billing core (no UI change)

**How this serves the primary goal:** Creates the only code path that can grant, extend or remove a paid module.

- **New `src/lib/server/platform-billing.ts`** (no `'use server'`):
  - `getOrCreatePlan(moduleId, cycle)`
  - `startTrial(businessId, moduleId)`
  - `createModuleSubscription(businessId, moduleId, cycle)`: calls `start_at` = trial end if a trial is running. Notes are `{ type: 'platform_module', businessId, moduleId, cycle }`.
  - `applySubscriptionEvent(event)`: one Firestore transaction. Idempotent: it stores the processed event id or payment id and skips repeats.
  - `cancelModule(businessId, moduleId)`: cancels at the cycle end.
  - `rebuildActiveAddonIds(businessId)`
- **New `src/app/actions/billing-actions.ts`** (`'use server'`, owner or admin only). Thin wrappers:
  - `startModuleTrialAction`
  - `createModuleSubscriptionAction`, which returns `{ subscriptionId, keyId }`
  - `cancelModuleAction`
- **New `src/app/api/billing/verify/route.ts`:** checks the checkout signature, then marks `pending_auth` / `active` as a fast path.
- **New `src/app/api/billing/webhook/route.ts`:** checks the platform webhook secret, then calls `applySubscriptionEvent`. Register it in the Razorpay dashboard for the events in design decision 5.
- **Tests** (node:test, using the stub style of `src/lib/razorpay-settlement.test.ts`):
  - A bad signature is rejected.
  - A repeated `subscription.charged` extends the period once.
  - `halted` removes the module from `activeAddonIds`.
  - A second trial is refused.
  - "Buy now" with no trial has no `start_at`. During a trial, `start_at` is the trial end.
  - A non-admin is refused.
  - The amount always comes from the catalog.

Verification: `npm test` and the typecheck pass. Grep shows no new client writes.

## Phase 2 — Sweep and reminders

**How this serves the primary goal:** Access ends on time even when a webhook is lost. Users are warned before they lose access.

- **`src/app/api/billing/sweep/route.ts`:** checks `CRON_SECRET`, then expires trials, grace periods and stale periods. The daily Cloud Scheduler command goes in the README.
- **Banners:**
  - A trial that ends within 3 days.
  - `past_due`: "payment failed, please update your UPI or card".
  - Use the pattern in `components/quota-upgrade-banner.tsx`.
- **Readers:** make `resolveModuleActivationStatus` check `currentPeriodEnd`.
- **Tests:**
  - A trial that ended yesterday expires.
  - Today plus one hour stays active.
  - `past_due` within 3 days stays active.
  - A bad cron secret is rejected.

## Phase 3 — Switch the UI

**How this serves the primary goal:** Businesses really subscribe and pay through autopay.

- **Marketplace:** every paid module card, quick view and purchase modal shows two buttons side by side: "Start 14-day free trial" and "Buy now". Today only one shows, chosen by `isTrialAvailable` (around L697, L862 and L1046). Trial calls `startModuleTrialAction`. "Buy now" (or "Subscribe" during a trial) calls `createModuleSubscriptionAction`, then opens Razorpay Checkout with `subscription_id`, then calls `/api/billing/verify`. "Turn off" calls `cancelModuleAction` (cancels at the period end).
- **Settings / subscription:** the same two buttons and the same switch. For each module, show its status, next charge date, cancel and resubscribe.
- **Owner panel manual grants:** an owner-only `adminGrantModuleAction`. Grants have no Razorpay subscription, `status: 'active'` and an owner-chosen end date. Every grant is audited.
- **Invoices:** on each `subscription.charged`, write a `platformInvoices/{paymentId}` GST record.
- **Manual test with Razorpay test keys:**
  - trial
  - "Buy now" directly, with no trial: charged today and active at once
  - "Start trial" is hidden after it has been used once, and the server refuses a second trial
  - subscribe with test UPI or card
  - close the tab right after paying (the webhook must still activate)
  - cancel
  - simulate halted

## Phase 4 — Lock rules and migrate existing tenants

**How this serves the primary goal:** Closes the free-unlock hole for good, and current users keep access for 14 days.

- **Migration:** an owner-run server action. It does a dry run first, following the pattern in `executeComprehensiveMigrationAndPurgeAction`.
  - Every self-activated module without a subscription gets `status: 'grace'`.
  - `currentPeriodEnd` = deploy day + 14 days.
  - A banner says "Subscribe before <date> to keep <module>".
- **`firestore.rules`:**
  - Admins' `update` must not touch `['activeAddonIds','status','trialStartDate','trialEndDate','planTier','whatsappEnabled']`. Write this as `diff().affectedKeys().hasAny(...)`, in the style of `protectedConsentKeys()` L164.
  - `create` requires `status == 'trial'`, `activeAddonIds.size() == 0`, and `trialEndDate <= request.time + 15 days`.
  - `subscriptions/*` and `platformInvoices`: the business can read, only the server can write.
- **Entitlement:** remove the `whatsappEnabled === true` and `isVerified` shortcuts from `verifyEntitlement`.
- **Deploy order:** Phase 3 UI first, then the migration, then the rules. Deploying the rules first would break the old UI.
- **Emulator tests (CI `firestore-rules` job):**
  - Denied: an admin writing `activeAddonIds`, an admin writing `status: 'pro'`, a signup with `pro`.
  - Allowed: a name edit, a 14-day trial signup.

## Phase 5 — Verification

**How this serves the primary goal:** Proves that only an active autopay subscription, a trial or the owner can unlock a paid module.

- Lint, test, build, typecheck and the CI emulator job all pass.
- Grep finds no client `activeAddonIds:` writes and no `subscriptions.update(` calls.
- Razorpay test mode, end to end:
  - trial → subscribe (`start_at`)
  - pay now
  - renewal via a test `subscription.charged`
  - failure → `past_due` → `halted`
  - cancel at cycle end
  - sweep
- An existing tenant after migration: modules are on and the grace date shows. After 14 days plus the sweep, modules are off unless subscribed.

## Not now

Prorated mid-cycle changes · one combined mandate for many modules · platform coupons · invoice PDF and email · automatic refunds · currencies other than INR.

# Multi-Branch Plan (Biztrix AI)

## Primary goal

An Enterprise owner can open a new branch (for example "Raipur Shop 2") in a few clicks. They switch between branches from the top bar and see one combined sales and cash report for all branches. Staff of one branch see only their own branch.

## Owner decisions (2026-12-19)

- **Approach A: each branch is its own workspace.** Every branch is a full `businesses/{id}` document with its own data, staff and settings. All existing pages work unchanged inside a branch.
- **Only Enterprise has it.** Multi-Branch needs `suite_enterprise`. Branches are billed through the main business and are not sold separately.

## Still to decide (before Phase 3)

- **Branch limit.** The marketplace says "Unlimited". The plan adds `maxBranches` (owner-configurable, default 10). Either the claim becomes "up to N branches", or the default becomes 0 = unlimited.
- **Data copied to a new branch.** The plan copies products (without stock) and customers on request. Vendors, staff and settings are not copied.

## Current state (verified 2026-12-19)

- **A user has one active workspace.** `users/{uid}.businessId` is the active workspace. Every page reads it, through `layout-shell.tsx` and each page's `userProfileRef`.
- **A user cannot change their own `businessId`.** In `firestore.rules`, users `update` (~L350) only allows a self-update when `businessId` and `role` stay the same. So a branch switch must run on the server (Admin SDK).
- **Membership already allows several businesses.** `isBusinessMember` (`firestore.rules` L118) accepts any of:
  - the profile's `businessId`;
  - a member doc `businesses/{id}/users/{uid}`;
  - `ownerId == uid`.
  
  So an owner can be a member of many branches without any rules change.
- **Billing fields are server-only.** `billingKeys()` (L171) blocks browser writes to `activeAddonIds`, `status`, `trialStartDate`, `trialEndDate` and `planTier`.
- **Business creation pattern.** `src/app/signup/client-page.tsx` L493-531 builds the business doc, the user profile and the member doc `businesses/{id}/users/{uid}`. Copy the field list from here.
- **Billing updates one business only.** `updateModule` (`lib/server/platform-billing.ts` L176-205) rebuilds `activeAddonIds` in a transaction for one business. `expireDue` (L377) sweeps expired subscriptions. Today nothing reaches branches.
- **Report engine is a pure function.** `computeExecutiveReport(input, range, currency, now)` in `lib/dashboard-report.ts` L371 takes arrays (`cashbook`, `orders` …) and returns totals. The only caller today is `components/dashboard/AllInOneReportDashboard.tsx` L167.
- **Server auth helpers.** `authenticateMerchantServer({ idToken, requestedBusinessId, allowedRoles })` is in `firebase/server-auth.ts` L27. `verifyPlatformOwnerToken` is in `app/actions/cleanup-actions.ts`. `isModuleUnlocked` is in `lib/module-entitlement.ts`.
- **Limits config.** `SystemLimitsConfig` and `DEFAULT_SYSTEM_LIMITS` are in `lib/marketplace-catalog.ts` L936/L963. Each limit is sanitised by `sanitizeLimitNumber` (~L1057). The owner edits them in `app/owner/limits/client-page.tsx`.
- **Marketplace claims.** "Unlimited Multi-Branch" appears in `app/marketplace/data/modules/enterprise.ts` L12 and L45, and in `lib/marketplace-catalog.ts` L50.

---

## Phase 0: Documentation discovery

> **How this serves the primary goal:** Every later phase copies a pattern that already works in this repo, so branches behave like normal workspaces from day one.

Allowed APIs, all already used in the repo:

- **Admin SDK:**
  - `initializeAdmin()` returns `{ db, admin }`;
  - `db.runTransaction`, `db.batch()` (max 500 writes per batch);
  - `admin.auth().verifyIdToken`.
  
  Examples: `lib/server/platform-billing.ts`, `lib/server/ai-guard.ts`.
- **Server actions:** a `'use server'` file exports **only async functions**, with no type re-exports. Breaking this broke Turbopack on 2026-12-19. Copy the shape of `app/actions/platform-config-actions.ts`.
- **Browser token:** `getClientIdToken()` from `@/firebase`.
- **Entitlement:** `isModuleUnlocked(activeAddonIds, status, { suiteId: 'suite_enterprise' })`.

Anti-patterns:

- Do not let the browser write `users/{uid}.businessId` or any billing key.
- Do not add a `branchId` field to existing collections. That is approach B, which was rejected.
- Do not invent Firestore methods. For sums, read the docs for the date range and reuse `computeExecutiveReport`.

## Phase 1: Branch family on the server

> **How this serves the primary goal:** Branches must exist as linked workspaces before anyone can open or switch to one.

**What to implement**

- **Data model:** `businesses/{branchId}` gets `parentBusinessId: <rootId>` and `isBranch: true`. The root gets nothing new; its branches are found with `where('parentBusinessId', '==', rootId)`.
- **Rules (`firestore.rules`):**
  - Add `parentBusinessId` and `isBranch` to `billingKeys()`, so only the server sets them.
  - In `isValidNewBusiness()`, reject `parentBusinessId` and `isBranch` when they come from the browser.
- **New `lib/server/branches.ts`** (no `'use server'`):
  - `listFamily(rootId)` returns the root and its branches.
  - `rootOf(business)` returns `parentBusinessId || id`.
  - `canUseBranches(root)` is `isModuleUnlocked(root.activeAddonIds, root.status, { suiteId: 'suite_enterprise' })`.
- **Index:** add `businesses (parentBusinessId ASC)` to `firestore.indexes.json` if the query needs one.

**Verification**

- Unit tests for `rootOf` and `canUseBranches`.
- Emulator rules test: a browser write of `parentBusinessId` is denied.

**Anti-pattern guard:** branches never nest. A branch's `parentBusinessId` is always the root.

## Phase 2: Billing reaches branches

> **How this serves the primary goal:** A branch must unlock exactly the modules the main business pays for, and lose them when the main business stops paying.

**What to implement**

- In `lib/server/platform-billing.ts`, add `mirrorToBranches(rootId)`. After `updateModule` commits for a root, it copies the root's `activeAddonIds` and `status` to every branch (Admin SDK batch).
- Call it from `updateModule`'s callers (`startTrial`, `createModuleSubscription`, `cancelModule`, `applySubscriptionEvent`, `ownerSetModule`) and from `expireDue`.
- The billing pages refuse to buy for a branch:
  - `startModuleTrialAction` and the checkout action return "Buy from the main business" when `isBranch`;
  - `settings/subscription` and the marketplace show that message inside a branch.

**Verification**

- Unit test: after the root loses `suite_enterprise`, every branch's `activeAddonIds` equals the root's.
- `npm test` and the emulator tests pass.

**Anti-pattern guard:** a branch never gets its own `platformSubscriptions`.

## Phase 3: Create a branch

> **How this serves the primary goal:** This is the "open a new branch in a few clicks" part.

**What to implement**

- **New `app/actions/branch-actions.ts`** (`'use server'`), with `createBranchAction(idToken, { name, copyProducts, copyCustomers })`:
  1. `authenticateMerchantServer` with roles owner and admin. The caller's business must be a root, not a branch.
  2. `canUseBranches(root)` must be true, and the branch count must be below `limits.maxBranches`.
  3. In a transaction, create the branch doc. Copy fields from the signup pattern: `name`, `ownerId = root.ownerId`, `parentBusinessId`, `isBranch`, `currency`, and the mirrored `status` and `activeAddonIds`.
  4. Create member docs `businesses/{branch}/users/{uid}` for the owner and for the caller, with role admin.
  5. Copy in batches of up to 450 writes:
     - products: stock set to 0, sales history not copied;
     - customers: balances and wallet set to 0.
     
     Cap each copy at 5000 docs and say so in the result.
- **`maxBranches`:** add it to `SystemLimitsConfig`, `DEFAULT_SYSTEM_LIMITS` and `sanitizeLimitNumber`, and to the owner limits page.
- **UI:** a "Branches" card in Settings (root only) with a list, a "New branch" dialog (name plus two checkboxes), and a lock card when the business has no Enterprise.

**Verification**

- Unit test for the copy mapping: stock is 0 and balances are 0.
- Action test: without a token it is UNAUTHORIZED; without Enterprise it is refused.
- Browser: create a branch on a test business only.

**Anti-pattern guard:** never copy gateways, WhatsApp tokens, staff or invites into a branch.

## Phase 4: Switch branch

> **How this serves the primary goal:** The owner moves between branches from the top bar without logging out.

**What to implement**

- `switchBranchAction(idToken, targetId)` in `branch-actions.ts`:
  1. Verify the token.
  2. Load the target business. It must be in the same family as the caller's current business.
  3. Check that `businesses/{target}/users/{uid}` exists or that `target.ownerId == uid`.
  4. Use the Admin SDK to set `users/{uid}.businessId = targetId` and `role` from the member doc.
  
  Platform owners keep their existing path.
- **Switcher:** a branch switcher in the `layout-shell.tsx` header (~L203-267), shown only when the family has more than one business. On success, do a hard reload (`window.location.assign('/dashboard')`) so every listener reopens on the new workspace.

**Verification**

- Action test: switching to a business outside the family is FORBIDDEN, and so is switching without a member doc.
- Browser: switching changes the name in the header, and the data on the dashboard comes from the branch.

**Anti-pattern guard:** do not relax the users `update` rule. The switch stays server-only.

## Phase 5: Combined report

> **How this serves the primary goal:** The owner sees all branches' sales and cash in one place.

**What to implement**

- `getBranchSummaryAction(idToken, range)`:
  - Root admin or owner only.
  - For each family business, read `cashbook` and `orders` for the range (Admin SDK, filtered by date) and run `computeExecutiveReport`.
  - Return per-branch totals (inflow, outflow, orders, revenue) and a grand total.
- **Page `/branches/report`:** one table with a row per branch and a total row, plus a range picker that reuses the dashboard ranges. Add it to `PAID_ROUTES` in `lib/module-entitlement.ts` with `suite_enterprise`.

**Verification**

- Unit test: the sum of the branch rows equals the total row.
- Browser on a two-branch test family.

**Anti-pattern guard:** do not load every collection; read only cashbook and orders for the range.

## Phase 6: Marketplace text and verification

> **How this serves the primary goal:** Customers are promised exactly what now works, and nothing existing breaks.

**What to implement**

- Update the Enterprise claim in `enterprise.ts` L12/L45 and `marketplace-catalog.ts` L50, and in the Firestore `system/config/marketplace/suite_enterprise` doc if it holds the text (back it up first). Use "Unlimited" or "up to N", per the decision above.

**Verification**

- `npx tsc --noEmit`, `npx next lint`, `npm test`, `npm run test:emulator`, `npm run build`.
- Grep: `rg "businessId:" src/app --glob '*.tsx'` shows no new browser writes of a profile's `businessId`.
- Browser:
  - a non-Enterprise business sees the lock card;
  - an Enterprise test business creates a branch, switches to it and back, and sees the combined report;
  - a branch staff member cannot open the root's data.

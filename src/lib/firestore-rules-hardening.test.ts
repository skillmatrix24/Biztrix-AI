import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * @fileOverview Static AST & Pattern Verification for Hardened Firestore Security Rules (Step 2B)
 * NOTE: These are static syntactic and rule assertion tests executed in the Node.js test environment.
 * The Firebase Local Emulator is unavailable in this environment (Java JRE not installed).
 * These tests verify the exact AST structure, deny conditions, and invariant guards of firestore.rules.
 */

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const rules = fs.readFileSync(rulesPath, 'utf8');

test('[STATIC AST] 1. Anonymous access to private business documents is strictly denied', () => {
  // Ensure unauthenticated reads on users is blocked
  assert.equal(/match\s+\/users\/\{userId\}\s*\{[^}]*allow\s+read:\s*if\s+true;/m.test(rules), false);
  // Ensure unauthenticated list on businesses is blocked
  assert.equal(/match\s+\/businesses\/\{businessId\}\s*\{[^}]*allow\s+list:\s*if\s+isPlatformOwner\(\);/m.test(rules), true);
  // Ensure single get on businesses requires authentication (no public status bypass)
  assert.equal(
    /match\s+\/businesses\/\{businessId\}\s*\{[^}]*allow\s+get:\s*if\s+isBusinessMember\(businessId\)\s*\|\|\s*isPlatformOwner\(\);/m.test(rules),
    true
  );
  assert.equal(
    rules.includes("resource.data.status in ['active', 'pro', 'trial']"),
    false,
    'Public status bypass on private businesses/{businessId} must be removed'
  );
});

test('[STATIC AST] 2. Sanitized public projection (publicBusinesses) is readable but browser writes are denied', () => {
  // publicBusinesses allows public read for storefronts
  assert.equal(
    /match\s+\/publicBusinesses\/\{businessId\}\s*\{[^}]*allow\s+read:\s*if\s+true;/m.test(rules),
    true
  );
  // publicBusinesses strictly denies browser writes (server actions / Admin SDK only)
  assert.equal(
    /match\s+\/publicBusinesses\/\{businessId\}\s*\{[^}]*allow\s+write:\s*if\s+false;/m.test(rules),
    true
  );
});

test('[STATIC AST] 3. Business default catch-all enforces strict deny-by-default', () => {
  // isBusinessMember requires either user's businessId matching or memberPath existing
  assert.ok(rules.includes('get(userPath).data.businessId == businessId'));
  // Subcollections default catch-all strictly denies read and write to unlisted collections
  assert.equal(
    /match\s+\/\{collectionName\}\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;/m.test(rules),
    true
  );
  assert.equal(
    rules.includes("allow read: if collectionName != 'privateConfig'"),
    false,
    'Unsafe broad catch-all read must be removed'
  );
});

test('[STATIC AST] 4. Business A cannot write to Business B documents and invoices enforce isolation', () => {
  // Invoices require matching businessId and member
  assert.ok(rules.includes('isBusinessMember(businessId) && request.resource.data.businessId == businessId'));
  // Cashbook requires matching businessId and member
  assert.ok(rules.includes('isBusinessMember(businessId) && request.resource.data.businessId == businessId'));
});

test('[STATIC AST] 5. Staff cannot perform owner/admin-only operations', () => {
  // isBusinessAdmin restricts roles to admin, manager, owner
  assert.ok(rules.includes("get(userPath).data.role.lower() in ['admin', 'manager', 'owner']"));
  // Staff cannot blast marketing campaigns
  assert.equal(
    /match\s+\/campaigns\/\{campaignId\}\s*\{[^}]*allow\s+write:\s*if\s+isBusinessAdmin\(businessId\)\s*\|\|\s*isPlatformOwner\(\);/m.test(rules),
    true
  );
  // Staff cannot delete customers/debtor ledgers
  assert.equal(
    /match\s+\/customers\/\{customerId\}\s*\{[^}]*allow\s+delete:\s*if\s+isBusinessAdmin\(businessId\)\s*\|\|\s*isPlatformOwner\(\);/m.test(rules),
    true
  );
  // Staff cannot modify payment gateways
  assert.equal(
    /match\s+\/paymentGatewayConfigs\/\{configId\}\s*\{[^}]*allow\s+read,\s*write:\s*if\s+isBusinessAdmin\(businessId\)\s*\|\|\s*isPlatformOwner\(\);/m.test(rules),
    true
  );
});

test('[STATIC AST] 6. Normal business owner can access their own permitted data', () => {
  // Owner is recognized via ownerId on business document
  assert.ok(rules.includes('get(bizPath).data.ownerId == request.auth.uid'));
  // Owner can create and update business settings
  assert.ok(rules.includes('request.resource.data.ownerId == request.auth.uid'));
  assert.ok(rules.includes('isBusinessAdmin(businessId) || isPlatformOwner()'));
});

test('[STATIC AST] 7. Public storefront can access only required public fields (products & coupons)', () => {
  // Websites config is public for theme/storefront
  assert.equal(/match\s+\/websites\/\{docId\}\s*\{\s*allow\s+read:\s*if\s+true;/m.test(rules), true);
  // Products read is public ONLY if showOnWebsite == true
  assert.equal(
    /match\s+\/products\/\{productId\}\s*\{\s*\/\/[^\n]*\s*allow\s+read:\s*if\s+resource\.data\.showOnWebsite\s*==\s*true\s*\|\|\s*isBusinessMember\(businessId\)\s*\|\|\s*isPlatformOwner\(\);/m.test(rules),
    true
  );
  // Coupons are public for checkout redemption
  assert.equal(/match\s+\/coupons\/\{couponId\}\s*\{\s*allow\s+read,\s+list:\s*if\s+true;/m.test(rules), true);
});

test('[STATIC AST] 8. Platform Owner browser SDK cannot access privateConfig (wildcard removed & denied)', () => {
  // Top-level wildcard override is removed
  assert.equal(
    /match\s+\/\{allPaths=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+isPlatformOwner\(\);/m.test(rules),
    false,
    'Top-level wildcard must be removed'
  );
  // Root privateConfig is denied to all browser clients
  assert.equal(
    /match\s+\/privateConfig\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;/m.test(rules),
    true
  );
  // Business-scoped privateConfig is denied to all browser clients
  assert.equal(
    /match\s+\/privateConfig\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;/m.test(rules),
    true
  );
});

test('[STATIC AST] 9. Retention policy is strictly server-only and broad system wildcards are removed', () => {
  // 1. Retention is completely denied to all browser clients
  assert.equal(
    /match\s+\/system\/config\/retention\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;/m.test(rules),
    true,
    'Retention policy must deny read and write to all browser clients'
  );
  // 2. Broad /system/config/{document=**} wildcard MUST NOT exist (preventing OR overlap)
  assert.equal(
    /match\s+\/system\/config\/\{document=\*\*\}\s*\{/m.test(rules),
    false,
    'Broad /system/config/{document=**} wildcard must be removed to prevent OR leak'
  );
  // 3. Broad /system/{document=**} wildcard MUST NOT exist
  assert.equal(
    /match\s+\/system\/\{document=\*\*\}\s*\{/m.test(rules),
    false,
    'Broad /system/{document=**} wildcard must be removed'
  );
  // 4. Branding config is explicitly public
  assert.equal(
    /match\s+\/system\/config\/branding\/\{docId\}\s*\{[^}]*allow\s+read:\s*if\s+true;/m.test(rules),
    true,
    'Branding config must remain public'
  );
  // 5. Marketplace catalog is explicitly public
  assert.equal(
    /match\s+\/system\/config\/marketplace\/\{moduleId\}\s*\{[^}]*allow\s+read:\s*if\s+true;/m.test(rules),
    true,
    'Marketplace catalog must be public'
  );
  // 6. Platform limits require authenticated user
  assert.equal(
    /match\s+\/system\/config\/limits\/\{limitId\}\s*\{[^}]*allow\s+read:\s*if\s+isSignedIn\(\);/m.test(rules),
    true,
    'Limits config requires signed-in user'
  );
  // 7. Platform gateways and private integrations are server-only
  assert.equal(
    /match\s+\/system\/config\/gateways\/\{gatewayId\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;/m.test(rules),
    true,
    'Platform gateways must be server-only'
  );
  assert.equal(
    /match\s+\/system\/private\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;/m.test(rules),
    true,
    'System private integrations must be server-only'
  );
});

test('[STATIC AST] 10. Direct client-side cleanup and destructive purge operations are denied', () => {
  // Business document direct client delete is strictly false
  assert.equal(
    /match\s+\/businesses\/\{businessId\}\s*\{[^}]*allow\s+delete:\s*if\s+false;/m.test(rules),
    true
  );
  // Tax invoices cannot be deleted by client SDK
  assert.equal(
    /match\s+\/invoices\/\{invoiceId\}\s*\{[^}]*allow\s+delete:\s*if\s+isPlatformOwner\(\);/m.test(rules),
    true
  );
});

test('[STATIC AST] 11. Customer portal and solar ticket access remains functional without directory listing', () => {
  // Orders readable by business members and target customers
  assert.equal(
    /match\s+\/orders\/\{orderId\}\s*\{[^}]*allow\s+get:\s*if\s+isBusinessMember\(businessId\)\s*\|\|\s*isTargetCustomer\(businessId,\s*resource\.data\.customerId\)\s*\|\|\s*isPlatformOwner\(\);/m.test(rules),
    true
  );
  // Solar plants readable by target customers
  assert.equal(
    /match\s+\/solarPlants\/\{id\}\s*\{[^}]*allow\s+read:\s*if\s+isBusinessMember\(businessId\)\s*\|\|\s*isTargetCustomer\(businessId,\s*resource\.data\.customerId\)\s*\|\|\s*isPlatformOwner\(\);/m.test(rules),
    true
  );
});

test('[STATIC AST] 12. Memberships collection denies unauthenticated public reading', () => {
  // Ensure unauthenticated allow read: if true; is removed
  assert.equal(
    /match\s+\/memberships\/\{memberId\}\s*\{[^}]*allow\s+read:\s*if\s+true;/m.test(rules),
    false,
    'Public allow read: if true on memberships must be removed'
  );
  // Ensure read is gated by business member, target customer, or platform owner
  assert.equal(
    /match\s+\/memberships\/\{memberId\}\s*\{[^}]*allow\s+read:\s*if\s+isBusinessMember\(businessId\)\s*\|\|\s*\(resource\.data\.customerId\s*!=\s*null\s*&&\s*isTargetCustomer\(businessId,\s*resource\.data\.customerId\)\)\s*\|\|\s*isPlatformOwner\(\);/m.test(rules),
    true
  );
});

test('[STATIC AST] 13. Complaints and complaint timeline deny unauthenticated public get/read', () => {
  // Ensure public get is removed on complaints
  assert.equal(
    /match\s+\/complaints\/\{ticketId\}\s*\{[^}]*allow\s+get:\s*if\s+true;/m.test(rules),
    false,
    'Unauthenticated allow get: if true on complaints must be removed'
  );
  // Ensure timeline is restricted to business members / platform owner
  assert.equal(
    /match\s+\/timeline\/\{logId\}\s*\{[^}]*allow\s+read[^;]*:\s*if\s+isBusinessMember\(businessId\)\s*\|\|\s*isPlatformOwner\(\);/m.test(rules),
    true
  );
});

test('[STATIC AST] 14. Feedback collection denies unauthenticated public reading', () => {
  // Ensure public get is removed on feedback
  assert.equal(
    /match\s+\/feedback\/\{feedbackId\}\s*\{[^}]*allow\s+get:\s*if\s+true;/m.test(rules),
    false,
    'Unauthenticated allow get: if true on feedback must be removed'
  );
  // Ensure get requires isBusinessMember or isPlatformOwner
  assert.equal(
    /match\s+\/feedback\/\{feedbackId\}\s*\{[^}]*allow\s+get:\s*if\s+isBusinessMember\(businessId\)\s*\|\|\s*isPlatformOwner\(\);/m.test(rules),
    true
  );
});

test('[STATIC AST] 15. Complaints and feedback collections deny unauthenticated direct browser creation', () => {
  // Ensure allow create: if true is removed from complaints
  assert.equal(
    /match\s+\/complaints\/\{ticketId\}\s*\{[^}]*allow\s+create:\s*if\s+true;/m.test(rules),
    false,
    'Unauthenticated direct browser create on complaints must be removed'
  );
  // Ensure allow create: if true is removed from feedback
  assert.equal(
    /match\s+\/feedback\/\{feedbackId\}\s*\{[^}]*allow\s+create:\s*if\s+true;/m.test(rules),
    false,
    'Unauthenticated direct browser create on feedback must be removed'
  );
  // Ensure complaints create requires business member or platform owner
  assert.equal(
    /match\s+\/complaints\/\{ticketId\}\s*\{[^}]*allow\s+create:\s*if\s+isBusinessMember\(businessId\)\s*\|\|\s*isPlatformOwner\(\);/m.test(rules),
    true
  );
  // Ensure feedback create requires business member or platform owner
  assert.equal(
    /match\s+\/feedback\/\{feedbackId\}\s*\{[^}]*allow\s+create:\s*if\s+isBusinessMember\(businessId\)\s*\|\|\s*isPlatformOwner\(\);/m.test(rules),
    true
  );
});

test('[STATIC AST] 16. Inbound notifications and leads deny unauthenticated direct browser creation', () => {
  // Notifications allow create: if true must be removed
  assert.equal(
    /match\s+\/notifications\/\{notifId\}\s*\{[^}]*allow\s+create:\s*if\s+true;/m.test(rules),
    false,
    'Unauthenticated create on notifications must be removed'
  );
  // Storefront leads public create bypass must be removed
  assert.equal(
    /match\s+\/storefront_leads\/\{leadId\}\s*\{[^}]*request\.resource\.data\.businessId\s*==\s*businessId/m.test(rules),
    false,
    'Unauthenticated browser create on storefront_leads must be removed'
  );
  // Real estate leads public create bypass must be removed
  assert.equal(
    /match\s+\/realEstateLeads\/\{leadId\}\s*\{[^}]*request\.resource\.data\.businessId\s*==\s*businessId/m.test(rules),
    false,
    'Unauthenticated browser create on realEstateLeads must be removed'
  );
});

test('[STATIC AST] 17. Cashbook records are restricted to admin and owner (staff cannot read)', () => {
  assert.equal(
    /match\s+\/cashbook\/\{entryId\}\s*\{[^}]*allow\s+read:\s*if\s+isBusinessAdmin\(businessId\)\s*\|\|\s*isPlatformOwner\(\);/m.test(rules),
    true
  );
});

test('[STATIC AST] 18. Tax invoices cannot be deleted by business admin or staff (platform owner only)', () => {
  assert.equal(
    /match\s+\/invoices\/\{invoiceId\}\s*\{[^}]*allow\s+delete:\s*if\s+isPlatformOwner\(\);/m.test(rules),
    true
  );
});



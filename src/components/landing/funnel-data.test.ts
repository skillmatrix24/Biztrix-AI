import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FUNNEL_STAGES,
  MODULE_CATALOG,
  OFFICIAL_19_MODULES,
  FRAGMENTED_TOOL_OPTIONS,
  calculateFunnelBundleEstimate,
} from './funnel-data';

test('FUNNEL_STAGES covers all 5 sequential revenue stages with connected modules', () => {
  assert.equal(FUNNEL_STAGES.length, 5);
  const steps = FUNNEL_STAGES.map((s) => s.step);
  assert.deepEqual(steps, ['01', '02', '03', '04', '05']);

  for (const stage of FUNNEL_STAGES) {
    assert.ok(stage.modules.length >= 3, `Stage ${stage.id} should connect at least 3 modules`);
    assert.ok(stage.flowSteps.length >= 3, `Stage ${stage.id} should have 3 flow steps`);
    for (const mod of stage.modules) {
      assert.ok(mod.route.startsWith('/'), `Module route ${mod.route} must be an internal path`);
    }
  }
});

test('MODULE_CATALOG represents every core, growth, operations, and industry vertical suite', () => {
  const ids = new Set(MODULE_CATALOG.map((m) => m.id));
  const expectedIds = [
    'core_billing_inventory',
    'suite_growth',
    'suite_loyalty',
    'feat_store',
    'suite_intelligence',
    'suite_backoffice',
    'suite_support',
    'feat_branding',
    'suite_solar',
    'suite_property',
  ];

  for (const id of expectedIds) {
    assert.ok(ids.has(id), `Expected module ${id} to be present in funnel catalog`);
  }
});

test('calculateFunnelBundleEstimate accurately computes monthly and annual savings', () => {
  assert.deepEqual(calculateFunnelBundleEstimate([]), {
    separateMonthly: 0,
    biztrixMonthly: 0,
    monthlySavings: 0,
    annualSavings: 0,
  });

  const allIds = FRAGMENTED_TOOL_OPTIONS.map((t) => t.id);
  const fullEstimate = calculateFunnelBundleEstimate(allIds);
  // 1200 + 2500 + 1800 + 2000 + 3000 + 1500 = 12000
  // 0 + 999 + 799 + 899 + 1499 + 699 = 4895
  assert.equal(fullEstimate.separateMonthly, 12000);
  assert.equal(fullEstimate.biztrixMonthly, 4895);
  assert.equal(fullEstimate.monthlySavings, 7105);
  assert.equal(fullEstimate.annualSavings, 7105 * 12);
});

test('OFFICIAL_19_MODULES contains exactly 19 configured business modules with valid metadata and routes', () => {
  assert.equal(OFFICIAL_19_MODULES.length, 19, 'Must have exactly 19 official modules');

  const numbers = OFFICIAL_19_MODULES.map((m) => m.number);
  const expectedNumbers = Array.from({ length: 19 }, (_, i) => i + 1);
  assert.deepEqual(numbers, expectedNumbers, 'Module numbers must be 1 to 19 sequentially');

  const validCategories = new Set([
    'Core OS',
    'Sales & Billing',
    'Finance & Ops',
    'Growth & CRM',
    'Industry Suites',
  ]);

  const validStatuses = new Set(['Included in Base', 'Add-on', 'Pro Suite']);

  const expectedIds = [
    'mod_dashboard',
    'mod_billing',
    'mod_invoices_eway',
    'mod_quotations',
    'mod_crm_leads',
    'mod_party_directories',
    'mod_inventory',
    'mod_staff_attendance',
    'mod_staff_payroll',
    'mod_accounting_cashbook',
    'mod_customer_support',
    'mod_loyalty_rewards',
    'mod_whatsapp_automation',
    'mod_storefront_funnels',
    'mod_fixed_expenses',
    'mod_projects_tasks',
    'mod_real_estate',
    'mod_solar_engineering',
    'mod_settings_rbac',
  ];

  const actualIds = OFFICIAL_19_MODULES.map((m) => m.id);
  assert.deepEqual(actualIds, expectedIds, 'Module IDs must match 19 RBAC modules');

  for (const item of OFFICIAL_19_MODULES) {
    assert.ok(item.name.length > 3, `Module ${item.id} must have a name`);
    assert.ok(validCategories.has(item.category), `Module ${item.id} has invalid category: ${item.category}`);
    assert.ok(validStatuses.has(item.statusLabel), `Module ${item.id} has invalid statusLabel: ${item.statusLabel}`);
    assert.ok(item.route.startsWith('/'), `Module ${item.id} route must start with /`);
    assert.ok(item.marketplaceHref.startsWith('/'), `Module ${item.id} marketplaceHref must start with /`);
    assert.ok(item.summary.length > 20, `Module ${item.id} summary must be descriptive`);
    assert.ok(item.highlights.length >= 2, `Module ${item.id} must have at least 2 highlights`);
    assert.ok(item.iconName.length > 0, `Module ${item.id} must have an iconName`);
  }
});


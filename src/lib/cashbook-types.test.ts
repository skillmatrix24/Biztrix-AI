import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_CASHBOOK_TYPES,
  resolveTenantCashbookTypes,
  isDebitOrPurchaseEntry,
} from "./cashbook-types";

describe("Cashbook Types & Tenant Defaults", () => {
  it("provides Credit(increase), Debit(decrease), NC(decrease), Due(decrease) as defaults", () => {
    assert.equal(DEFAULT_CASHBOOK_TYPES.length, 4);

    const credit = DEFAULT_CASHBOOK_TYPES.find((t) => t.name === "Credit");
    assert.ok(credit);
    assert.equal(credit.impact, "increase");

    const debit = DEFAULT_CASHBOOK_TYPES.find((t) => t.name === "Debit");
    assert.ok(debit);
    assert.equal(debit.impact, "decrease");

    const nc = DEFAULT_CASHBOOK_TYPES.find((t) => t.name === "NC");
    assert.ok(nc);
    assert.equal(nc.impact, "decrease");

    const due = DEFAULT_CASHBOOK_TYPES.find((t) => t.name === "Due");
    assert.ok(due);
    assert.equal(due.impact, "decrease");
  });

  it("resolveTenantCashbookTypes returns all 4 defaults when tenant has undefined or empty config", () => {
    const resEmpty = resolveTenantCashbookTypes([]);
    assert.equal(resEmpty.length, 4);
    assert.deepEqual(
      resEmpty.map((t) => `${t.name}(${t.impact})`),
      [
        "Credit(increase)",
        "Debit(decrease)",
        "NC(decrease)",
        "Due(decrease)",
      ]
    );

    const resUndefined = resolveTenantCashbookTypes(undefined);
    assert.equal(resUndefined.length, 4);
  });

  it("resolveTenantCashbookTypes backfills missing defaults when tenant only has legacy Credit & Debit", () => {
    const legacy = ["Credit", "Debit"];
    const resolved = resolveTenantCashbookTypes(legacy);
    assert.equal(resolved.length, 4);
    const names = resolved.map((t) => t.name);
    assert.ok(names.includes("Credit"));
    assert.ok(names.includes("Debit"));
    assert.ok(names.includes("NC"));
    assert.ok(names.includes("Due"));
  });

  it("resolveTenantCashbookTypes preserves tenant custom options while retaining defaults", () => {
    const customTypes = [
      { name: "Credit", impact: "increase" },
      { name: "Debit", impact: "decrease" },
      { name: "Bank Transfer", impact: "none" },
    ];
    const resolved = resolveTenantCashbookTypes(customTypes);
    assert.equal(resolved.length, 5); // Credit, Debit, Bank Transfer + NC, Due
    assert.ok(resolved.some((t) => t.name === "Bank Transfer"));
    assert.ok(resolved.some((t) => t.name === "NC"));
    assert.ok(resolved.some((t) => t.name === "Due"));
  });

  it("isDebitOrPurchaseEntry accurately flags debit and purchase entries and ignores credit", () => {
    assert.equal(isDebitOrPurchaseEntry("debit"), true);
    assert.equal(isDebitOrPurchaseEntry("Debit"), true);
    assert.equal(isDebitOrPurchaseEntry("credit", "Purchase"), true);
    assert.equal(isDebitOrPurchaseEntry("credit", "Sales"), false);
    assert.equal(isDebitOrPurchaseEntry("nc"), false);
    assert.equal(isDebitOrPurchaseEntry("due"), false);
  });
});

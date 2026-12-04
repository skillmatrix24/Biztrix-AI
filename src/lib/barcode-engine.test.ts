import test from "node:test";
import assert from "node:assert/strict";
import {
  sanitizeCode128Text,
  encodeCode128B,
  generateCode128Svg,
  expandBarcodePrintItems,
  computeSheetMetrics,
  getLabelPreset,
  generatePrintDocumentHtml,
  type BarcodePrintItem,
} from "./barcode-engine";

test("sanitizeCode128Text: handles valid input, trims, and fallbacks on empty", () => {
  assert.equal(sanitizeCode128Text("SKU-10023"), "SKU-10023");
  assert.equal(sanitizeCode128Text("  890123456789  "), "890123456789");
  assert.equal(sanitizeCode128Text(""), "000000");
  assert.equal(sanitizeCode128Text("   "), "000000");
});

test("encodeCode128B: encodes text with Start B (104), correct checksum, and Stop (106)", () => {
  // Test with a simple string "1" (ASCII 49 -> value 49 - 32 = 17)
  // Checksum calculation: (104 + 17 * 1) % 103 = 121 % 103 = 18
  const encoded = encodeCode128B("1");
  assert.equal(encoded[0], 104); // Start B
  assert.equal(encoded[1], 17);  // '1'
  assert.equal(encoded[2], 18);  // Checksum
  assert.equal(encoded[3], 106); // Stop code
  assert.equal(encoded.length, 4);
});

test("generateCode128Svg: generates valid SVG with black bars", () => {
  const svg = generateCode128Svg("SKU-999");
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  assert.match(svg, /<rect /);
  assert.match(svg, /fill="#000000"/);
  assert.match(svg, /<\/svg>$/);
});

test("expandBarcodePrintItems: correctly expands multiple items with copy counts", () => {
  const items: BarcodePrintItem[] = [
    { id: "1", sku: "SKU-A", name: "Shirt", mrp: 500, salePrice: 450, copies: 3 },
    { id: "2", sku: "SKU-B", name: "Pants", mrp: 1200, salePrice: 999, copies: 2 },
    { id: "3", sku: "SKU-C", name: "Socks", mrp: 100, salePrice: 99, copies: 0 },
  ];

  const expanded = expandBarcodePrintItems(items);
  assert.equal(expanded.length, 5); // 3 + 2 + 0
  assert.equal(expanded[0].sku, "SKU-A");
  assert.equal(expanded[1].sku, "SKU-A");
  assert.equal(expanded[2].sku, "SKU-A");
  assert.equal(expanded[3].sku, "SKU-B");
  assert.equal(expanded[4].sku, "SKU-B");
});

test("computeSheetMetrics: calculates pages, last page count, and wasted slots", () => {
  // 24 labels per page (A4 24-up)
  // 24 items -> exactly 1 page, 0 unused
  const exact = computeSheetMetrics(24, 24);
  assert.equal(exact.totalPages, 1);
  assert.equal(exact.stickersOnLastPage, 24);
  assert.equal(exact.unusedSlots, 0);
  assert.equal(exact.isExactFit, true);

  // 30 items -> 2 pages, 6 on page 2, 18 unused
  const partial = computeSheetMetrics(30, 24);
  assert.equal(partial.totalPages, 2);
  assert.equal(partial.stickersOnLastPage, 6);
  assert.equal(partial.unusedSlots, 18);
  assert.equal(partial.isExactFit, false);

  // 0 items
  const zero = computeSheetMetrics(0, 24);
  assert.equal(zero.totalPages, 0);
  assert.equal(zero.unusedSlots, 0);
});

test("generatePrintDocumentHtml: produces complete HTML with page and sticker styles", () => {
  const preset = getLabelPreset("a4_24");
  const items: BarcodePrintItem[] = [
    { id: "p1", sku: "TSHIRT-RED", name: "Cotton Red T-Shirt", mrp: 799, salePrice: 599, copies: 2 },
  ];

  const html = generatePrintDocumentHtml({
    items,
    preset,
    businessName: "GINGER LEAF STORE",
    currencySymbol: "₹",
    showBusinessName: true,
    showMrp: true,
    showPrice: true,
    showSku: true,
  });

  assert.match(html, /<!DOCTYPE html>/);
  assert.match(html, /@page/);
  assert.match(html, /A4 portrait/);
  assert.match(html, /GINGER LEAF STORE/);
  assert.match(html, /Cotton Red T-Shirt/);
  assert.match(html, /TSHIRT-RED/);
  assert.match(html, /MRP: ₹799/);
  assert.match(html, /SALE: ₹599/);
});

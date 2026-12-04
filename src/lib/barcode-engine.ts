/**
 * Enterprise Retail Barcode Generator & Label Printing Engine
 * Generates standards-compliant Code-128 barcodes and isolated A4 / Thermal sticker print jobs.
 */

// Standard Code 128 Symbol Width Patterns (Values 0 to 106)
const CODE128_PATTERNS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213", // 0 - 9
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132", // 10 - 19
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211", // 20 - 29
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313", // 30 - 39
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331", // 40 - 49
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111", // 50 - 59
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214", // 60 - 69
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111", // 70 - 79
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141", // 80 - 89
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141", // 90 - 99
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112"                               // 100 - 106 (106 is Stop)
];

const START_CODE_B = 104;
const STOP_CODE = 106;

/**
 * Sanitizes input string to supported ASCII range (32 to 126) for Code 128 Set B.
 */
export function sanitizeCode128Text(input: string): string {
  if (!input) return "000000";
  // Filter to printable ASCII (32 to 126)
  const clean = input
    .trim()
    .replace(/[^\x20-\x7E]/g, "")
    .slice(0, 32);
  return clean.length > 0 ? clean : "000000";
}

/**
 * Encodes text into Code 128 Set B symbol values including Start B, Checksum, and Stop.
 */
export function encodeCode128B(text: string): number[] {
  const clean = sanitizeCode128Text(text);
  const values: number[] = [START_CODE_B];

  let checkSumTotal = START_CODE_B;

  for (let i = 0; i < clean.length; i++) {
    const charCode = clean.charCodeAt(i);
    const value = charCode - 32;
    values.push(value);
    checkSumTotal += value * (i + 1);
  }

  const checkDigit = checkSumTotal % 103;
  values.push(checkDigit);
  values.push(STOP_CODE);

  return values;
}

/**
 * Generates an SVG string of a compliant Code 128 barcode.
 */
export function generateCode128Svg(
  text: string,
  options: {
    height?: number;
    moduleWidth?: number;
    quietZone?: boolean;
    barColor?: string;
  } = {}
): string {
  const {
    height = 36,
    moduleWidth = 2,
    quietZone = true,
    barColor = "#000000",
  } = options;

  const symbolValues = encodeCode128B(text);
  const quietModules = quietZone ? 10 : 2;

  // Compute total modules
  let totalModules = quietModules * 2;
  const patternList: string[] = [];

  for (const sym of symbolValues) {
    const pattern = CODE128_PATTERNS[sym] || CODE128_PATTERNS[0];
    patternList.push(pattern);
    for (const w of pattern) {
      totalModules += parseInt(w, 10);
    }
  }

  const totalWidth = totalModules * moduleWidth;

  // Build SVG rect paths
  let currentX = quietModules * moduleWidth;
  const rects: string[] = [];

  for (let sIdx = 0; sIdx < patternList.length; sIdx++) {
    const pattern = patternList[sIdx];
    let isBar = true; // Every pattern starts with a bar
    for (let pIdx = 0; pIdx < pattern.length; pIdx++) {
      const widthUnits = parseInt(pattern[pIdx], 10);
      const pixelWidth = widthUnits * moduleWidth;

      if (isBar) {
        rects.push(
          `<rect x="${currentX.toFixed(1)}" y="0" width="${pixelWidth.toFixed(1)}" height="${height}" fill="${barColor}" />`
        );
      }
      currentX += pixelWidth;
      isBar = !isBar; // Alternate bar and space
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} ${height}" width="100%" height="${height}" preserveAspectRatio="none" style="display:block;">${rects.join("")}</svg>`;
}

// --- STANDARD STICKER PRESETS ---

export type BarcodeLabelPreset =
  | "a4_24"
  | "a4_40"
  | "a4_65"
  | "thermal_50x25"
  | "thermal_38x25"
  | "thermal_100x50";

export interface LabelPresetConfig {
  id: BarcodeLabelPreset;
  name: string;
  category: "a4_sheet" | "thermal_roll";
  cols: number;
  rows: number;
  labelsPerPage: number;
  labelWidthMm: number;
  labelHeightMm: number;
  horizontalGapMm: number;
  verticalGapMm: number;
  topMarginMm: number;
  leftMarginMm: number;
  pageWidthMm: number;
  pageHeightMm: number;
  description: string;
}

export const BARCODE_LABEL_PRESETS: LabelPresetConfig[] = [
  {
    id: "a4_24",
    name: "A4 Sheet (24 Labels · 3x8)",
    category: "a4_sheet",
    cols: 3,
    rows: 8,
    labelsPerPage: 24,
    labelWidthMm: 64,
    labelHeightMm: 33.9,
    horizontalGapMm: 2.5,
    verticalGapMm: 0,
    topMarginMm: 13,
    leftMarginMm: 7,
    pageWidthMm: 210,
    pageHeightMm: 297,
    description: "Standard Indian retail Avery/Desmat 24-up sticker sheet",
  },
  {
    id: "a4_40",
    name: "A4 Sheet (40 Labels · 4x10)",
    category: "a4_sheet",
    cols: 4,
    rows: 10,
    labelsPerPage: 40,
    labelWidthMm: 48.5,
    labelHeightMm: 25.4,
    horizontalGapMm: 2.0,
    verticalGapMm: 0,
    topMarginMm: 21.5,
    leftMarginMm: 4,
    pageWidthMm: 210,
    pageHeightMm: 297,
    description: "Compact labels for small items, pharmacy, cosmetics, or accessories",
  },
  {
    id: "a4_65",
    name: "A4 Sheet (65 Labels · 5x13)",
    category: "a4_sheet",
    cols: 5,
    rows: 13,
    labelsPerPage: 65,
    labelWidthMm: 38.1,
    labelHeightMm: 21.2,
    horizontalGapMm: 2.0,
    verticalGapMm: 0,
    topMarginMm: 10.7,
    leftMarginMm: 4.8,
    pageWidthMm: 210,
    pageHeightMm: 297,
    description: "High-density barcode stickers for mini packaging & jewelry",
  },
  {
    id: "thermal_50x25",
    name: "Thermal Roll (50mm x 25mm · 2x1 Inch)",
    category: "thermal_roll",
    cols: 1,
    rows: 1,
    labelsPerPage: 1,
    labelWidthMm: 50,
    labelHeightMm: 25,
    horizontalGapMm: 0,
    verticalGapMm: 3,
    topMarginMm: 0,
    leftMarginMm: 0,
    pageWidthMm: 50,
    pageHeightMm: 25,
    description: "Most popular 2-inch thermal sticker roll (TVS, Zebra, Xprinter)",
  },
  {
    id: "thermal_38x25",
    name: "Thermal Roll (38mm x 25mm)",
    category: "thermal_roll",
    cols: 1,
    rows: 1,
    labelsPerPage: 1,
    labelWidthMm: 38,
    labelHeightMm: 25,
    horizontalGapMm: 0,
    verticalGapMm: 3,
    topMarginMm: 0,
    leftMarginMm: 0,
    pageWidthMm: 38,
    pageHeightMm: 25,
    description: "Compact 1.5-inch thermal roll for grocery & apparel tags",
  },
  {
    id: "thermal_100x50",
    name: "Thermal Roll (100mm x 50mm · 4x2 Inch)",
    category: "thermal_roll",
    cols: 1,
    rows: 1,
    labelsPerPage: 1,
    labelWidthMm: 100,
    labelHeightMm: 50,
    horizontalGapMm: 0,
    verticalGapMm: 3,
    topMarginMm: 0,
    leftMarginMm: 0,
    pageWidthMm: 100,
    pageHeightMm: 50,
    description: "Large shipping, warehouse box & outer carton labels",
  },
];

export function getLabelPreset(id: BarcodeLabelPreset): LabelPresetConfig {
  const found = BARCODE_LABEL_PRESETS.find((p) => p.id === id);
  return found || BARCODE_LABEL_PRESETS[0];
}

// --- MULTI-SKU PRINT BATCH LOGIC ---

export interface BarcodePrintItem {
  id: string;
  sku: string;
  barcode?: string;
  name: string;
  mrp: number;
  salePrice: number;
  stock?: number;
  copies: number;
}

/**
 * Expands a batch of items with individual quantities into sequential printable stickers.
 */
export function expandBarcodePrintItems(items: BarcodePrintItem[]): BarcodePrintItem[] {
  const result: BarcodePrintItem[] = [];
  for (const item of items) {
    const count = Math.max(0, Math.floor(Number(item.copies) || 0));
    for (let i = 0; i < count; i++) {
      result.push(item);
    }
  }
  return result;
}

/**
 * Computes sheet and page usage for the print batch.
 */
export function computeSheetMetrics(
  totalStickers: number,
  labelsPerPage: number
): {
  totalPages: number;
  stickersOnLastPage: number;
  unusedSlots: number;
  isExactFit: boolean;
} {
  const total = Math.max(0, totalStickers);
  const perPage = Math.max(1, labelsPerPage);

  if (total === 0) {
    return {
      totalPages: 0,
      stickersOnLastPage: 0,
      unusedSlots: 0,
      isExactFit: true,
    };
  }

  const totalPages = Math.ceil(total / perPage);
  const remainder = total % perPage;
  const stickersOnLastPage = remainder === 0 ? perPage : remainder;
  const unusedSlots = remainder === 0 ? 0 : perPage - remainder;
  const isExactFit = unusedSlots === 0;

  return {
    totalPages,
    stickersOnLastPage,
    unusedSlots,
    isExactFit,
  };
}

// --- ISOLATED PRINT DOCUMENT GENERATOR ---

export interface GeneratePrintDocumentOptions {
  items: BarcodePrintItem[];
  preset: LabelPresetConfig;
  businessName: string;
  currencySymbol: string;
  showBusinessName: boolean;
  showMrp: boolean;
  showPrice: boolean;
  showSku: boolean;
}

/**
 * Generates clean, isolated HTML designed strictly for physical label printing without UI contamination.
 */
export function generatePrintDocumentHtml(options: GeneratePrintDocumentOptions): string {
  const {
    items,
    preset,
    businessName,
    currencySymbol,
    showBusinessName,
    showMrp,
    showPrice,
    showSku,
  } = options;

  const expandedStickers = expandBarcodePrintItems(items);
  const isA4 = preset.category === "a4_sheet";

  // Group stickers into pages if A4 sheet, or continuous items if thermal roll
  const pages: BarcodePrintItem[][] = [];
  if (isA4) {
    for (let i = 0; i < expandedStickers.length; i += preset.labelsPerPage) {
      pages.push(expandedStickers.slice(i, i + preset.labelsPerPage));
    }
  } else {
    // Thermal roll has 1 sticker per page
    for (const sticker of expandedStickers) {
      pages.push([sticker]);
    }
  }

  // Generate HTML for each sticker
  const renderStickerHtml = (item: BarcodePrintItem): string => {
    const code = item.barcode || item.sku || item.id || "000000";
    const barcodeSvg = generateCode128Svg(code, {
      height: isA4 ? 26 : 28,
      moduleWidth: isA4 ? 1.4 : 1.6,
      quietZone: false,
    });

    const hasDiscount = item.mrp > item.salePrice;

    return `
      <div class="sticker-cell">
        <div class="sticker-content">
          ${showBusinessName ? `<div class="store-name">${escapeHtml(businessName || "RETAIL STORE")}</div>` : ""}
          <div class="product-name">${escapeHtml(item.name || "Item")}</div>
          <div class="barcode-wrap">
            <div class="barcode-svg">${barcodeSvg}</div>
            ${showSku ? `<div class="barcode-text"><span>*${escapeHtml(code)}*</span></div>` : ""}
          </div>
          <div class="price-row">
            ${showMrp && hasDiscount ? `<span class="mrp-price">MRP: ${currencySymbol}${item.mrp.toFixed(0)}</span>` : ""}
            ${showPrice ? `<span class="sale-price">SALE: ${currencySymbol}${item.salePrice.toFixed(0)}</span>` : ""}
          </div>
        </div>
      </div>
    `;
  };

  // Build Pages HTML
  const pagesHtml = pages
    .map((pageStickers) => {
      const stickersHtml = pageStickers.map(renderStickerHtml).join("");
      return `
        <div class="print-page ${isA4 ? "a4-sheet" : "thermal-page"}">
          <div class="stickers-grid">
            ${stickersHtml}
          </div>
        </div>
      `;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Barcode Sticker Labels</title>
  <style>
    @page {
      size: ${isA4 ? "A4 portrait" : `${preset.labelWidthMm}mm ${preset.labelHeightMm}mm`};
      margin: 0;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    body {
      background: #ffffff;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      color: #000000;
    }
    .print-page {
      page-break-after: always;
      break-after: page;
      overflow: hidden;
      background: #ffffff;
    }
    .print-page:last-child {
      page-break-after: avoid;
      break-after: avoid;
    }

    /* A4 Sheet Layout */
    .a4-sheet {
      width: 210mm;
      height: 297mm;
      padding-top: ${preset.topMarginMm}mm;
      padding-left: ${preset.leftMarginMm}mm;
      padding-right: ${preset.leftMarginMm}mm;
    }
    .a4-sheet .stickers-grid {
      display: grid;
      grid-template-columns: repeat(${preset.cols}, ${preset.labelWidthMm}mm);
      grid-template-rows: repeat(${preset.rows}, ${preset.labelHeightMm}mm);
      column-gap: ${preset.horizontalGapMm}mm;
      row-gap: ${preset.verticalGapMm}mm;
    }

    /* Thermal Roll Layout */
    .thermal-page {
      width: ${preset.labelWidthMm}mm;
      height: ${preset.labelHeightMm}mm;
      padding: 1.5mm 2mm;
    }
    .thermal-page .stickers-grid {
      width: 100%;
      height: 100%;
    }

    /* Individual Sticker Box */
    .sticker-cell {
      width: ${preset.labelWidthMm}mm;
      height: ${preset.labelHeightMm}mm;
      padding: 1.5mm 2mm;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      overflow: hidden;
      border: 0.5px dashed transparent; /* Set to dashed on screen, borderless on print */
    }
    .sticker-content {
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      align-items: center;
      text-align: center;
      line-height: 1.1;
    }
    .store-name {
      font-size: 7.5pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      color: #333333;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 95%;
    }
    .product-name {
      font-size: 8.5pt;
      font-weight: 700;
      color: #000000;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 95%;
      margin: 0.5mm 0;
    }
    .barcode-wrap {
      width: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      margin: 0.5mm 0;
    }
    .barcode-svg {
      width: 85%;
      max-width: 52mm;
      height: auto;
    }
    .barcode-text {
      font-family: monospace;
      font-size: 6.5pt;
      letter-spacing: 0.8px;
      font-weight: 600;
      margin-top: 0.5mm;
    }
    .price-row {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 3mm;
      font-size: 7.5pt;
      font-family: monospace;
      margin-top: 0.5mm;
    }
    .mrp-price {
      text-decoration: line-through;
      color: #666666;
      font-size: 7pt;
    }
    .sale-price {
      font-weight: 800;
      color: #000000;
      font-size: 8.5pt;
    }

    @media screen {
      body {
        background: #f1f5f9;
        padding: 20px;
      }
      .print-page {
        margin: 0 auto 20px auto;
        box-shadow: 0 4px 12px rgba(0,0,0,0.1);
        border-radius: 4px;
      }
      .sticker-cell {
        border-color: #cbd5e1;
      }
    }
  </style>
</head>
<body>
  ${pagesHtml}
</body>
</html>`;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Triggers printing using an isolated hidden iframe.
 * Never touches the main window/DOM and prevents any UI leak into print spooler.
 */
export function printBarcodeLabelsIsolated(htmlContent: string): Promise<boolean> {
  return new Promise((resolve) => {
    // Remove any existing print iframe
    const oldIframe = document.getElementById("isolated-barcode-printer-iframe");
    if (oldIframe) {
      oldIframe.remove();
    }

    const iframe = document.createElement("iframe");
    iframe.id = "isolated-barcode-printer-iframe";
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.style.visibility = "hidden";

    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) {
      resolve(false);
      return;
    }

    doc.open();
    doc.write(htmlContent);
    doc.close();

    // Allow browser rendering before triggering print
    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        resolve(true);
      } catch (err) {
        console.error("Isolated print trigger failed:", err);
        resolve(false);
      } finally {
        setTimeout(() => {
          iframe.remove();
        }, 3000);
      }
    }, 450);
  });
}

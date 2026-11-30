/* ============================================================================
 * JSON Invoice & Bill Studio — 100% Client-Side Engine (GitHub Pages Ready)
 * ============================================================================ */

const STORAGE_KEY_PACKS = "json_bill_studio_custom_packs_v1";

const PDFJS_ROOT = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/";
let pdfJsLoading;

function loadPdfJs() {
  if (!pdfJsLoading) {
    pdfJsLoading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = `${PDFJS_ROOT}pdf.min.js`;
      script.crossOrigin = "anonymous";
      script.onload = () => {
        const lib = window.pdfjsLib;
        if (!lib) {
          reject(new Error("PDF reader did not initialize. Reload and try again."));
          return;
        }
        lib.GlobalWorkerOptions.workerSrc = `${PDFJS_ROOT}pdf.worker.min.js`;
        resolve(lib);
      };
      script.onerror = () => reject(new Error("Could not load the PDF reader. Check your connection or import a saved template pack."));
      document.head.appendChild(script);
    }).catch(error => {
      pdfJsLoading = undefined;
      throw error;
    });
  }
  return pdfJsLoading;
}

/* ------------------------ Math & Formatting Helpers ------------------------ */

function toNum(v, fallback = 0) {
  if (v === null || v === undefined || v === "") return fallback;
  const cleaned = String(v).replace(/,/g, "").trim();
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function fmtQty(n) {
  return Number.isInteger(n) ? String(n) : String(round2(n));
}

function formatNumber(val, system = "indian", decimals = 2) {
  const neg = val < 0;
  const absVal = Math.abs(decimals === 2 ? round2(val) : val);
  const fixed = absVal.toFixed(decimals);
  const [intPart, decPart] = fixed.split(".");

  let intFmt = intPart;
  if (system === "indian" && intPart.length > 3) {
    const last3 = intPart.slice(-3);
    let rest = intPart.slice(0, -3);
    const groups = [];
    while (rest.length > 2) {
      groups.unshift(rest.slice(-2));
      rest = rest.slice(0, -2);
    }
    if (rest.length > 0) groups.unshift(rest);
    intFmt = groups.join(",") + "," + last3;
  } else if (system !== "plain") {
    intFmt = Number(intPart).toLocaleString("en-US");
  }

  return (neg ? "-" : "") + (decPart !== undefined ? `${intFmt}.${decPart}` : intFmt);
}

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
  "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
  "Seventeen", "Eighteen", "Nineteen"
];
const TENS = [
  "", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"
];

function twoDigitsWords(n) {
  if (n === 0) return "";
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const r = n % 10;
  return TENS[t] + (r ? " " + ONES[r] : "");
}

function threeDigitsWords(n) {
  if (n === 0) return "";
  const h = Math.floor(n / 100);
  const r = n % 100;
  const parts = [];
  if (h) parts.push(`${ONES[h]} Hundred`);
  if (r) parts.push(twoDigitsWords(r));
  return parts.join(" ");
}

function intToWordsIndian(n, includeAnd = true) {
  if (n === 0) return "Zero";
  const parts = [];
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  const hundred = Math.floor(n / 100);
  const rem = n % 100;

  if (crore) parts.push(`${intToWordsIndian(crore, includeAnd)} Crore`);
  if (lakh) parts.push(`${twoDigitsWords(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigitsWords(thousand)} Thousand`);
  if (hundred) parts.push(`${ONES[hundred]} Hundred`);
  if (rem) {
    parts.push((includeAnd && parts.length > 0 ? "and " : "") + twoDigitsWords(rem));
  }
  return parts.join(" ");
}

function intToWordsInternational(n) {
  if (n === 0) return "Zero";
  const scales = ["", "Thousand", "Million", "Billion"];
  const parts = [];
  let idx = 0;
  while (n > 0) {
    const chunk = n % 1000;
    if (chunk) {
      parts.unshift(`${threeDigitsWords(chunk)} ${scales[idx]}`.trim());
    }
    n = Math.floor(n / 1000);
    idx++;
  }
  return parts.join(" ");
}

function amountToWords(amount, currencyCode = "INR", numberingSystem = "indian") {
  const amt = Math.abs(round2(amount));
  const whole = Math.floor(amt);
  const fraction = Math.round((amt - whole) * 100);

  const map = {
    INR: ["Rupees", "Paise"],
    USD: ["Dollars", "Cents"],
    EUR: ["Euros", "Cents"],
    GBP: ["Pounds", "Pence"]
  };
  const [major, minor] = map[String(currencyCode).toUpperCase()] || [String(currencyCode).toUpperCase(), "Cents"];
  const wholeWords =
    numberingSystem === "indian" ? intToWordsIndian(whole, true) : intToWordsInternational(whole);

  let res = `${major} ${wholeWords}`;
  if (fraction > 0) {
    res += ` and ${twoDigitsWords(fraction)} ${minor}`;
  }
  return `${res} Only`;
}

function parseDates(rawDate) {
  const s = rawDate ? String(rawDate).trim() : new Date().toISOString().slice(0, 10);
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  const dmyMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  let y, m, d;
  if (isoMatch) {
    [, y, m, d] = isoMatch;
  } else if (dmyMatch) {
    [, d, m, y] = dmyMatch;
  } else {
    return { iso: s, dmy: s };
  }
  const dd = String(d).padStart(2, "0");
  const mm = String(m).padStart(2, "0");
  return { iso: `${y}-${mm}-${dd}`, dmy: `${dd}/${mm}/${y}` };
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function amountToWordsEternal(amount) {
  const amt = Math.abs(round2(amount));
  const whole = Math.floor(amt);
  const fraction = Math.round((amt - whole) * 100);
  let res = `${intToWordsIndian(whole, false)} Rupees`;
  if (fraction > 0) {
    res += ` And ${twoDigitsWords(fraction)} Paisa`;
  }
  return `${res} Only`;
}

function formatPlaceOfSupply(rawPos, compact = false) {
  const s = String(rawPos || "").trim().replace(/\s+/g, " ");
  if (!s) return "";
  return compact
    ? s.replace(/\s*\(\s*([^)]+?)\s*\)/g, "($1)")
    : s.replace(/\s*\(\s*([^)]+?)\s*\)/g, " ($1)");
}

function trunc2(val) {
  return Math.floor((val + 1e-7) * 100) / 100;
}

function computeInvoiceContext(orderData, defaults = {}) {
  const company = { ...(defaults.company || {}), ...(orderData.company || {}), ...(orderData.seller || {}) };
  const billing = { ...(defaults.billing || {}), ...(orderData.billing_overrides || {}) };
  const bank = { ...(defaults.bank_details || {}), ...(orderData.bank_details || {}) };

  const currency = orderData.currency_symbol ?? billing.currency_symbol ?? "₹";
  const currencyCode = orderData.currency_code ?? billing.currency_code ?? "INR";
  const numSys = orderData.numbering_system ?? billing.numbering_system ?? "indian";

  const orderNumber = String(orderData.order_number ?? orderData.order_id ?? "ORD-1001");
  const invoiceNumber = String(orderData.invoice_number ?? "INV-1001");
  const dates = parseDates(orderData.date);

  const custRaw = orderData.customer || {};
  const customer = {
    name: custRaw.name || "Sample Customer",
    address: custRaw.address || custRaw.delivery_address || "",
    phone: custRaw.phone || "",
    email: custRaw.email || "",
    gstin: custRaw.gstin || custRaw.tax_id || "",
    place_of_supply: custRaw.place_of_supply || orderData.place_of_supply || ""
  };

  const rawItems = Array.isArray(orderData.items) && orderData.items.length > 0
    ? orderData.items
    : [{ name: "Sample Item", qty: 1, rate: 100 }];

  const taxMode = String(orderData.tax_mode ?? billing.tax_mode ?? "cgst_sgst").toLowerCase();
  const defaultTaxRate = toNum(orderData.tax_rate ?? billing.tax_rate, 0);
  const cgstRate = toNum(orderData.cgst_rate ?? billing.cgst_rate, defaultTaxRate / 2);
  const sgstRate = toNum(orderData.sgst_rate ?? billing.sgst_rate, defaultTaxRate / 2);
  const igstRate = toNum(orderData.igst_rate ?? billing.igst_rate, defaultTaxRate);

  let subtotalNet = 0;
  let totalQty = 0;
  let perItemTaxTotal = 0;
  let hasCode = false;
  let hasUnit = false;
  let hasItemDiscount = false;

  const lineItems = rawItems.map((raw, idx) => {
    const qty = toNum(raw.qty ?? raw.quantity, 1);
    const rate = toNum(raw.rate ?? raw.price ?? raw.unit_price, 0);
    const gross = raw.gross_value !== undefined ? round2(toNum(raw.gross_value)) : round2(qty * rate);
    let disc = round2(toNum(raw.discount, 0));
    if (raw.discount_percent) {
      disc = round2(disc + (gross * toNum(raw.discount_percent)) / 100);
    }
    const net = Math.max(0, round2(gross - disc));
    const itemTaxRate = toNum(raw.tax_rate, 0);
    let itemTaxAmt = 0;
    if (taxMode === "per_item" && itemTaxRate > 0) {
      itemTaxAmt = round2((net * itemTaxRate) / 100);
      perItemTaxTotal = round2(perItemTaxTotal + itemTaxAmt);
    }
    const lineTotal = round2(net + itemTaxAmt);
    subtotalNet = round2(subtotalNet + net);
    totalQty += qty;

    const code = String(raw.code || raw.hsn || raw.sku || "");
    const unit = String(raw.unit || "");
    if (code) hasCode = true;
    if (unit) hasUnit = true;
    if (disc > 0) hasItemDiscount = true;

    const cleanName = String(raw.name || `Item ${idx + 1}`).trim();
    const particulars = /^\d+(\.\d+)?\s*x\s+/i.test(cleanName) ? cleanName : `${fmtQty(qty)} x ${cleanName}`;

    return {
      index: idx + 1,
      name: cleanName,
      particulars,
      description: String(raw.description || ""),
      code,
      unit,
      qty,
      qty_fmt: fmtQty(qty),
      rate,
      rate_fmt: formatNumber(rate, numSys),
      discount: disc,
      discount_fmt: formatNumber(disc, numSys),
      amount: lineTotal,
      amount_fmt: formatNumber(lineTotal, numSys)
    };
  });

  const discPct = toNum(orderData.discount_percent, 0);
  const discFlat = toNum(orderData.discount, 0);
  const billDiscount = discPct > 0
    ? round2((subtotalNet * discPct) / 100 + discFlat)
    : round2(discFlat);
  const discountLabel = discPct > 0 ? `Discount (${fmtQty(discPct)}%)` : "Discount";

  const extraChargeDefs = [
    ["delivery_charge", "Delivery Charge"],
    ["packaging_charge", "Packaging Charge"],
    ["shipping", "Shipping / Handling"],
    ["service_charge", "Service Charge"]
  ];
  const extraCharges = [];
  let extraTotal = 0;
  for (const [key, label] of extraChargeDefs) {
    const amt = round2(toNum(orderData[key] ?? billing[key], 0));
    if (amt > 0) {
      extraTotal = round2(extraTotal + amt);
      extraCharges.push({ label, amount: amt, amount_fmt: formatNumber(amt, numSys) });
    }
  }

  const taxableAmount = Math.max(0, round2(subtotalNet - billDiscount + extraTotal));
  const taxLines = [];
  let totalTax = 0;

  if (taxMode === "single" && defaultTaxRate > 0) {
    const amt = round2((taxableAmount * defaultTaxRate) / 100);
    taxLines.push({
      label: orderData.tax_label || `Tax (${fmtQty(defaultTaxRate)}%)`,
      amount: amt,
      amount_fmt: formatNumber(amt, numSys)
    });
    totalTax = amt;
  } else if (taxMode === "cgst_sgst") {
    if (cgstRate > 0) {
      const cAmt = round2((taxableAmount * cgstRate) / 100);
      taxLines.push({ label: `CGST (${fmtQty(cgstRate)}%)`, amount: cAmt, amount_fmt: formatNumber(cAmt, numSys) });
      totalTax = round2(totalTax + cAmt);
    }
    if (sgstRate > 0) {
      const sAmt = round2((taxableAmount * sgstRate) / 100);
      taxLines.push({ label: `SGST (${fmtQty(sgstRate)}%)`, amount: sAmt, amount_fmt: formatNumber(sAmt, numSys) });
      totalTax = round2(totalTax + sAmt);
    }
  } else if (taxMode === "igst" && igstRate > 0) {
    const iAmt = round2((taxableAmount * igstRate) / 100);
    taxLines.push({ label: `IGST (${fmtQty(igstRate)}%)`, amount: iAmt, amount_fmt: formatNumber(iAmt, numSys) });
    totalTax = iAmt;
  } else if (taxMode === "per_item" && perItemTaxTotal > 0) {
    taxLines.push({ label: "Total Item Tax", amount: perItemTaxTotal, amount_fmt: formatNumber(perItemTaxTotal, numSys) });
    totalTax = perItemTaxTotal;
  }

  const rawGrand = round2(taxableAmount + totalTax);
  const enableRoundOff = Boolean(orderData.enable_round_off ?? billing.enable_round_off ?? false);
  const grandTotal = enableRoundOff ? Math.round(rawGrand) : rawGrand;
  const roundOff = round2(grandTotal - rawGrand);

  return {
    company,
    customer,
    bank,
    currency,
    currencyCode,
    order_number: orderNumber,
    invoice_number: invoiceNumber,
    dates,
    bill: {
      title: orderData.title || billing.title || "TAX INVOICE",
      invoice_number: invoiceNumber,
      order_number: orderNumber,
      date_dmy: dates.dmy,
      date_iso: dates.iso,
      due_date: orderData.due_date || "",
      payment_status: orderData.payment_status ?? billing.payment_status ?? "",
      payment_method: orderData.payment_method ?? billing.payment_method ?? "",
      notes: orderData.notes ?? billing.notes ?? ""
    },
    line_items: lineItems,
    totals: {
      has_code: hasCode,
      has_unit: hasUnit,
      has_item_discount: hasItemDiscount,
      total_qty_fmt: fmtQty(totalQty),
      subtotal_fmt: formatNumber(subtotalNet, numSys),
      discount_amount: billDiscount,
      discount_label: discountLabel,
      discount_fmt: formatNumber(billDiscount, numSys),
      extra_charges: extraCharges,
      tax_lines: taxLines,
      round_off: roundOff,
      round_off_fmt: (roundOff > 0 ? "+" : "-") + currency + formatNumber(Math.abs(roundOff), numSys),
      grand_total: grandTotal,
      grand_total_fmt: formatNumber(grandTotal, numSys),
      grand_total_plain: grandTotal.toFixed(2),
      amount_in_words: amountToWords(grandTotal, currencyCode, numSys)
    },
    terms: orderData.terms || billing.terms || [],
    signatory: orderData.authorized_signatory || billing.authorized_signatory || "Authorized Signatory",
    replacements: orderData.replacements || {}
  };
}

/* --------------------- Built-in Clean Original Templates ------------------- */

const BUILTIN_PACKS = [
  {
    id: "generic_gst",
    name: "Standard GST / Business Tax Invoice (A4)",
    builtin: true,
    page_size: "A4",
    description: "Clean A4 GST Tax Invoice with HSN/SAC, CGST+SGST or IGST, discounts, shipping, and Indian Rupees in words.",
    defaults: {
      company: {
        name: "ACME SOLUTIONS PRIVATE LIMITED",
        tagline: "ORIGINAL FOR RECIPIENT",
        address: "Plot 42, Cyber Park, Sector 62, Gurugram, Haryana - 122098",
        phone: "+91 98765 43210",
        email: "billing@acme.example",
        tax_id_label: "GSTIN",
        tax_id: "06AABCA0000A1Z5"
      },
      billing: {
        title: "TAX INVOICE",
        currency_symbol: "₹",
        currency_code: "INR",
        numbering_system: "indian",
        tax_mode: "cgst_sgst",
        tax_rate: 18,
        payment_status: "Paid",
        payment_method: "UPI",
        notes: "Thank you for your business!",
        terms: [
          "Goods/services once billed are subject to agreed terms.",
          "Please quote the Invoice Number in all correspondence."
        ],
        authorized_signatory: "Authorized Signatory"
      }
    },
    sample_order: {
      order_number: "ORD-2026-101",
      invoice_number: "INV-2026-001",
      date: "2026-12-01",
      payment_status: "Paid",
      payment_method: "UPI",
      company: {
        name: "ACME SOLUTIONS PRIVATE LIMITED",
        address: "Plot 42, Cyber Park, Sector 62, Gurugram, Haryana - 122098",
        phone: "+91 98765 43210",
        email: "billing@acme.example",
        tax_id_label: "GSTIN",
        tax_id: "06AABCA0000A1Z5"
      },
      customer: {
        name: "Example Customer",
        address: "Sector 57, Gurugram, Haryana - 122011",
        phone: "+91 90000 00000",
        gstin: "UNREGISTERED",
        place_of_supply: "Haryana (06)"
      },
      items: [
        { name: "Wireless Mechanical Keyboard", code: "847160", qty: 1, unit: "Nos", rate: 3499.00, discount: 0 },
        { name: "USB-C Multiport Adapter", code: "854442", qty: 2, unit: "Nos", rate: 1250.00, discount: 0 }
      ],
      discount: 250.00,
      shipping: 0.00,
      tax_mode: "cgst_sgst",
      tax_rate: 18
    },
    render(ctx) {
      const c = ctx.company;
      const cu = ctx.customer;
      const b = ctx.bill;
      const t = ctx.totals;
      const cur = escapeHtml(ctx.currency);

      return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(b.title)} - ${escapeHtml(b.invoice_number)}</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: "Segoe UI", Arial, sans-serif; font-size: 12.5px; color: #111827; line-height: 1.45; background: #fff; padding: 12px; }
    .sheet { max-width: 760px; margin: 0 auto; }
    .hdr { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #111827; padding-bottom: 12px; margin-bottom: 16px; }
    .co-name { font-size: 20px; font-weight: 800; }
    .co-meta { margin-top: 4px; color: #4b5563; font-size: 11.5px; }
    .doc-box { text-align: right; }
    .doc-title { font-size: 22px; font-weight: 800; letter-spacing: 0.5px; }
    .doc-sub { font-size: 11px; color: #6b7280; font-weight: 600; margin-top: 2px; }
    .grid { display: flex; gap: 18px; margin-bottom: 18px; }
    .box { flex: 1; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 11px 14px; }
    .box h3 { font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.6px; color: #64748b; margin-bottom: 5px; }
    .cust-name { font-size: 14px; font-weight: 700; margin-bottom: 3px; }
    .kv { width: 100%; border-collapse: collapse; }
    .kv td { padding: 2px 0; font-size: 12px; }
    .kv td.k { color: #475569; }
    .kv td.v { text-align: right; font-weight: 600; }
    table.items { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
    table.items th { background: #0f172a; color: #fff; font-size: 11px; text-transform: uppercase; padding: 8px 9px; text-align: left; }
    table.items th.num, table.items td.num { text-align: right; }
    table.items th.ctr, table.items td.ctr { text-align: center; }
    table.items td { padding: 8px 9px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
    .summary { display: flex; justify-content: space-between; gap: 24px; margin-bottom: 20px; }
    .left-col { flex: 1.15; }
    .words { background: #f1f5f9; border-left: 3px solid #0f172a; padding: 8px 11px; font-size: 11.5px; margin-bottom: 10px; }
    .words strong { display: block; font-size: 10px; text-transform: uppercase; color: #475569; margin-bottom: 2px; }
    .right-col { flex: 0.85; }
    .tot-tbl { width: 100%; border-collapse: collapse; }
    .tot-tbl td { padding: 4.5px 8px; font-size: 12.5px; }
    .tot-tbl td.v { text-align: right; font-weight: 600; }
    .tot-tbl tr.grand td { border-top: 2px solid #0f172a; border-bottom: 2px solid #0f172a; background: #f8fafc; font-size: 14px; font-weight: 800; padding: 7px 8px; }
    .ftr { display: flex; justify-content: space-between; align-items: flex-end; border-top: 1px solid #cbd5e1; padding-top: 12px; margin-top: 16px; font-size: 11px; color: #475569; }
    .sign { text-align: right; min-width: 180px; }
    .sign-line { margin-top: 38px; border-top: 1px solid #334155; padding-top: 4px; font-weight: 700; color: #0f172a; }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="hdr">
      <div>
        <div class="co-name">${escapeHtml(c.name)}</div>
        <div class="co-meta">
          ${c.address ? `<div>${escapeHtml(c.address)}</div>` : ""}
          ${c.phone || c.email ? `<div>${c.phone ? "Phone: " + escapeHtml(c.phone) : ""}${c.phone && c.email ? " | " : ""}${c.email ? "Email: " + escapeHtml(c.email) : ""}</div>` : ""}
          ${c.tax_id ? `<div><strong>${escapeHtml(c.tax_id_label || "GSTIN")}:</strong> ${escapeHtml(c.tax_id)}</div>` : ""}
        </div>
      </div>
      <div class="doc-box">
        <div class="doc-title">${escapeHtml(b.title)}</div>
        ${c.tagline ? `<div class="doc-sub">${escapeHtml(c.tagline)}</div>` : ""}
      </div>
    </div>

    <div class="grid">
      <div class="box">
        <h3>Bill To</h3>
        <div class="cust-name">${escapeHtml(cu.name)}</div>
        ${cu.address ? `<div>${escapeHtml(cu.address)}</div>` : ""}
        ${cu.phone ? `<div>Phone: ${escapeHtml(cu.phone)}</div>` : ""}
        ${cu.email ? `<div>Email: ${escapeHtml(cu.email)}</div>` : ""}
        ${cu.gstin ? `<div><strong>GSTIN:</strong> ${escapeHtml(cu.gstin)}</div>` : ""}
        ${cu.place_of_supply ? `<div><strong>Place of Supply:</strong> ${escapeHtml(cu.place_of_supply)}</div>` : ""}
      </div>
      <div class="box">
        <h3>Invoice Details</h3>
        <table class="kv">
          <tr><td class="k">Invoice No:</td><td class="v">${escapeHtml(b.invoice_number)}</td></tr>
          <tr><td class="k">Order No:</td><td class="v">${escapeHtml(b.order_number)}</td></tr>
          <tr><td class="k">Date:</td><td class="v">${escapeHtml(b.date_dmy)}</td></tr>
          ${b.payment_status ? `<tr><td class="k">Payment Status:</td><td class="v">${escapeHtml(b.payment_status)}</td></tr>` : ""}
          ${b.payment_method ? `<tr><td class="k">Payment Mode:</td><td class="v">${escapeHtml(b.payment_method)}</td></tr>` : ""}
        </table>
      </div>
    </div>

    <table class="items">
      <thead>
        <tr>
          <th class="ctr" style="width:38px;">#</th>
          <th>Particulars / Description</th>
          ${t.has_code ? `<th class="ctr" style="width:85px;">HSN/SAC</th>` : ""}
          <th class="num" style="width:65px;">Qty</th>
          ${t.has_unit ? `<th class="ctr" style="width:60px;">Unit</th>` : ""}
          <th class="num" style="width:100px;">Rate (${cur})</th>
          ${t.has_item_discount ? `<th class="num" style="width:90px;">Disc (${cur})</th>` : ""}
          <th class="num" style="width:110px;">Amount (${cur})</th>
        </tr>
      </thead>
      <tbody>
        ${ctx.line_items.map(it => `
        <tr>
          <td class="ctr">${it.index}</td>
          <td>
            <div><strong>${escapeHtml(it.name)}</strong></div>
            ${it.description ? `<div style="font-size:11px;color:#64748b;margin-top:2px;">${escapeHtml(it.description)}</div>` : ""}
          </td>
          ${t.has_code ? `<td class="ctr">${escapeHtml(it.code || "-")}</td>` : ""}
          <td class="num">${escapeHtml(it.qty_fmt)}</td>
          ${t.has_unit ? `<td class="ctr">${escapeHtml(it.unit || "-")}</td>` : ""}
          <td class="num">${escapeHtml(it.rate_fmt)}</td>
          ${t.has_item_discount ? `<td class="num">${escapeHtml(it.discount_fmt)}</td>` : ""}
          <td class="num">${escapeHtml(it.amount_fmt)}</td>
        </tr>`).join("")}
      </tbody>
    </table>

    <div class="summary">
      <div class="left-col">
        <div class="words">
          <strong>Amount in Words</strong>
          ${escapeHtml(t.amount_in_words)}
        </div>
        ${b.notes ? `<div><strong>Notes:</strong> ${escapeHtml(b.notes)}</div>` : ""}
      </div>
      <div class="right-col">
        <table class="tot-tbl">
          <tr><td>Subtotal (${escapeHtml(t.total_qty_fmt)} items)</td><td class="v">${cur}${escapeHtml(t.subtotal_fmt)}</td></tr>
          ${t.discount_amount > 0 ? `<tr><td>${escapeHtml(t.discount_label)}</td><td class="v">- ${cur}${escapeHtml(t.discount_fmt)}</td></tr>` : ""}
          ${t.extra_charges.map(ch => `<tr><td>${escapeHtml(ch.label)}</td><td class="v">${cur}${escapeHtml(ch.amount_fmt)}</td></tr>`).join("")}
          ${t.tax_lines.map(tx => `<tr><td>${escapeHtml(tx.label)}</td><td class="v">${cur}${escapeHtml(tx.amount_fmt)}</td></tr>`).join("")}
          ${t.round_off !== 0 ? `<tr><td>Round Off</td><td class="v">${escapeHtml(t.round_off_fmt)}</td></tr>` : ""}
          <tr class="grand"><td>Grand Total</td><td class="v">${cur}${escapeHtml(t.grand_total_fmt)}</td></tr>
        </table>
      </div>
    </div>

    <div class="ftr">
      <div style="max-width:62%;">
        ${ctx.terms.length ? `<strong>Terms &amp; Conditions:</strong><ul style="padding-left:16px;margin-top:3px;">${ctx.terms.map(x => `<li>${escapeHtml(x)}</li>`).join("")}</ul>` : ""}
      </div>
      <div class="sign">
        <div>For ${escapeHtml(c.name)}</div>
        <div class="sign-line">${escapeHtml(ctx.signatory)}</div>
      </div>
    </div>
  </div>
</body>
</html>`;
    }
  },
  {
    id: "service_consulting",
    name: "Modern Freelance / Consulting Invoice (A4)",
    builtin: true,
    page_size: "A4",
    description: "Minimalist consulting & software service invoice with bank/UPI payment block and international/INR currency support.",
    defaults: {
      company: {
        name: "EXAMPLE STUDIO CONSULTING",
        address: "Gurugram, Haryana, India",
        email: "hello@consultant.example",
        tax_id_label: "PAN / GSTIN",
        tax_id: "AAAAA0000A"
      },
      billing: {
        title: "INVOICE",
        currency_symbol: "₹",
        currency_code: "INR",
        numbering_system: "indian",
        tax_mode: "none",
        tax_rate: 0,
        payment_status: "Due on Receipt",
        notes: "Please include the invoice number as payment reference."
      },
      bank_details: {
        bank_name: "HDFC Bank",
        account_name: "Example Studio Consulting",
        account_number: "00001234567890",
        ifsc_or_swift: "HDFC0000001",
        upi_id: "consulting@upi"
      }
    },
    sample_order: {
      order_number: "PRJ-2026-09",
      invoice_number: "CONS-104",
      date: "2026-12-01",
      due_date: "2026-12-15",
      company: {
        name: "STUDIO CONSULTING SERVICES",
        address: "Sector 57, Gurugram, Haryana - 122011",
        email: "billing@studio.example"
      },
      customer: {
        name: "Horizon Tech Labs Pvt. Ltd.",
        address: "Indiranagar, Bengaluru, Karnataka - 560038",
        email: "accounts@horizontech.example"
      },
      items: [
        { name: "Backend Architecture & API Design", description: "Milestone 1 deliverable", qty: 1, rate: 45000 },
        { name: "Cloud Deployment & Observability Setup", description: "Production rollout", qty: 1, rate: 20000 }
      ],
      tax_mode: "igst",
      tax_rate: 18,
      bank_details: {
        bank_name: "HDFC Bank",
        account_name: "Studio Consulting Services",
        account_number: "00001234567890",
        ifsc_or_swift: "HDFC0000001",
        upi_id: "studio@upi"
      }
    },
    render(ctx) {
      const c = ctx.company;
      const cu = ctx.customer;
      const b = ctx.bill;
      const t = ctx.totals;
      const bk = ctx.bank || {};
      const cur = escapeHtml(ctx.currency);

      return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(b.invoice_number)}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: "Segoe UI", system-ui, sans-serif; color: #0f172a; font-size: 13px; line-height: 1.5; padding: 14px; background: #fff; }
    .wrap { max-width: 740px; margin: 0 auto; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 28px; padding-bottom: 16px; border-bottom: 3px solid #2563eb; }
    .title { font-size: 28px; font-weight: 800; color: #2563eb; letter-spacing: 1px; }
    .meta { display: flex; justify-content: space-between; gap: 24px; margin-bottom: 24px; }
    .col { flex: 1; }
    .lbl { font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.8px; color: #64748b; margin-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    th { text-align: left; font-size: 11px; text-transform: uppercase; color: #475569; border-bottom: 2px solid #cbd5e1; padding: 8px 6px; }
    td { padding: 10px 6px; border-bottom: 1px solid #e2e8f0; }
    .r { text-align: right; }
    .bottom { display: flex; justify-content: space-between; gap: 24px; margin-top: 12px; }
    .bank { flex: 1; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; font-size: 12px; }
    .totals { width: 290px; }
    .totals div.row { display: flex; justify-content: space-between; padding: 5px 0; }
    .totals div.grand { border-top: 2px solid #0f172a; margin-top: 6px; padding-top: 8px; font-size: 16px; font-weight: 800; color: #2563eb; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="top">
      <div>
        <div style="font-size:18px;font-weight:800;">${escapeHtml(c.name)}</div>
        <div style="color:#475569;font-size:12px;">${escapeHtml(c.address || "")}</div>
        ${c.email ? `<div style="color:#475569;font-size:12px;">${escapeHtml(c.email)}</div>` : ""}
      </div>
      <div style="text-align:right;">
        <div class="title">${escapeHtml(b.title)}</div>
        <div style="font-size:12px;color:#475569;"><strong>#${escapeHtml(b.invoice_number)}</strong> &bull; ${escapeHtml(b.date_dmy)}</div>
        ${b.due_date ? `<div style="font-size:12px;color:#dc2626;">Due: ${escapeHtml(b.due_date)}</div>` : ""}
      </div>
    </div>

    <div class="meta">
      <div class="col">
        <div class="lbl">Billed To</div>
        <div style="font-weight:700;font-size:14px;">${escapeHtml(cu.name)}</div>
        <div>${escapeHtml(cu.address)}</div>
        ${cu.email ? `<div>${escapeHtml(cu.email)}</div>` : ""}
      </div>
      <div class="col" style="text-align:right;">
        <div class="lbl">Reference</div>
        <div>Order / Ref: <strong>${escapeHtml(b.order_number)}</strong></div>
        <div style="margin-top:6px;font-size:11.5px;color:#475569;">${escapeHtml(t.amount_in_words)}</div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Description</th>
          <th class="r" style="width:70px;">Qty</th>
          <th class="r" style="width:120px;">Rate (${cur})</th>
          <th class="r" style="width:130px;">Amount (${cur})</th>
        </tr>
      </thead>
      <tbody>
        ${ctx.line_items.map(it => `
        <tr>
          <td>
            <div style="font-weight:600;">${escapeHtml(it.name)}</div>
            ${it.description ? `<div style="font-size:11.5px;color:#64748b;">${escapeHtml(it.description)}</div>` : ""}
          </td>
          <td class="r">${escapeHtml(it.qty_fmt)}</td>
          <td class="r">${escapeHtml(it.rate_fmt)}</td>
          <td class="r">${escapeHtml(it.amount_fmt)}</td>
        </tr>`).join("")}
      </tbody>
    </table>

    <div class="bottom">
      <div class="bank">
        <div class="lbl">Payment / Remittance Details</div>
        ${bk.bank_name ? `<div><strong>Bank:</strong> ${escapeHtml(bk.bank_name)}</div>` : ""}
        ${bk.account_name ? `<div><strong>A/C Name:</strong> ${escapeHtml(bk.account_name)}</div>` : ""}
        ${bk.account_number ? `<div><strong>A/C No:</strong> ${escapeHtml(bk.account_number)}</div>` : ""}
        ${bk.ifsc_or_swift ? `<div><strong>IFSC / SWIFT:</strong> ${escapeHtml(bk.ifsc_or_swift)}</div>` : ""}
        ${bk.upi_id ? `<div><strong>UPI:</strong> ${escapeHtml(bk.upi_id)}</div>` : ""}
        ${b.notes ? `<div style="margin-top:8px;color:#475569;">${escapeHtml(b.notes)}</div>` : ""}
      </div>
      <div class="totals">
        <div class="row"><span>Subtotal</span><span>${cur}${escapeHtml(t.subtotal_fmt)}</span></div>
        ${t.discount_amount > 0 ? `<div class="row"><span>${escapeHtml(t.discount_label)}</span><span>- ${cur}${escapeHtml(t.discount_fmt)}</span></div>` : ""}
        ${t.tax_lines.map(tx => `<div class="row"><span>${escapeHtml(tx.label)}</span><span>${cur}${escapeHtml(tx.amount_fmt)}</span></div>`).join("")}
        <div class="row grand"><span>Total Due</span><span>${cur}${escapeHtml(t.grand_total_fmt)}</span></div>
      </div>
    </div>
  </div>
</body>
</html>`;
    }
  },
  {
    id: "compact_receipt",
    name: "Compact Retail / POS Bill of Supply (80mm)",
    builtin: true,
    page_size: "80mm Thermal / Receipt",
    description: "Clean retail receipt / bill of supply layout for quick itemised counter bills.",
    defaults: {
      company: {
        name: "DAILY MART RETAIL STORE",
        address: "Main Market, Sector 57, Gurugram",
        phone: "+91 98000 11111"
      },
      billing: {
        title: "CASH MEMO / RECEIPT",
        currency_symbol: "₹",
        currency_code: "INR",
        numbering_system: "indian",
        tax_mode: "cgst_sgst",
        tax_rate: 5
      }
    },
    sample_order: {
      order_number: "POS-8042",
      invoice_number: "RCPT-8042",
      date: "2026-12-01",
      payment_method: "UPI",
      company: {
        name: "DAILY MART RETAIL STORE",
        address: "Main Market, Sector 57, Gurugram",
        phone: "+91 98000 11111"
      },
      customer: {
        name: "Walk-in Customer"
      },
      items: [
        { name: "Arabica Roast Coffee 250g", qty: 1, rate: 420 },
        { name: "Sourdough Multigrain Loaf", qty: 2, rate: 110 }
      ],
      discount: 40,
      tax_mode: "cgst_sgst",
      tax_rate: 5
    },
    render(ctx) {
      const c = ctx.company;
      const b = ctx.bill;
      const t = ctx.totals;
      const cur = escapeHtml(ctx.currency);
      return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(b.invoice_number)}</title>
  <style>
    @page { size: 80mm auto; margin: 4mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Consolas, "Courier New", monospace; font-size: 12px; color: #000; background: #fff; padding: 14px; }
    .rcpt { width: 300px; margin: 0 auto; border: 1px dashed #94a3b8; padding: 12px; }
    .ctr { text-align: center; }
    .sep { border-top: 1px dashed #000; margin: 7px 0; }
    .row { display: flex; justify-content: space-between; margin: 2px 0; }
    .bold { font-weight: 700; }
  </style>
</head>
<body>
  <div class="rcpt">
    <div class="ctr bold" style="font-size:14px;">${escapeHtml(c.name)}</div>
    ${c.address ? `<div class="ctr">${escapeHtml(c.address)}</div>` : ""}
    ${c.phone ? `<div class="ctr">Tel: ${escapeHtml(c.phone)}</div>` : ""}
    <div class="sep"></div>
    <div class="ctr bold">${escapeHtml(b.title)}</div>
    <div class="row"><span>Bill: ${escapeHtml(b.invoice_number)}</span><span>${escapeHtml(b.date_dmy)}</span></div>
    <div class="row"><span>Order: ${escapeHtml(b.order_number)}</span><span>${escapeHtml(b.payment_method || "")}</span></div>
    <div>Customer: ${escapeHtml(ctx.customer.name)}</div>
    <div class="sep"></div>
    ${ctx.line_items.map(it => `
      <div>${escapeHtml(it.particulars)}</div>
      <div class="row"><span style="padding-left:10px;">@ ${cur}${escapeHtml(it.rate_fmt)}</span><span>${cur}${escapeHtml(it.amount_fmt)}</span></div>
    `).join("")}
    <div class="sep"></div>
    <div class="row"><span>Subtotal</span><span>${cur}${escapeHtml(t.subtotal_fmt)}</span></div>
    ${t.discount_amount > 0 ? `<div class="row"><span>Discount</span><span>-${cur}${escapeHtml(t.discount_fmt)}</span></div>` : ""}
    ${t.tax_lines.map(tx => `<div class="row"><span>${escapeHtml(tx.label)}</span><span>${cur}${escapeHtml(tx.amount_fmt)}</span></div>`).join("")}
    <div class="sep"></div>
    <div class="row bold" style="font-size:14px;"><span>TOTAL</span><span>${cur}${escapeHtml(t.grand_total_fmt)}</span></div>
    <div class="sep"></div>
    <div class="ctr" style="font-size:11px;">Thank you! Visit again.</div>
  </div>
</body>
</html>`;
    }
  }
];

/* ----------------- Custom Ingested PDF Pack Renderer & Storage ------------- */

const bgImageCache = new Map();

function loadImageCached(dataUrl) {
  if (bgImageCache.has(dataUrl)) return bgImageCache.get(dataUrl);
  const p = new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = dataUrl;
  });
  bgImageCache.set(dataUrl, p);
  return p;
}

function loadCustomPacks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PACKS);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveCustomPacks(packs) {
  localStorage.setItem(STORAGE_KEY_PACKS, JSON.stringify(packs));
}

function computeStructuredPdfMath(orderData, detected = {}) {
  const dates = parseDates(orderData.date || detected.date);
  const cgstRate = toNum(orderData.cgst_rate ?? detected.cgst_rate, 2.5);
  const sgstRate = toNum(orderData.sgst_rate ?? detected.sgst_rate, 2.5);

  const rawItems = Array.isArray(orderData.items) && orderData.items.length > 0
    ? orderData.items
    : [{ name: "Sample Item", qty: 1, rate: 100 }];

  let totalGrossBeforeDisc = 0;
  let hasExplicitItemDisc = false;
  const prep = rawItems.map((it, idx) => {
    const qty = toNum(it.qty ?? it.quantity, 1);
    const rate = toNum(it.rate ?? it.price, 0);
    const gross = it.gross_value !== undefined ? round2(toNum(it.gross_value)) : round2(qty * rate);
    const disc = round2(toNum(it.discount, 0));
    if (disc > 0) hasExplicitItemDisc = true;
    totalGrossBeforeDisc = round2(totalGrossBeforeDisc + gross);
    const cleanName = String(it.name || `Item ${idx + 1}`).trim();
    const label = /^\d+(\.\d+)?\s*x\s+/i.test(cleanName) ? cleanName : `${fmtQty(qty)} x ${cleanName}`;
    return { label, qty, gross, disc };
  });

  const billDisc = round2(toNum(orderData.discount, 0));
  if (billDisc > 0 && !hasExplicitItemDisc && totalGrossBeforeDisc > 0) {
    let allocated = 0;
    prep.forEach((p, i) => {
      const share = i === prep.length - 1
        ? Math.max(0, round2(billDisc - allocated))
        : round2((billDisc * p.gross) / totalGrossBeforeDisc);
      allocated = round2(allocated + share);
      p.disc = Math.min(p.gross, share);
    });
  }

  let itemsGross = 0;
  let itemsDisc = 0;
  let itemsNet = 0;
  let itemsExactCgst = 0;
  let itemsExactSgst = 0;
  let itemsExactTotal = 0;

  prep.forEach(p => {
    const net = Math.max(0, round2(p.gross - p.disc));
    const exC = (net * cgstRate) / 100;
    const exS = (net * sgstRate) / 100;
    const exT = net + exC + exS;
    itemsGross = round2(itemsGross + p.gross);
    itemsDisc = round2(itemsDisc + p.disc);
    itemsNet = round2(itemsNet + net);
    itemsExactCgst += exC;
    itemsExactSgst += exS;
    itemsExactTotal += exT;
  });

  const delivGross = round2(toNum(orderData.delivery_charge ?? detected.delivery_charge, 0));
  const delivDisc = round2(toNum(orderData.delivery_discount, 0));
  const delivNet = Math.max(0, round2(delivGross - delivDisc));
  const delivExC = (delivNet * cgstRate) / 100;
  const delivExS = (delivNet * sgstRate) / 100;
  const delivTotal = round2(delivNet + delivExC + delivExS);

  const pkgGross = round2(toNum(orderData.packaging_charge ?? detected.packaging_charge, 0));
  const pkgDisc = round2(toNum(orderData.packaging_discount, 0));
  const pkgNet = Math.max(0, round2(pkgGross - pkgDisc));
  const pkgExC = (pkgNet * cgstRate) / 100;
  const pkgExS = (pkgNet * sgstRate) / 100;
  const pkgTotal = round2(pkgNet + pkgExC + pkgExS);

  const grandNet = round2(itemsNet + delivNet + pkgNet);
  const grandExC = itemsExactCgst + delivExC + pkgExC;
  const grandExS = itemsExactSgst + delivExS + pkgExS;
  const grandTotal = round2(itemsExactTotal + delivTotal + pkgTotal);

  const pfTaxable = round2(toNum(orderData.platform_fee ?? detected.platform_fee, 14.99));
  const pfCgst = round2((pfTaxable * 9) / 100);
  const pfSgst = round2((pfTaxable * 9) / 100);
  const pfTotal = round2(pfTaxable + pfCgst + pfSgst);

  const fmtItemGross = Number.isInteger(itemsGross) ? String(itemsGross) : itemsGross.toFixed(2);

  return {
    dates,
    item_particulars: prep.map(p => p.label).join(", "),
    item_gross: fmtItemGross,
    items_gross_2d: itemsGross.toFixed(2),
    items_disc: itemsDisc.toFixed(2),
    items_net: itemsNet.toFixed(2),
    cgst_rate: `${cgstRate.toFixed(2)}%`,
    sgst_rate: `${sgstRate.toFixed(2)}%`,
    items_cgst: trunc2(itemsExactCgst).toFixed(2),
    items_sgst: trunc2(itemsExactSgst).toFixed(2),
    items_total: round2(itemsExactTotal).toFixed(2),
    deliv_gross: delivGross.toFixed(2),
    deliv_disc: delivDisc.toFixed(2),
    deliv_net: delivNet.toFixed(2),
    deliv_cgst: trunc2(delivExC).toFixed(2),
    deliv_sgst: trunc2(delivExS).toFixed(2),
    deliv_total: delivTotal.toFixed(2),
    pkg_gross: pkgGross.toFixed(2),
    pkg_disc: pkgDisc.toFixed(2),
    pkg_net: pkgNet.toFixed(2),
    pkg_cgst: trunc2(pkgExC).toFixed(2),
    pkg_sgst: trunc2(pkgExS).toFixed(2),
    pkg_total: pkgTotal.toFixed(2),
    grand_net: grandNet.toFixed(2),
    grand_cgst: trunc2(grandExC).toFixed(2),
    grand_sgst: trunc2(grandExS).toFixed(2),
    grand_total_num: grandTotal,
    grand_total: grandTotal.toFixed(2),
    words_eternal: amountToWordsEternal(grandTotal),
    words_standard: amountToWords(grandTotal, "INR", "indian"),
    pf_taxable: pfTaxable.toFixed(2),
    pf_cgst: pfCgst.toFixed(2),
    pf_sgst: pfSgst.toFixed(2),
    pf_total: pfTotal.toFixed(2)
  };
}

function resolveSpanValue(it, orderData, ctx, pdfMath, detected) {
  const rep = orderData.replacements || {};
  if (Object.prototype.hasOwnProperty.call(rep, it.id)) {
    return String(rep[it.id]);
  }
  if (Object.prototype.hasOwnProperty.call(rep, it.str)) {
    return String(rep[it.str]);
  }

  const cust = orderData.customer || {};
  const comp = { ...(orderData.company || {}), ...(orderData.restaurant || {}) };
  const role = it.role || "";

  switch (role) {
    case "invoice_number":
      return String(orderData.invoice_number ?? it.str);
    case "platform_invoice_number":
      return String(orderData.platform_invoice_number ?? it.str);
    case "date_dmy":
      return pdfMath.dates.dmy;
    case "date_iso":
      return pdfMath.dates.iso;
    case "customer_name":
      return String(cust.name ?? it.str);
    case "customer_address":
      return String(cust.address ?? cust.delivery_address ?? it.str);
    case "customer_address_wrap": {
      const newAddr = String(cust.address ?? cust.delivery_address ?? "");
      if (!newAddr || newAddr === detected.customer_address) return it.str;
      return newAddr;
    }
    case "customer_address_cont": {
      const newAddr = String(cust.address ?? cust.delivery_address ?? "");
      if (newAddr && newAddr !== detected.customer_address) return "";
      return it.str;
    }
    case "customer_gstin":
      return String(cust.gstin ?? cust.tax_id ?? it.str);
    case "place_of_supply_spaced":
      return formatPlaceOfSupply(cust.place_of_supply ?? orderData.place_of_supply ?? it.str, false);
    case "place_of_supply_compact":
      return formatPlaceOfSupply(cust.place_of_supply ?? orderData.place_of_supply ?? it.str, true);
    case "legal_entity_name":
      return String(comp.legal_entity_name ?? it.str);
    case "company_name":
      return String(comp.name ?? it.str);
    case "company_address":
      return String(comp.address ?? it.str);
    case "company_gstin":
      return String(comp.gstin ?? comp.tax_id ?? it.str);
    case "company_fssai":
      return String(comp.fssai ?? it.str);

    // Page 1 9-column tax table bindings
    case "p1_item_particulars": return pdfMath.item_particulars;
    case "p1_item_gross":       return pdfMath.item_gross;
    case "p1_item_disc":        return pdfMath.items_disc;
    case "p1_item_net":         return pdfMath.items_net;
    case "p1_cgst_rate":        return pdfMath.cgst_rate;
    case "p1_item_cgst":        return pdfMath.items_cgst;
    case "p1_sgst_rate":        return pdfMath.sgst_rate;
    case "p1_item_sgst":        return pdfMath.items_sgst;
    case "p1_item_total":       return pdfMath.items_total;

    case "p1_items_tot_gross":  return pdfMath.items_gross_2d;
    case "p1_items_tot_disc":   return pdfMath.items_disc;
    case "p1_items_tot_net":    return pdfMath.items_net;
    case "p1_items_tot_cgst":   return pdfMath.items_cgst;
    case "p1_items_tot_sgst":   return pdfMath.items_sgst;
    case "p1_items_tot_total":  return pdfMath.items_total;

    case "p1_deliv_gross":      return pdfMath.deliv_gross;
    case "p1_deliv_disc":       return pdfMath.deliv_disc;
    case "p1_deliv_net":        return pdfMath.deliv_net;
    case "p1_deliv_cgst":       return pdfMath.deliv_cgst;
    case "p1_deliv_sgst":       return pdfMath.deliv_sgst;
    case "p1_deliv_total":      return pdfMath.deliv_total;

    case "p1_pkg_gross":        return pdfMath.pkg_gross;
    case "p1_pkg_disc":         return pdfMath.pkg_disc;
    case "p1_pkg_net":          return pdfMath.pkg_net;
    case "p1_pkg_cgst":         return pdfMath.pkg_cgst;
    case "p1_pkg_sgst":         return pdfMath.pkg_sgst;
    case "p1_pkg_total":        return pdfMath.pkg_total;

    case "p1_grand_net":        return pdfMath.grand_net;
    case "p1_grand_cgst":       return pdfMath.grand_cgst;
    case "p1_grand_sgst":       return pdfMath.grand_sgst;
    case "p1_grand_total":      return pdfMath.grand_total;

    case "amount_in_words":
      return detected.words_style === "eternal"
        ? pdfMath.words_eternal
        : ctx.totals.amount_in_words;

    case "settled_note_p1":
      return `Amount of INR ${pdfMath.grand_total} settled digitally against Order ID ${ctx.order_number} dated ${pdfMath.dates.iso}.`;

    case "p2_pf_taxable":       return pdfMath.pf_taxable;
    case "p2_pf_cgst":          return pdfMath.pf_cgst;
    case "p2_pf_sgst":          return pdfMath.pf_sgst;
    case "p2_pf_total":         return pdfMath.pf_total;
    case "settled_note_p2":
      return `${pdfMath.pf_total} settled through digital mode/payment received against Order id ${ctx.order_number} dated ${pdfMath.dates.iso}.`;

    // Generic PDF table / total bindings
    case "generic_grand_total":
      return `${ctx.currency}${ctx.totals.grand_total_fmt}`;
    case "generic_item_name":
      return ctx.line_items[0]?.name ?? it.str;
    case "generic_item_qty":
      return ctx.line_items[0]?.qty_fmt ?? it.str;
    case "generic_item_rate":
      return ctx.line_items[0]?.rate_fmt ?? it.str;
    case "generic_item_amount":
      return ctx.line_items[0]?.amount_fmt ?? it.str;
    default:
      break;
  }

  // Substring fallback for arbitrary replacements
  let out = it.str;
  for (const [k, v] of Object.entries(rep)) {
    if (k && out.includes(k)) {
      out = out.split(k).join(String(v));
    }
  }
  const fallbackPairs = [
    [detected.invoice_number, ctx.bill.invoice_number],
    [detected.order_number, ctx.order_number],
    [detected.customer_name, ctx.customer.name],
    [detected.date, pdfMath.dates.dmy]
  ];
  for (const [needle, repl] of fallbackPairs) {
    if (needle && String(needle).length >= 4 && repl !== undefined && out.includes(needle)) {
      out = out.split(needle).join(String(repl));
    }
  }
  return out;
}

async function renderIngestedPackAsync(pack, orderData, ctx) {
  const pages = pack.pages || [];
  const first = pages[0] || { width_pt: 595.28, height_pt: 841.89, width_px: 794, height_px: 1122 };
  const detected = pack.detected || {};
  const pdfMath = computeStructuredPdfMath(orderData, detected);
  const scale = pack.render_scale || 2.0;

  const renderedPages = [];
  for (const pg of pages) {
    const resolvedItems = (pg.items || []).map(it => {
      const updated = resolveSpanValue(it, orderData, ctx, pdfMath, detected);
      return { it, updated, changed: updated !== it.str };
    });

    // Erase changed spans directly on an offscreen canvas so old PDF pixels NEVER bleed through!
    let bgUrl = pg.bg_data_url;
    const changedList = resolvedItems.filter(r => r.changed);
    if (changedList.length > 0) {
      const img = await loadImageCached(pg.bg_data_url);
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const c2d = canvas.getContext("2d");
      c2d.drawImage(img, 0, 0);
      for (const { it } of changedList) {
        c2d.fillStyle = it.bg || "#ffffff";
        c2d.fillRect(
          Math.max(0, (it.x - 1.5) * scale),
          Math.max(0, (it.y - 1.2) * scale),
          (it.w + 3.5) * scale,
          (it.h + 2.6) * scale
        );
      }
      bgUrl = canvas.toDataURL("image/png");
    }

    const spansHtml = resolvedItems.map(({ it, updated, changed }) => {
      if (updated === "" && changed) return "";
      const align = it.align || "left";
      let posCss = `left:${it.x}px;top:${it.y}px;`;
      if (align === "right" && it.right !== undefined) {
        posCss = `right:${Math.round((pg.width_px - it.right) * 10) / 10}px;top:${it.y}px;text-align:right;`;
      } else if (align === "center") {
        posCss = `left:${it.x - 10}px;width:${it.w + 20}px;top:${it.y}px;text-align:center;`;
      }
      const wrapCss = it.role === "customer_address_wrap"
        ? `width:${it.wrap_w || 308}px;white-space:normal;line-height:1.18;`
        : "white-space:pre;line-height:1.12;";
      // Unchanged spans are transparent interactive click-to-edit hotspots; changed spans render crisp text
      const colorCss = changed ? "color:#000000;" : "color:transparent;";
      return `<div class="pdf-span" data-span-id="${escapeHtml(it.id)}" style="position:absolute;${posCss}${wrapCss}min-width:${Math.max(10, it.w)}px;min-height:${it.h}px;font-size:${it.font_px}px;font-weight:${it.bold ? 700 : 400};${colorCss}">${escapeHtml(updated)}</div>`;
    }).join("\n");

    renderedPages.push(`
      <div class="pdf-page" data-pt-w="${pg.width_pt}" data-pt-h="${pg.height_pt}" style="width:${pg.width_px}px;height:${pg.height_px - 0.5}px;">
        <img src="${escapeHtml(bgUrl)}" style="width:100%;height:100%;display:block;" alt="" />
        ${spansHtml}
      </div>`);
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(ctx.bill.invoice_number)}</title>
  <style>
    @page { size: ${first.width_pt}pt ${first.height_pt}pt; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    html, body { width: ${first.width_px}px; background: #fff; font-family: Arial, "Liberation Sans", Helvetica, sans-serif; }
    .pdf-page { position: relative; overflow: hidden; background: #fff; }
    .pdf-page + .pdf-page { break-before: page; page-break-before: always; }
    .pdf-span[contenteditable] { outline: none; cursor: text; border-radius: 2px; }
    .pdf-span[contenteditable]:hover { outline: 1px dashed rgba(37, 99, 235, 0.55); }
    .pdf-span[contenteditable]:focus { color: #000000 !important; background: #ffffff !important; outline: 1.5px solid #2563eb; z-index: 20; padding: 0 2px; }
    @media print {
      .pdf-span:hover, .pdf-span:focus { outline: none !important; }
    }
  </style>
</head>
<body>
${renderedPages.join("\n")}
</body>
</html>`;
}

/* --------------------- Browser PDF.js Ingestion Pipeline ------------------- */

function sampleCleanBackgroundHex(cctx, canvasW, canvasH, x, y, w, h, scale) {
  const probePoints = [
    [x - 3, y + h * 0.5],
    [x + w + 3, y + h * 0.5],
    [x + 2, y - 3],
    [x + w * 0.5, y - 3]
  ];
  let best = [255, 255, 255];
  let bestSum = -1;
  for (const [px, py] of probePoints) {
    const sx = Math.max(0, Math.min(canvasW - 1, Math.round(px * scale)));
    const sy = Math.max(0, Math.min(canvasH - 1, Math.round(py * scale)));
    const d = cctx.getImageData(sx, sy, 1, 1).data;
    const sum = d[0] + d[1] + d[2];
    if (sum > bestSum) {
      bestSum = sum;
      best = [d[0], d[1], d[2]];
    }
  }
  if (best[0] > 242 && best[1] > 242 && best[2] > 242) return "#ffffff";
  return "#" + best.map(v => v.toString(16).padStart(2, "0")).join("");
}

function groupSpansIntoRows(spans) {
  const sorted = [...spans].sort((a, b) => (Math.abs(a.y - b.y) <= 3.5 ? a.x - b.x : a.y - b.y));
  const rows = [];
  for (const sp of sorted) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(sp.y - last.y) <= 3.5) {
      last.spans.push(sp);
    } else {
      rows.push({ y: sp.y, spans: [sp] });
    }
  }
  rows.forEach(r => r.spans.sort((a, b) => a.x - b.x));
  return rows;
}

function tagP1NineColNumericSpans(numSpans, prefix) {
  for (const sp of numSpans) {
    sp.align = "right";
    const r = sp.right;
    if (r >= 200 && r <= 290) sp.role = `${prefix}_gross`;
    else if (r > 290 && r <= 368) sp.role = `${prefix}_disc`;
    else if (r > 368 && r <= 445) sp.role = `${prefix}_net`;
    else if (r > 445 && r <= 505 && sp.str.includes("%")) sp.role = "p1_cgst_rate";
    else if (r > 505 && r <= 570) sp.role = `${prefix}_cgst`;
    else if (r > 570 && r <= 630 && sp.str.includes("%")) sp.role = "p1_sgst_rate";
    else if (r > 630 && r <= 695) sp.role = `${prefix}_sgst`;
    else if (r > 695 && r <= 780) sp.role = `${prefix}_total`;
  }
}

function analyzeAndTagPages(pagesOut) {
  const det = {
    invoice_number: "",
    platform_invoice_number: "",
    order_number: "",
    date: "",
    customer_name: "",
    customer_address: "",
    customer_gstin: "",
    place_of_supply: "",
    legal_entity_name: "",
    company_name: "",
    company_address: "",
    company_gstin: "",
    company_fssai: "",
    amount_in_words: "",
    words_style: "indian",
    grand_total: "",
    has_p1_tax_table: false,
    cgst_rate: 2.5,
    sgst_rate: 2.5,
    discount: 0,
    delivery_charge: 0,
    packaging_charge: 0,
    platform_fee: 14.99,
    items: []
  };

  for (const pg of pagesOut) {
    const rows = groupSpansIntoRows(pg.items);

    for (let rIdx = 0; rIdx < rows.length; rIdx++) {
      const row = rows[rIdx];
      const spans = row.spans;
      const first = spans[0];
      const rowText = spans.map(s => s.str).join(" ").trim();

      // 1. Settlement notes
      for (const sp of spans) {
        const mP1 = sp.str.match(/Amount of INR\s+([0-9.,]+)\s+settled digitally against Order ID\s+(\S+)\s+dated\s+(\S+?)\.?$/i);
        if (mP1) {
          sp.role = "settled_note_p1";
          if (!det.order_number) det.order_number = mP1[2];
          if (!det.date) det.date = mP1[3];
        }
        const mP2 = sp.str.match(/([0-9.,]+)\s+settled through digital mode\/payment received against Order id\s+(\S+)\s+dated\s+(\S+?)\.?$/i);
        if (mP2) {
          sp.role = "settled_note_p2";
          if (!det.order_number) det.order_number = mP2[2];
        }
      }

      // 2. Pairwise Label -> Value spans on the same horizontal row
      for (let sIdx = 0; sIdx < spans.length - 1; sIdx++) {
        const lbl = spans[sIdx].str.trim();
        const valSpan = spans[sIdx + 1];
        const val = valSpan.str.trim();

        if (/^Legal Entity Name\s*:/i.test(lbl)) {
          valSpan.role = "legal_entity_name";
          if (!det.legal_entity_name) det.legal_entity_name = val;
        } else if (/^(?:Restaurant Name|Company Name|Sold By)\s*:/i.test(lbl)) {
          valSpan.role = "company_name";
          if (!det.company_name) det.company_name = val;
        } else if (/^Restaurant Address\s*:/i.test(lbl)) {
          valSpan.role = "company_address";
          if (!det.company_address) det.company_address = val;
        } else if (/^Restaurant GSTIN\s*:/i.test(lbl)) {
          valSpan.role = "company_gstin";
          if (!det.company_gstin) det.company_gstin = val;
        } else if (/^Restaurant FSSAI\s*:/i.test(lbl)) {
          valSpan.role = "company_fssai";
          if (!det.company_fssai) det.company_fssai = val;
        } else if (/^Invoice\s*(?:No\.?|Number|#)\s*:?$/i.test(lbl)) {
          if (!det.invoice_number || det.invoice_number === val) {
            det.invoice_number = val;
            valSpan.role = "invoice_number";
          } else {
            det.platform_invoice_number = val;
            valSpan.role = "platform_invoice_number";
          }
        } else if (/^(?:Order\s*(?:No\.?|ID|Number|#))\s*:?$/i.test(lbl)) {
          valSpan.role = "order_number";
          if (!det.order_number) det.order_number = val;
        } else if (/^(?:Invoice Date|Order Date|Date)\s*:?$/i.test(lbl)) {
          valSpan.role = /^\d{4}-\d{2}-\d{2}$/.test(val) ? "date_iso" : "date_dmy";
          if (!det.date) det.date = val;
        } else if (/^(?:Customer Name|Buyer Name|Name)\s*:$/i.test(lbl)) {
          valSpan.role = "customer_name";
          if (!det.customer_name) det.customer_name = val;
        } else if (/^(?:Delivery Address|Billing Address|Customer Address)\s*:$/i.test(lbl)) {
          // Check if next row has a wrapped address continuation line on left column
          const nextRow = rows[rIdx + 1];
          const contSpan = nextRow && (nextRow.y - row.y <= 18)
            ? nextRow.spans.find(ns => Math.abs(ns.x - spans[sIdx].x) <= 15 && !/^[A-Za-z ]+:/i.test(ns.str))
            : null;
          if (contSpan) {
            valSpan.role = "customer_address_wrap";
            valSpan.wrap_w = 308;
            contSpan.role = "customer_address_cont";
            if (!det.customer_address) det.customer_address = `${val} ${contSpan.str.trim()}`;
          } else {
            valSpan.role = "customer_address";
            if (!det.customer_address) det.customer_address = val;
          }
        } else if (/^(?:State name and )?Place of Supply\s*:$/i.test(lbl)) {
          valSpan.role = /\S\(/.test(val) ? "place_of_supply_compact" : "place_of_supply_spaced";
          if (!det.place_of_supply) det.place_of_supply = val;
        } else if (/^GSTIN\s*:$/i.test(lbl) && val.toUpperCase() === "UNREGISTERED") {
          valSpan.role = "customer_gstin";
          det.customer_gstin = val;
        } else if (/^Amount\s*\(in words\)\s*:$/i.test(lbl)) {
          valSpan.role = "amount_in_words";
          det.amount_in_words = val;
          if (!/^Rupees\b/i.test(val) && /\bRupees\b/i.test(val)) {
            det.words_style = "eternal";
          }
        }
      }

      // 3. Block-style "BILL TO" header (used by standard A4 invoices)
      if (/^bill\s*to\s*:?$/i.test(rowText) && rows[rIdx + 1]) {
        const nameSp = rows[rIdx + 1].spans[0];
        if (nameSp && nameSp.x < 300) {
          nameSp.role = "customer_name";
          if (!det.customer_name) det.customer_name = nameSp.str.trim();
        }
        if (rows[rIdx + 2]) {
          const addrSp = rows[rIdx + 2].spans[0];
          if (addrSp && addrSp.x < 300 && !/^(phone|email|gstin|place)/i.test(addrSp.str)) {
            addrSp.role = "customer_address";
            if (!det.customer_address) det.customer_address = addrSp.str.trim();
          }
        }
      }

      // 4. Multi-column Restaurant Tax Invoice Table rows (Page 1)
      const itemMatch = first.str.trim().match(/^(\d+)\s*x\s+(.+)$/i);
      if (itemMatch && spans.length >= 6) {
        det.has_p1_tax_table = true;
        first.role = "p1_item_particulars";
        const numSpans = spans.slice(1);
        tagP1NineColNumericSpans(numSpans, "p1_item");

        const qty = toNum(itemMatch[1], 1);
        const grossSp = numSpans.find(s => s.role === "p1_item_gross");
        const discSp = numSpans.find(s => s.role === "p1_item_disc");
        const cgstRateSp = numSpans.find(s => s.role === "p1_cgst_rate");
        const grossVal = grossSp ? toNum(grossSp.str, 100) : 100;
        const discVal = discSp ? toNum(discSp.str, 0) : 0;
        if (cgstRateSp) {
          const rVal = toNum(cgstRateSp.str.replace("%", ""), 2.5);
          det.cgst_rate = rVal;
          det.sgst_rate = rVal;
        }
        det.discount = discVal;
        det.items.push({
          name: itemMatch[2].trim(),
          qty,
          rate: round2(grossVal / qty)
        });
      } else if (/^Item\(s\)\s*Total$/i.test(first.str.trim()) && spans.length >= 5) {
        tagP1NineColNumericSpans(spans.slice(1), "p1_items_tot");
      } else if (/^Restaurant Delivery Charge$/i.test(first.str.trim())) {
        // Numbers sit on this row or 1 row below (vertically centered in 3-line label cell)
        for (let k = rIdx; k <= Math.min(rows.length - 1, rIdx + 2); k++) {
          const numSpans = rows[k].spans.filter(s => s.x > 200);
          if (numSpans.length >= 5) {
            tagP1NineColNumericSpans(numSpans, "p1_deliv");
            const gSp = numSpans.find(s => s.role === "p1_deliv_gross");
            if (gSp) det.delivery_charge = toNum(gSp.str, 0);
            break;
          }
        }
      } else if (/^Restaurant Packaging Charge$/i.test(first.str.trim())) {
        for (let k = rIdx; k <= Math.min(rows.length - 1, rIdx + 2); k++) {
          const numSpans = rows[k].spans.filter(s => s.x > 200);
          if (numSpans.length >= 5) {
            tagP1NineColNumericSpans(numSpans, "p1_pkg");
            const gSp = numSpans.find(s => s.role === "p1_pkg_gross");
            if (gSp) det.packaging_charge = toNum(gSp.str, 0);
            break;
          }
        }
      } else if (/^Total Value$/i.test(first.str.trim()) && spans.length >= 4) {
        tagP1NineColNumericSpans(spans.slice(1), "p1_grand");
        const totSp = spans.find(s => s.role === "p1_grand_total");
        if (totSp) det.grand_total = totSp.str.trim();
      } else if (/^Grand Total$/i.test(first.str.trim()) && spans.length >= 2) {
        const valSp = spans[spans.length - 1];
        valSp.role = "generic_grand_total";
        valSp.align = "right";
        det.grand_total = valSp.str.trim();
      }

      // 5. Page 2 Platform Fee Table
      if (spans.length >= 5 && spans.some(s => /^Platform fee$/i.test(s.str.trim()))) {
        const numSpans = spans.filter(s => s.x > 300);
        if (numSpans.length >= 4) {
          numSpans[0].role = "p2_pf_taxable"; numSpans[0].align = "center";
          numSpans[1].role = "p2_pf_cgst";    numSpans[1].align = "center";
          numSpans[2].role = "p2_pf_sgst";    numSpans[2].align = "center";
          numSpans[3].role = "p2_pf_total";   numSpans[3].align = "center";
          det.platform_fee = toNum(numSpans[0].str, 14.99);
        }
        const totRow = rows[rIdx + 1];
        if (totRow && /^Total$/i.test(totRow.spans[0]?.str.trim())) {
          const tNums = totRow.spans.filter(s => s.x > 300);
          if (tNums.length >= 4) {
            tNums[0].role = "p2_pf_taxable"; tNums[0].align = "center";
            tNums[1].role = "p2_pf_cgst";    tNums[1].align = "center";
            tNums[2].role = "p2_pf_sgst";    tNums[2].align = "center";
            tNums[3].role = "p2_pf_total";   tNums[3].align = "center";
          }
        }
      }
    }
  }

  if (!det.items.length) {
    det.items = [{ name: "Sample Item", qty: 1, rate: 100 }];
  }
  return det;
}

async function ingestPdfFileInBrowser(file, slugId, displayName) {
  const pdfjs = await loadPdfJs();
  const buf = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: buf, isEvalSupported: false }).promise;
  const PT_TO_PX = 96 / 72;
  const RENDER_SCALE = 2.0;

  const pagesOut = [];

  for (let pno = 1; pno <= pdf.numPages; pno++) {
    const page = await pdf.getPage(pno);
    const vp1 = page.getViewport({ scale: PT_TO_PX });
    const vpHi = page.getViewport({ scale: PT_TO_PX * RENDER_SCALE });

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(vpHi.width);
    canvas.height = Math.round(vpHi.height);
    const cctx = canvas.getContext("2d", { willReadFrequently: true });
    await page.render({ canvasContext: cctx, viewport: vpHi }).promise;

    const textContent = await page.getTextContent();
    const itemsOut = [];
    let spanIdx = 0;

    for (const item of textContent.items) {
      if (!item.str || !item.str.trim()) continue;
      spanIdx++;
      const tx = pdfjs.Util.transform(vp1.transform, item.transform);
      const fontPx = Math.max(8, Math.round(Math.hypot(tx[2], tx[3]) * 10) / 10);
      const x = Math.round(tx[4] * 10) / 10;
      const y = Math.round((tx[5] - fontPx * 0.88) * 10) / 10;
      const w = Math.max(8, Math.round(item.width * PT_TO_PX * 10) / 10);
      const h = Math.round(fontPx * 1.18 * 10) / 10;
      const bgHex = sampleCleanBackgroundHex(cctx, canvas.width, canvas.height, x, y, w, h, RENDER_SCALE);

      itemsOut.push({
        id: `p${pno}_s${spanIdx}`,
        str: item.str,
        x,
        y,
        w,
        right: Math.round((x + w) * 10) / 10,
        h,
        font_px: fontPx,
        bold: /bold/i.test(item.fontName || ""),
        bg: bgHex
      });
    }

    pagesOut.push({
      page_number: pno,
      width_pt: Math.round((vp1.width / PT_TO_PX) * 100) / 100,
      height_pt: Math.round((vp1.height / PT_TO_PX) * 100) / 100,
      width_px: Math.round(vp1.width * 100) / 100,
      height_px: Math.round(vp1.height * 100) / 100,
      bg_data_url: canvas.toDataURL("image/jpeg", 0.92),
      items: itemsOut
    });
  }

  const detected = analyzeAndTagPages(pagesOut);
  const sampleOrder = {
    order_number: detected.order_number || "ORD-1001",
    invoice_number: detected.invoice_number || "INV-1001",
    ...(detected.platform_invoice_number ? { platform_invoice_number: detected.platform_invoice_number } : {}),
    date: detected.date || new Date().toISOString().slice(0, 10),
    customer: {
      name: detected.customer_name || "Customer Name",
      address: detected.customer_address || "",
      ...(detected.customer_gstin ? { gstin: detected.customer_gstin } : {}),
      ...(detected.place_of_supply ? { place_of_supply: detected.place_of_supply } : {})
    },
    ...(detected.company_name || detected.legal_entity_name ? {
      company: {
        ...(detected.legal_entity_name ? { legal_entity_name: detected.legal_entity_name } : {}),
        ...(detected.company_name ? { name: detected.company_name } : {}),
        ...(detected.company_address ? { address: detected.company_address } : {}),
        ...(detected.company_gstin ? { gstin: detected.company_gstin } : {}),
        ...(detected.company_fssai ? { fssai: detected.company_fssai } : {})
      }
    } : {}),
    items: detected.items,
    discount: detected.discount || 0,
    ...(detected.has_p1_tax_table ? {
      delivery_charge: detected.delivery_charge || 0,
      packaging_charge: detected.packaging_charge || 0,
      platform_fee: detected.platform_fee || 14.99
    } : {
      tax_mode: "cgst_sgst",
      tax_rate: 5
    }),
    replacements: {}
  };

  return {
    id: slugId,
    name: displayName,
    builtin: false,
    render_scale: RENDER_SCALE,
    page_size: `${pagesOut[0]?.width_pt || 595}pt x ${pagesOut[0]?.height_pt || 842}pt (${pagesOut.length}p)`,
    description: `Browser-ingested ${pagesOut.length}-page PDF template (${file.name}). Edit JSON fields or click any text directly in the preview to edit inline.`,
    detected,
    defaults: {},
    sample_order: sampleOrder,
    pages: pagesOut
  };
}

/* ------------------------------ UI Controller ------------------------------ */

let allPacks = [];
let activePack = null;
let renderSeq = 0;
let exporting = false;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizeCustomPack(pack) {
  if (!isRecord(pack) || typeof pack.id !== "string" ||
      !/^[a-z0-9_][a-z0-9_-]*$/.test(pack.id) || !isRecord(pack.sample_order)) {
    throw new Error("Invalid template pack. Choose an exported .pack.json file.");
  }

  // The first studio release exported built-ins without a base_builtin_id.
  const baseId = pack.base_builtin_id || (pack.builtin === true ? pack.id : null);
  if (baseId) {
    const base = BUILTIN_PACKS.find(b => b.id === baseId);
    if (!base) throw new Error("This template pack refers to an unavailable built-in layout.");
    return {
      ...pack, id: pack.id === base.id ? `${base.id}_custom` : pack.id,
      builtin: false, base_builtin_id: base.id
    };
  }

  if (!Array.isArray(pack.pages) || !pack.pages.length) {
    throw new Error("The template pack has no PDF pages.");
  }
  let legacy = false;
  const pages = pack.pages.map((pg, pageIndex) => {
    if (!isRecord(pg) || ![pg.width_px, pg.height_px, pg.width_pt, pg.height_pt]
      .every(n => Number.isFinite(n) && n > 0) ||
      typeof pg.bg_data_url !== "string" ||
      !/^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/]/i.test(pg.bg_data_url) ||
      !Array.isArray(pg.items)) {
      throw new Error(`Invalid page ${pageIndex + 1} in this template pack.`);
    }
    const items = pg.items.map((it, i) => {
      if (!isRecord(it) || typeof it.str !== "string" ||
          ![it.x, it.y, it.w, it.h, it.font_px].every(Number.isFinite)) {
        throw new Error(`Invalid text span on template page ${pageIndex + 1}.`);
      }
      if (!it.id) legacy = true;
      return {
        ...it, id: it.id || `p${pageIndex + 1}_s${i + 1}`,
        right: Number.isFinite(it.right) ? it.right : it.x + it.w,
        wrap_w: Number.isFinite(it.wrap_w) ? it.wrap_w : undefined
      };
    });
    return { ...pg, items };
  });
  const detected = isRecord(pack.detected) ? { ...pack.detected } : {};
  const sample = { ...pack.sample_order };
  if (legacy) {
    const tagged = analyzeAndTagPages(pages);
    for (const [key, value] of Object.entries(tagged)) {
      if (value !== "" && !(Array.isArray(value) && key === "items")) detected[key] = value;
    }
    const customer = { ...sample.customer };
    if (!pack.detected?.customer_name && customer.name === "Customer Name" && tagged.customer_name) {
      customer.name = tagged.customer_name;
    }
    if (!customer.address && tagged.customer_address) customer.address = tagged.customer_address;
    sample.customer = customer;
  }
  return {
    ...pack, builtin: false, pages, detected, sample_order: sample,
    render_scale: Number.isFinite(pack.render_scale) && pack.render_scale > 0 ? pack.render_scale : 2
  };
}

function refreshTemplateDropdown(selectId = null) {
  allPacks = [...BUILTIN_PACKS, ...loadCustomPacks()];
  const sel = document.getElementById("templateSelect");
  sel.innerHTML = "";
  for (const p of allPacks) {
    const opt = document.createElement("option");
    opt.value = p.id;
    opt.textContent = p.builtin ? p.name : `★ ${p.name}`;
    sel.appendChild(opt);
  }
  if (selectId && allPacks.some(p => p.id === selectId)) {
    sel.value = selectId;
  }
  onSelectTemplate();
}

function onSelectTemplate() {
  const id = document.getElementById("templateSelect").value;
  const selected = allPacks.find(p => p.id === id) || allPacks[0];
  try {
    activePack = BUILTIN_PACKS.includes(selected) ? selected : normalizeCustomPack(selected);
  } catch (error) {
    renderSeq++;
    activePack = null;
    document.getElementById("previewFrame").srcdoc = "";
    setStatus(document.getElementById("jsonStatus"), error.message, true);
    return;
  }

  document.getElementById("templateDesc").textContent = activePack.description || "";
  document.getElementById("previewMeta").textContent =
    `Template: ${activePack.name} • Page: ${activePack.page_size}`;
  document.getElementById("btnDeletePack").classList.toggle("hidden", Boolean(activePack.builtin));

  resetSampleJson();
}

function resetSampleJson() {
  if (!activePack) return;
  const editor = document.getElementById("jsonEditor");
  editor.value = JSON.stringify(activePack.sample_order, null, 2);
  renderFromEditor();
}

function setStatus(status, message, error = false) {
  status.className = `status-bar ${error ? "err" : "ok"}`;
  status.textContent = message;
}

function readEditorOrder() {
  let order;
  try {
    order = JSON.parse(document.getElementById("jsonEditor").value);
  } catch (error) {
    throw new Error(`Invalid JSON: ${error.message}`);
  }
  if (!isRecord(order)) throw new Error("Invoice data must be a JSON object.");
  if ("sample_order" in order && ("pages" in order || "base_builtin_id" in order || order.builtin)) {
    throw new Error("Use Import Saved Template Pack for .pack.json files.");
  }
  if (order.replacements !== undefined && !isRecord(order.replacements)) {
    throw new Error("replacements must be a JSON object.");
  }
  return order;
}

async function renderInvoice(pack, order) {
  if (!pack) throw new Error("Select a valid template first.");
  const ctx = computeInvoiceContext(order, pack.defaults || {});
  const layout = pack.base_builtin_id ? BUILTIN_PACKS.find(b => b.id === pack.base_builtin_id) : pack;
  const html = layout.render ? layout.render(ctx) : await renderIngestedPackAsync(pack, order, ctx);
  const ref = String(ctx.order_number || ctx.invoice_number || "bill").replace(/[^A-Za-z0-9_-]/g, "_");
  return {
    html, filename: `Invoice_${ref}`,
    previewStatus: layout.render
      ? `Valid JSON — Grand Total: ${ctx.currency}${ctx.totals.grand_total_fmt} (${ctx.line_items.length} item(s))`
      : "Valid JSON — Review the fields and totals shown on every page before exporting."
  };
}

async function renderFromEditor() {
  const seq = ++renderSeq;
  const status = document.getElementById("jsonStatus");
  if (!exporting) document.getElementById("exportStatus").classList.add("hidden");
  try {
    const invoice = await renderInvoice(activePack, readEditorOrder());
    if (seq !== renderSeq) return;
    document.getElementById("previewFrame").srcdoc = invoice.html;
    setStatus(status, invoice.previewStatus);
  } catch (error) {
    if (seq === renderSeq) setStatus(status, error.message, true);
  }
}

function switchTab(tab) {
  const isGen = tab === "generate";
  document.getElementById("btnTabGenerate").classList.toggle("active", isGen);
  document.getElementById("btnTabIngest").classList.toggle("active", !isGen);
  document.getElementById("paneGenerate").classList.toggle("hidden", !isGen);
  document.getElementById("paneIngest").classList.toggle("hidden", isGen);
}

function downloadBlob(filename, content, mime) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function waitForInvoiceAssets(doc) {
  await Promise.all([...doc.images].map(img => img.decode()));
  await doc.fonts.ready;
}

async function renderPdfFile(html) {
  const JsPDF = window.jspdf?.jsPDF;
  if (!JsPDF || !window.html2canvas) {
    throw new Error("The PDF renderer could not load. Reload the page or use Print / Save as PDF.");
  }

  // Capture an isolated document so live preview updates cannot replace it mid-export.
  const frame = document.createElement("iframe");
  frame.className = "export-frame";
  frame.title = "PDF export";
  frame.setAttribute("aria-hidden", "true");
  frame.setAttribute("sandbox", "allow-same-origin");
  frame.tabIndex = -1;
  try {
    await new Promise(resolve => {
      frame.addEventListener("load", resolve, { once: true });
      frame.srcdoc = html;
      document.body.appendChild(frame);
    });
    const doc = frame.contentDocument;
    await waitForInvoiceAssets(doc);

    const capture = el => window.html2canvas(el, { scale: 2, backgroundColor: "#ffffff", logging: false });
    const pdfPages = [...doc.querySelectorAll(".pdf-page")];

    if (pdfPages.length) {
      let pdf;
      for (const pg of pdfPages) {
        const width = Number(pg.dataset.ptW);
        const height = Number(pg.dataset.ptH);
        const orientation = width > height ? "landscape" : "portrait";
        const format = [width, height];
        if (pdf) {
          pdf.addPage(format, orientation);
        } else {
          pdf = new JsPDF({ orientation, unit: "pt", format, compress: true });
        }
        const canvas = await capture(pg);
        pdf.addImage(canvas.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, width, height);
      }
      return pdf.output("blob");
    }

    const receipt = doc.querySelector(".rcpt");
    const canvas = await capture(receipt || doc.querySelector(".sheet, .wrap") || doc.body);
    const image = canvas.toDataURL("image/jpeg", 0.95);
    if (receipt) {
      const width = 226.77; // 80mm
      const height = canvas.height / canvas.width * width;
      const pdf = new JsPDF({ orientation: height < width ? "landscape" : "portrait", unit: "pt", format: [width, height] });
      pdf.addImage(image, "JPEG", 0, 0, width, height);
      return pdf.output("blob");
    }

    const pdf = new JsPDF({ unit: "pt", format: "a4", compress: true });
    const margin = 28;
    const width = pdf.internal.pageSize.getWidth() - 2 * margin;
    const height = canvas.height / canvas.width * width;
    const availableHeight = pdf.internal.pageSize.getHeight() - 2 * margin;
    if (height > availableHeight) {
      throw new Error("This invoice spans multiple pages. Use Print / Save as PDF to retain its layout.");
    }
    pdf.addImage(image, "JPEG", margin, margin, width, height);
    return pdf.output("blob");
  } finally {
    frame.remove();
  }
}

function commitActiveInlineEdit() {
  const focused = document.getElementById("previewFrame").contentDocument?.activeElement;
  if (focused?.matches(".pdf-span[contenteditable]")) focused.blur();
}

async function exportInvoice(format) {
  if (exporting) return;
  const status = document.getElementById("exportStatus");
  const buttons = document.querySelectorAll("#btnDownloadHtml, #btnPrintPdf, #btnDownloadPdf");
  let printWindow;
  try {
    commitActiveInlineEdit();
    const order = readEditorOrder();
    const pack = activePack;
    if (!pack) throw new Error("Select a valid template first.");
    if (format === "print") {
      // Open within the click's user activation, before any asynchronous rendering.
      printWindow = window.open("", "_blank");
      if (!printWindow) throw new Error("The print window was blocked. Allow pop-ups or use Download PDF.");
      printWindow.opener = null;
    }
    exporting = true;
    buttons.forEach(button => { button.disabled = true; });
    setStatus(status, "Preparing invoice...");
    const invoice = await renderInvoice(pack, order);
    if (format === "print") {
      const doc = printWindow.document;
      doc.open();
      doc.write(invoice.html);
      doc.close();
      await waitForInvoiceAssets(doc);
      printWindow.focus();
      printWindow.print();
      setStatus(status, "Invoice opened in the print tab. Choose Save as PDF in the print dialog.");
    } else if (format === "pdf") {
      const pdf = await renderPdfFile(invoice.html);
      downloadBlob(`${invoice.filename}.pdf`, pdf, "application/pdf");
      setStatus(status, `PDF ready: ${invoice.filename}.pdf. Check your downloads.`);
    } else {
      downloadBlob(`${invoice.filename}.html`, invoice.html, "text/html;charset=utf-8");
      setStatus(status, "Invoice HTML ready. Check your downloads.");
    }
  } catch (error) {
    printWindow?.close();
    setStatus(status, error.message, true);
  } finally {
    exporting = false;
    buttons.forEach(button => { button.disabled = false; });
  }
}

function enableInlineEditing(frame) {
  const doc = frame.contentDocument;
  doc.querySelectorAll(".pdf-span").forEach(span => {
    const original = span.textContent;
    span.setAttribute("contenteditable", "plaintext-only");
    span.spellcheck = false;
    span.title = "Click to edit inline";
    span.addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        span.blur();
      }
    });
    span.addEventListener("blur", () => {
      const value = span.innerText.replace(/\r?\n$/, "");
      if (value === original || doc !== frame.contentDocument) return;
      try {
        const order = readEditorOrder();
        order.replacements = { ...order.replacements, [span.dataset.spanId]: value };
        document.getElementById("jsonEditor").value = JSON.stringify(order, null, 2);
        renderFromEditor();
      } catch (error) {
        span.textContent = original;
        setStatus(document.getElementById("jsonStatus"), `Inline edit not saved: ${error.message}`, true);
      }
    });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("btnTabGenerate").addEventListener("click", () => switchTab("generate"));
  document.getElementById("btnTabIngest").addEventListener("click", () => switchTab("ingest"));
  document.getElementById("templateSelect").addEventListener("change", onSelectTemplate);
  document.getElementById("jsonEditor").addEventListener("input", renderFromEditor);
  const preview = document.getElementById("previewFrame");
  preview.addEventListener("load", () => enableInlineEditing(preview));

  document.getElementById("btnResetJson").addEventListener("click", resetSampleJson);
  document.getElementById("btnFormatJson").addEventListener("click", () => {
    const ed = document.getElementById("jsonEditor");
    try {
      ed.value = JSON.stringify(JSON.parse(ed.value), null, 2);
      renderFromEditor();
    } catch {
      renderFromEditor();
    }
  });

  document.getElementById("btnCopyJson").addEventListener("click", async () => {
    await navigator.clipboard.writeText(document.getElementById("jsonEditor").value);
    const st = document.getElementById("jsonStatus");
    st.textContent = "Copied JSON to clipboard!";
  });

  document.getElementById("jsonFileInput").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    document.getElementById("jsonEditor").value = await file.text();
    renderFromEditor();
    e.target.value = "";
  });

  document.getElementById("btnDownloadHtml").addEventListener("click", () => exportInvoice("html"));
  document.getElementById("btnDownloadPdf").addEventListener("click", () => exportInvoice("pdf"));
  document.getElementById("btnPrintPdf").addEventListener("click", () => exportInvoice("print"));

  document.getElementById("btnExportPack").addEventListener("click", () => {
    if (!activePack) return;
    let currentJson;
    try {
      commitActiveInlineEdit();
      currentJson = readEditorOrder();
    } catch (error) {
      setStatus(document.getElementById("exportStatus"), error.message, true);
      return;
    }
    const exportData = activePack.builtin
      ? {
          id: `${activePack.id}_custom`,
          name: `${activePack.name} (Custom)`,
          builtin: false,
          base_builtin_id: activePack.id,
          page_size: activePack.page_size,
          description: `Customized preset based on ${activePack.name}`,
          defaults: activePack.defaults,
          sample_order: currentJson
        }
      : {
          ...activePack,
          render: undefined,
          sample_order: currentJson
        };
    downloadBlob(`${exportData.id}.pack.json`, JSON.stringify(exportData, null, 2), "application/json");
  });

  document.getElementById("btnDeletePack").addEventListener("click", () => {
    if (!activePack || activePack.builtin) return;
    const remaining = loadCustomPacks().filter(p => p.id !== activePack.id);
    saveCustomPacks(remaining);
    refreshTemplateDropdown("generic_gst");
  });

  document.getElementById("pdfInput").addEventListener("change", (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const slug = f.name.replace(/\.pdf$/i, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    document.getElementById("ingestId").value = slug || "custom_pdf";
    document.getElementById("ingestName").value = `Custom (${f.name})`;
  });

  document.getElementById("btnRunIngest").addEventListener("click", async () => {
    const status = document.getElementById("ingestStatus");
    const file = document.getElementById("pdfInput").files[0];
    if (!file) {
      status.className = "status-bar err";
      status.textContent = "Please choose a sample PDF file first.";
      return;
    }
    const slug = (document.getElementById("ingestId").value || "custom_pdf")
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, "_");
    const name = document.getElementById("ingestName").value.trim() || `Custom (${file.name})`;

    status.className = "status-bar ok";
    status.textContent = "Extracting PDF pages, tables & coordinates locally in your browser...";

    try {
      if (BUILTIN_PACKS.some(p => p.id === slug)) {
        throw new Error("Choose a different template ID; this one is used by a built-in template.");
      }
      const pack = normalizeCustomPack(await ingestPdfFileInBrowser(file, slug, name));
      const existing = loadCustomPacks().filter(p => p.id !== pack.id);
      existing.push(pack);
      saveCustomPacks(existing);

      status.className = "status-bar ok";
      status.textContent = `Saved template '${pack.id}' in browser localStorage! Switching to JSON generator...`;
      refreshTemplateDropdown(pack.id);
      setTimeout(() => switchTab("generate"), 350);
    } catch (err) {
      status.className = "status-bar err";
      status.textContent = `PDF Ingest failed: ${err.message}`;
    }
  });

  document.getElementById("importPackInput").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const status = document.getElementById("ingestStatus");
    try {
      const pack = normalizeCustomPack(JSON.parse(await file.text()));
      if (BUILTIN_PACKS.some(p => p.id === pack.id)) {
        throw new Error("This pack uses a reserved built-in template ID.");
      }
      const existing = loadCustomPacks().filter(p => p.id !== pack.id);
      existing.push(pack);
      saveCustomPacks(existing);
      refreshTemplateDropdown(pack.id);
      switchTab("generate");
    } catch (err) {
      status.className = "status-bar err";
      status.textContent = `Import error: ${err.message}`;
    }
    e.target.value = "";
  });

  refreshTemplateDropdown("generic_gst");
});

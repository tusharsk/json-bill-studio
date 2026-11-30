/* ============================================================================
 * JSON Invoice & Bill Studio — 100% Client-Side Engine (GitHub Pages Ready)
 * ============================================================================ */

const STORAGE_KEY_PACKS = "json_bill_studio_custom_packs_v1";

if (window.pdfjsLib) {
  window.pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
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

/* --------------------- Invoice Context Calculation Engine ------------------ */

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
        name: "Tushar Kumar",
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
        name: "TUSHAR STUDIO CONSULTING",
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
        account_name: "Tushar Studio Consulting",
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

function resolveIngestedText(rawText, ctx, detected) {
  let out = rawText;

  // 1. User-specified custom text replacements in JSON: "replacements": {"Old": "New"}
  if (ctx.replacements && typeof ctx.replacements === "object") {
    for (const [k, v] of Object.entries(ctx.replacements)) {
      if (k && out.includes(k)) {
        out = out.split(k).join(String(v));
      }
    }
  }

  // 2. Auto-detected dynamic fields from sample PDF
  const pairs = [
    [detected.first_item_particulars, ctx.line_items[0]?.particulars],
    [detected.invoice_number, ctx.bill.invoice_number],
    [detected.order_number, ctx.order_number],
    [detected.customer_name, ctx.customer.name],
    [detected.customer_address, ctx.customer.address],
    [detected.date, ctx.bill.date_dmy],
    [detected.amount_in_words, ctx.totals.amount_in_words],
    [detected.grand_total, ctx.totals.grand_total_fmt]
  ];

  for (const [needle, replacement] of pairs) {
    if (needle && String(needle).length >= 3 && replacement !== undefined && out.includes(needle)) {
      out = out.split(needle).join(String(replacement));
    }
  }
  return out;
}

function renderIngestedPack(pack, ctx) {
  const pages = pack.pages || [];
  const first = pages[0] || { width_pt: 595.28, height_pt: 841.89, width_px: 794, height_px: 1122 };
  const detected = pack.detected || {};

  const pagesHtml = pages.map(pg => {
    const overlays = (pg.items || []).map(it => {
      const updated = resolveIngestedText(it.str, ctx, detected);
      if (updated === it.str) return "";
      const bg = it.bg || "#ffffff";
      return `<div style="position:absolute;left:${it.x - 1}px;top:${it.y - 1}px;min-width:${it.w + 4}px;height:${it.h + 3}px;background:${bg};font-size:${it.font_px}px;font-weight:${it.bold ? 700 : 400};line-height:1.1;white-space:pre;color:#000;">${escapeHtml(updated)}</div>`;
    }).join("\n");

    return `
      <div class="pdf-page" style="width:${pg.width_px}px;height:${pg.height_px - 0.5}px;">
        <img src="${pg.bg_data_url}" style="width:100%;height:100%;display:block;" alt="" />
        ${overlays}
      </div>`;
  }).join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(ctx.bill.invoice_number)}</title>
  <style>
    @page { size: ${first.width_pt}pt ${first.height_pt}pt; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    html, body { background: #fff; font-family: Arial, Helvetica, sans-serif; }
    .pdf-page { position: relative; overflow: hidden; background: #fff; }
    .pdf-page + .pdf-page { break-before: page; page-break-before: always; }
  </style>
</head>
<body>
${pagesHtml}
</body>
</html>`;
}

/* --------------------- Browser PDF.js Ingestion Pipeline ------------------- */

function detectMetadataFromLines(lines) {
  const joined = lines.join("\n");
  const det = {
    invoice_number: "",
    order_number: "",
    date: "",
    customer_name: "",
    customer_address: "",
    place_of_supply: "",
    amount_in_words: "",
    grand_total: "",
    first_item_particulars: "",
    items: []
  };

  const rules = [
    ["invoice_number", /Invoice\s*(?:No\.?|Number|#)\s*[:\-]?\s*([A-Za-z0-9/\-_]{4,})/i],
    ["order_number", /Order\s*(?:ID|No\.?|Number|#)\s*[:\-]?\s*([A-Za-z0-9/\-_]{4,})/i],
    ["date", /(?:Invoice\s*Date|Order\s*Date|Date)\s*[:\-]?\s*(\d{1,4}[/\-]\d{1,2}[/\-]\d{1,4})/i],
    ["customer_name", /(?:^|\n)[ \t]*(?:Customer\s*Name|Buyer\s*Name|Name)\s*[:\-][ \t]*(.+)/i],
    ["customer_address", /(?:Delivery\s*Address|Billing\s*Address|Customer\s*Address)\s*[:\-][ \t]*(.+)/i],
    ["place_of_supply", /Place\s*of\s*Supply\s*[:\-][ \t]*(.+)/i],
    ["amount_in_words", /((?:Rupees\s+[A-Za-z ]+Only|[A-Za-z ]+Rupees(?:\s+And\s+[A-Za-z ]+Paisa)?\s+Only))/i]
  ];

  for (const [k, rx] of rules) {
    const m = joined.match(rx);
    if (m) det[k] = m[1].trim();
  }

  for (let i = 0; i < lines.length; i++) {
    if (/^bill\s*to\s*:?$/i.test(lines[i].trim()) && !det.customer_name && lines[i + 1]) {
      det.customer_name = lines[i + 1].trim();
      if (!det.customer_address && lines[i + 2]) det.customer_address = lines[i + 2].trim();
    }
    const itemMatch = lines[i].trim().match(/^(\d+)\s*x\s+(.+)$/i);
    if (itemMatch) {
      if (!det.first_item_particulars) det.first_item_particulars = lines[i].trim();
      det.items.push({ qty: Number(itemMatch[1]), name: itemMatch[2].trim(), rate: 100 });
    }
  }
  if (!det.items.length) det.items = [{ name: "Sample Item", qty: 1, rate: 100 }];
  return det;
}

async function ingestPdfFileInBrowser(file, slugId, displayName) {
  if (!window.pdfjsLib) {
    throw new Error("PDF.js library failed to load. Check your internet connection.");
  }
  const buf = await file.arrayBuffer();
  const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
  const PT_TO_PX = 96 / 72;
  const RENDER_SCALE = 2.0;

  const pagesOut = [];
  const allLines = [];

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

    for (const item of textContent.items) {
      if (!item.str || !item.str.trim()) continue;
      allLines.push(item.str.trim());
      const tx = window.pdfjsLib.Util.transform(vp1.transform, item.transform);
      const fontPx = Math.max(8, Math.round(Math.hypot(tx[2], tx[3]) * 10) / 10);
      const x = Math.round(tx[4] * 10) / 10;
      const y = Math.round((tx[5] - fontPx * 0.88) * 10) / 10;
      const w = Math.max(12, Math.round(item.width * PT_TO_PX * 10) / 10);
      const h = Math.round(fontPx * 1.18 * 10) / 10;

      // Sample top-left pixel background so dynamic overlay blends seamlessly
      const sx = Math.max(0, Math.min(canvas.width - 1, Math.floor(x * RENDER_SCALE)));
      const sy = Math.max(0, Math.min(canvas.height - 1, Math.floor(Math.max(0, y - 2) * RENDER_SCALE)));
      const pxData = cctx.getImageData(sx, sy, 1, 1).data;
      const bgHex =
        "#" +
        [pxData[0], pxData[1], pxData[2]]
          .map(v => v.toString(16).padStart(2, "0"))
          .join("");

      itemsOut.push({
        str: item.str,
        x,
        y,
        w,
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
      bg_data_url: canvas.toDataURL("image/jpeg", 0.9),
      items: itemsOut
    });
  }

  const detected = detectMetadataFromLines(allLines);
  const sampleOrder = {
    order_number: detected.order_number || "ORD-1001",
    invoice_number: detected.invoice_number || "INV-1001",
    date: detected.date || new Date().toISOString().slice(0, 10),
    customer: {
      name: detected.customer_name || "Customer Name",
      address: detected.customer_address || "",
      place_of_supply: detected.place_of_supply || ""
    },
    items: detected.items,
    discount: 0,
    tax_mode: "cgst_sgst",
    tax_rate: 5,
    replacements: {}
  };

  return {
    id: slugId,
    name: displayName,
    builtin: false,
    page_size: `${pagesOut[0]?.width_pt || 595}pt x ${pagesOut[0]?.height_pt || 842}pt (${pagesOut.length}p)`,
    description: `Browser-ingested ${pagesOut.length}-page PDF template (${file.name}). Edit JSON fields or add "replacements": {"Old text": "New text"} to override any span.`,
    detected,
    defaults: {},
    sample_order: sampleOrder,
    pages: pagesOut
  };
}

/* ------------------------------ UI Controller ------------------------------ */

let allPacks = [];
let activePack = null;
let lastRenderedHtml = "";

function getAllPacks() {
  return [...BUILTIN_PACKS, ...loadCustomPacks()];
}

function refreshTemplateDropdown(selectId = null) {
  allPacks = getAllPacks();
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
  activePack = allPacks.find(p => p.id === id) || allPacks[0];
  if (!activePack) return;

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

function renderFromEditor() {
  const editor = document.getElementById("jsonEditor");
  const status = document.getElementById("jsonStatus");
  try {
    const parsed = JSON.parse(editor.value);
    const ctx = computeInvoiceContext(parsed, activePack.defaults || {});
    lastRenderedHtml = activePack.builtin
      ? activePack.render(ctx)
      : renderIngestedPack(activePack, ctx);

    document.getElementById("previewFrame").srcdoc = lastRenderedHtml;
    status.className = "status-bar ok";
    status.textContent = `Valid JSON — Grand Total: ${ctx.currency}${ctx.totals.grand_total_fmt} (${ctx.line_items.length} item(s))`;
  } catch (err) {
    status.className = "status-bar err";
    status.textContent = `JSON Error: ${err.message}`;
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
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ----------------------------- Event Listeners ----------------------------- */

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("btnTabGenerate").addEventListener("click", () => switchTab("generate"));
  document.getElementById("btnTabIngest").addEventListener("click", () => switchTab("ingest"));
  document.getElementById("templateSelect").addEventListener("change", onSelectTemplate);
  document.getElementById("jsonEditor").addEventListener("input", renderFromEditor);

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

  document.getElementById("btnDownloadHtml").addEventListener("click", () => {
    if (!lastRenderedHtml) return;
    downloadBlob(`Invoice_${Date.now()}.html`, lastRenderedHtml, "text/html;charset=utf-8");
  });

  document.getElementById("btnPrintPdf").addEventListener("click", () => {
    const frame = document.getElementById("previewFrame");
    if (frame && frame.contentWindow) {
      frame.contentWindow.focus();
      frame.contentWindow.print();
    }
  });

  document.getElementById("btnExportPack").addEventListener("click", () => {
    if (!activePack) return;
    const exportData = activePack.builtin
      ? { ...activePack, render: undefined, note: "Built-in pack metadata" }
      : activePack;
    downloadBlob(`${activePack.id}.pack.json`, JSON.stringify(exportData, null, 2), "application/json");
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
    if (!document.getElementById("ingestId").value) document.getElementById("ingestId").value = slug || "custom_pdf";
    if (!document.getElementById("ingestName").value) document.getElementById("ingestName").value = `Custom (${f.name})`;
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
    status.textContent = "Extracting PDF pages & text coordinates locally in your browser...";

    try {
      const pack = await ingestPdfFileInBrowser(file, slug, name);
      const existing = loadCustomPacks().filter(p => p.id !== pack.id);
      existing.push(pack);
      saveCustomPacks(existing);

      status.className = "status-bar ok";
      status.textContent = `Saved template '${pack.id}' in browser localStorage! Switching to JSON generator...`;
      refreshTemplateDropdown(pack.id);
      setTimeout(() => switchTab("generate"), 500);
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
      const pack = JSON.parse(await file.text());
      if (!pack.id || !Array.isArray(pack.pages)) {
        throw new Error("Invalid .pack.json file.");
      }
      pack.builtin = false;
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

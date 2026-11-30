# JSON Invoice & Bill Studio

[Invoice Studio](https://tusharsk.github.io/json-bill-studio/) renders invoices from order JSON. It uses the same standard invoice calculator and A4 HTML template as the local Python CLI, running Python and Jinja in a browser worker with Pyodide.

1. Paste order JSON or select a `.json` file. Enter your own invoice number and business information.
2. Select **Generate preview** and check the item rows and totals.
3. Select **Print / Save as PDF** and choose **Save as PDF** in your browser's print dialog. Long invoices flow across pages; the output is not a screenshot.

Try **Load food-order sample** to preview a [fictional food order](./examples/food-order.json) in the standard layout.

The browser downloads the Python runtime and template code on first use. Invoice data stays in the browser. The hosted app includes the brand-neutral standard template only, not private vendor packs or the local invoice number counter.

[The legacy browser app](https://tusharsk.github.io/json-bill-studio/browser.html) remains available on the same origin to recover saved packs in the original browser and profile. These `.pack.json` files are not directly compatible with the Python templates.

The legacy app uses [html2canvas](https://github.com/niklasvh/html2canvas) and [jsPDF](https://github.com/parallax/jsPDF) under their MIT licenses.

> **Authorized Use Notice:** Use this tool strictly to create legitimate invoices, bills of supply, or receipts for your own business, freelance work, or entities you are authorized to bill on behalf of.

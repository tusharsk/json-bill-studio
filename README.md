# JSON Invoice & Bill Studio

[The website](https://tusharsk.github.io/json-bill-studio/) is a launch page for the local Python Invoice Studio. GitHub Pages serves the instructions, not the Python engine.

From your existing invoice generator project folder, run `python bill_tool.py serve --open`. Keep the terminal open and use [the local Studio](http://127.0.0.1:8765/) on the same computer. No invoice data is sent to GitHub Pages.

[The legacy browser app](https://tusharsk.github.io/json-bill-studio/browser.html) remains available on the same origin to recover packs from the original browser and profile. Select a saved pack and click **Export Pack**. These `.pack.json` files are not directly compatible with the Python templates.

The legacy app uses [html2canvas](https://github.com/niklasvh/html2canvas) and [jsPDF](https://github.com/parallax/jsPDF) under their MIT licenses.

> **Authorized Use Notice:** Use this tool strictly to create legitimate invoices, bills of supply, or receipts for your own business, freelance work, or entities you are authorized to bill on behalf of.

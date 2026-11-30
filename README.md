# JSON Invoice & Bill Studio

100% client-side, serverless **JSON & PDF-Template Invoice Generator** hosted on GitHub Pages.

- **Live App:** https://tusharsk.github.io/json-bill-studio/
- **Generate:** Pick a layout, edit or load an order JSON object, check the preview, and select **Download PDF**. Use **Print / Save as PDF** for your browser's native printing, especially for long built-in invoices.
- **Use a saved pack:** Open **Ingest PDF Template** and select **Import Saved Template Pack** for `.pack.json` files. **Load .json** is for order data, not template packs.
- **Ingest a PDF:** Select a PDF template you are authorized to use. PDF.js is loaded when needed to read the file in your browser. Imported layouts stay fixed; check that the fields and totals shown are correct before exporting.
- **Local processing:** The studio does not upload invoice data or PDFs. Imported packs are stored in your browser; export a pack to move it to another browser or device.

The direct download uses [html2canvas](https://github.com/niklasvh/html2canvas) and [jsPDF](https://github.com/parallax/jsPDF) served with this site under their MIT licenses. It renders the pages as images; native printing can preserve selectable text.

> **Authorized Use Notice:** Use this tool strictly to create legitimate invoices, bills of supply, or receipts for your own business, freelance work, or entities you are authorized to bill on behalf of.

const SAMPLE = {
  title: "SAMPLE INVOICE",
  invoice_number: "INV-EXAMPLE-001",
  order_number: "ORD-EXAMPLE-001",
  date: "2026-01-15",
  company: { name: "Example Studio", email: "billing@example.com" },
  customer: { name: "Example Customer" },
  items: [
    { name: "Design consultation", qty: 2, rate: "1500.00" },
    { name: "Project setup", qty: 1, rate: "500.00" },
  ],
  discount: "100.00",
  tax_mode: "cgst_sgst",
  tax_rate: "18.00",
};

const editor = document.querySelector("#orderJson");
const status = document.querySelector("#studioStatus");
const preview = document.querySelector("#invoicePreview");
const printButton = document.querySelector("#printButton");
const previewButton = document.querySelector("#previewButton");
let worker;
let revision = 0;
let renderedInvoice = null;

function showStatus(message, error = false) {
  status.textContent = message;
  status.toggleAttribute("data-error", error);
}

function invalidate(message) {
  revision++;
  renderedInvoice = null;
  printButton.disabled = true;
  previewButton.disabled = false;
  if (message) showStatus(message);
}

function openWorker() {
  const instance = new Worker(new URL("./invoice-worker.js?v=3", document.baseURI));
  instance.addEventListener("message", ({ data }) => {
    if (data.id !== revision) return;
    previewButton.disabled = false;
    if (data.error) {
      preview.srcdoc = "";
      showStatus(data.error, true);
      return;
    }
    renderedInvoice = data.invoice;
    preview.srcdoc = renderedInvoice.html;
    printButton.disabled = false;
    showStatus(`Ready: ${renderedInvoice.item_count} line item(s) · Total ${renderedInvoice.total}`);
  });
  instance.addEventListener("error", event => {
    if (worker !== instance) return;
    instance.terminate();
    worker = undefined;
    invalidate();
    showStatus(`Could not start the invoice engine. ${event.message} Try reloading the page.`, true);
  });
  return instance;
}

function generatePreview() {
  invalidate("Rendering the invoice. The Python engine may take a moment on the first load.");
  previewButton.disabled = true;
  try {
    if (location.protocol === "file:") {
      throw new Error("Open Invoice Studio on GitHub Pages or serve the staged files over HTTP.");
    }
    worker ??= openWorker();
    worker.postMessage({ id: revision, source: editor.value });
  } catch (error) {
    previewButton.disabled = false;
    showStatus(error.message, true);
  }
}

function loadSample() {
  editor.value = JSON.stringify(SAMPLE, null, 2);
  generatePreview();
}

async function loadOrderJson(read, errorMessage) {
  invalidate("Loading order JSON...");
  const selectedAt = revision;
  try {
    const text = await read();
    if (selectedAt !== revision) return;
    editor.value = text;
    generatePreview();
  } catch (error) {
    if (selectedAt === revision) showStatus(`${errorMessage}: ${error.message}`, true);
  }
}

editor.addEventListener("input", () => invalidate("Data changed. Generate a new preview before printing."));
document.querySelector("#sampleButton").addEventListener("click", loadSample);
document.querySelector("#foodSampleButton").addEventListener("click", () =>
  loadOrderJson(async () => {
    const response = await fetch("./examples/food-order.json");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.text();
  }, "Could not load the food-order sample")
);
previewButton.addEventListener("click", generatePreview);
document.querySelector("#orderFile").addEventListener("change", event => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  loadOrderJson(() => file.text(), "Could not read the order file");
});

printButton.addEventListener("click", async () => {
  if (!renderedInvoice) return;
  const tab = window.open("", "_blank");
  if (!tab) {
    showStatus("The print tab was blocked. Allow pop-ups for this site and try again.", true);
    return;
  }
  try {
    tab.opener = null;
    tab.document.open();
    tab.document.write(renderedInvoice.html);
    tab.document.close();
    await tab.document.fonts.ready;
    tab.focus();
    tab.print();
    showStatus("In the print dialog, choose Save as PDF. If it did not open, print from the invoice tab.");
  } catch (error) {
    showStatus(`Could not open the print dialog: ${error.message}`, true);
  }
});

loadSample();

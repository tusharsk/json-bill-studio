const RUNTIME = "https://cdn.jsdelivr.net/pyodide/v0.27.7/full/";
const FILES = ["__init__.py", "math_utils.py", "standard.py", "standard.html", "site.py"];
let renderer;

async function loadRenderer() {
  importScripts(`${RUNTIME}pyodide.js`);
  const runtime = await loadPyodide({ indexURL: RUNTIME });
  runtime.FS.mkdir("invoice_shared");
  await Promise.all([
    runtime.loadPackage("jinja2"),
    ...FILES.map(async file => {
      const path = `invoice_shared/${file}`;
      const response = await fetch(new URL(path, self.location.href));
      if (!response.ok) throw new Error(`Could not load ${file} (${response.status}).`);
      runtime.FS.writeFile(path, new Uint8Array(await response.arrayBuffer()));
    }),
  ]);
  return runtime.pyimport("invoice_shared.site");
}

self.addEventListener("message", async ({ data: { id, source } }) => {
  try {
    renderer ??= loadRenderer();
    const site = await renderer;
    self.postMessage({ id, invoice: JSON.parse(site.render_order(source)) });
  } catch (error) {
    // The final line of a Python exception is useful without the internal stack.
    const message = String(error.message || error).trim().split("\n").pop();
    self.postMessage({ id, error: message });
  }
});

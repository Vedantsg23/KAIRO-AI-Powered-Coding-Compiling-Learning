/**
 * The notebook's Python kernel: Pyodide (CPython compiled to WebAssembly) in a
 * Web Worker, so long-running cells never freeze the page. The worker keeps
 * one Python namespace for the whole notebook, like a Jupyter kernel.
 *
 * The worker is not started by KAIRO's page directly: host.ts starts it from
 * this source inside a sandboxed iframe with an opaque origin, so code in a
 * cell (perhaps from a notebook someone shared) cannot reach KAIRO's storage,
 * Cache Storage, cookies or API. The page and the worker talk over a
 * MessagePort the iframe hands to the worker ("connect").
 *
 * Packages a cell imports (numpy, pandas, matplotlib, scipy...) are loaded
 * from the Pyodide distribution before the cell runs; "%pip install" adds
 * pure-Python packages from PyPI with micropip. Files the student uploads go
 * to the kernel's working folder (/home/pyodide), where open() finds them.
 *
 * There is no way to interrupt Python inside a worker without cross-origin
 * isolation, so "Stop" ends the iframe (and the worker with it) and starts a
 * fresh kernel (browserKernel.ts).
 *
 * Plain JavaScript in a string, run from a data: URL: no template literals or
 * imports in it (the page sends the Python modules with "init").
 */
export const WORKER_JS = String.raw`
"use strict";
let port = null;
let pyodide = null;
let kernel = null;
let current = 0; // id of the run in progress (streams and displays belong to it)
let queue = Promise.resolve();

function post(message, transfer) {
  if (port) port.postMessage(message, transfer || []);
}

function toPlain(value) {
  if (value && typeof value.toJs === "function") {
    const plain = value.toJs({ dict_converter: Object.fromEntries });
    value.destroy();
    return plain;
  }
  return value;
}

function safeName(name) {
  return String(name).replace(/[\\/]/g, "_").replace(/^\.+/, "").slice(0, 120) || "file";
}

async function init(message) {
  post({ type: "status", status: "loading", detail: "Downloading Python (about 10 MB, once)" });
  const indexURL = message.indexURL;
  const loader = await import(indexURL + "pyodide.mjs");
  const py = await loader.loadPyodide({ indexURL: indexURL, env: { HOME: "/home/pyodide", MPLBACKEND: "module://kairo_mpl_backend" } });
  py.setStdout({ batched: function (text) { post({ type: "stream", id: current, name: "stdout", text: text + "\n" }); } });
  py.setStderr({ batched: function (text) { post({ type: "stream", id: current, name: "stderr", text: text + "\n" }); } });
  py.FS.mkdirTree("/kairo");
  py.FS.writeFile("/kairo/kairo_kernel.py", message.kernelPy);
  py.FS.writeFile("/kairo/kairo_mpl_backend.py", message.mplBackendPy);
  py.runPython("import sys, os\nsys.path.insert(0, '/kairo')\nos.makedirs('/home/pyodide', exist_ok=True)\nos.chdir('/home/pyodide')");
  kernel = py.pyimport("kairo_kernel");
  kernel._emit_js = function (kind, data) {
    if (kind === "display") post({ type: "display", id: current, data: toPlain(data) });
  };
  pyodide = py;
  const python = String(py.runPython("import sys\nsys.version.split()[0]"));
  post({ type: "ready", python: python, pyodide: py.version });
}

async function run(message) {
  const py = pyodide;
  if (!py || !kernel) throw new Error("The Python kernel is not ready.");
  current = message.id;
  post({ type: "status", status: "busy" });
  // Packages the cell imports, from the Pyodide distribution (numpy, pandas, matplotlib...).
  try {
    await py.loadPackagesFromImports(message.code, {
      messageCallback: function (m) {
        const loading = /^Loading (.+)$/.exec(String(m).trim());
        if (loading) post({ type: "status", status: "installing", detail: loading[1] });
      },
      errorCallback: function (m) { post({ type: "stream", id: message.id, name: "stderr", text: m + "\n" }); },
    });
  } catch (error) {
    // An import of a package Pyodide does not have: the cell's own ModuleNotFoundError explains it.
  }
  post({ type: "status", status: "busy" });
  const outcome = toPlain(await kernel.run_cell(message.code, message.cell, message.stdin));
  const variables = toPlain(kernel.variables());
  post({ type: "done", id: message.id, result: outcome.result, error: outcome.error, variables: variables });
  post({ type: "status", status: "ready" });
}

function files(id) {
  if (!kernel) return post({ type: "files", id: id, files: [] });
  post({ type: "files", id: id, files: toPlain(kernel.list_files()) });
}

async function handle(message) {
  try {
    switch (message.type) {
      case "init":
        await init(message);
        break;
      case "run":
        await run(message);
        break;
      case "upload":
        for (const file of message.files) pyodide.FS.writeFile("/home/pyodide/" + safeName(file.name), new Uint8Array(file.data));
        files(message.id);
        break;
      case "files":
        files(message.id);
        break;
      case "read": {
        let data = null;
        try {
          const bytes = pyodide.FS.readFile("/home/pyodide/" + safeName(message.name));
          if (bytes) data = bytes.slice().buffer;
        } catch (error) {
          data = null;
        }
        post({ type: "file", id: message.id, name: message.name, data: data }, data ? [data] : []);
        break;
      }
      case "delete":
        try {
          pyodide.FS.unlink("/home/pyodide/" + safeName(message.name));
        } catch (error) {
          // already gone
        }
        files(message.id);
        break;
    }
  } catch (error) {
    const text = error && error.message ? error.message : String(error);
    if (message.type === "init") post({ type: "failed", message: text });
    else if (message.type === "run") {
      post({ type: "done", id: message.id, error: { ename: "KernelError", evalue: text, traceback: text, line: 0 }, variables: [] });
      post({ type: "status", status: "ready" });
    } else post({ type: "problem", id: message.id || 0, message: text });
  }
}

self.onmessage = function (event) {
  if (port || !event.data || event.data.type !== "connect" || !event.ports[0]) return;
  port = event.ports[0];
  // One thing at a time, in order: a run, an upload or a listing never overlap.
  port.onmessage = function (e) {
    const message = e.data;
    queue = queue.then(function () { return handle(message); });
  };
};
`;

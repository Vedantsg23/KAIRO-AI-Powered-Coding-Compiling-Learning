/** Messages between the notebook and its browser kernel (Pyodide in a Web Worker, over a MessagePort). */

/** Pyodide release the kernel loads, and where from (the official CDN; see docs/notebook.md). */
export const PYODIDE_VERSION = "314.0.8";

/**
 * A copy of the Pyodide distribution can be hosted elsewhere (a school server with
 * no Internet access, say): build the web app with VITE_PYODIDE_URL set to its folder.
 */
const configured = String(import.meta.env.VITE_PYODIDE_URL ?? "").trim();
export const PYODIDE_URL = configured ? configured.replace(/\/?$/, "/") : `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

/** A Jupyter-style rich value: one representation per MIME type ("text/plain" always). */
export type MimeBundle = Partial<Record<"text/plain" | "text/html" | "text/markdown" | "image/svg+xml" | "image/png", string>>;

export interface KernelError {
  ename: string;
  evalue: string;
  traceback: string;
  /** Line in the cell (0: unknown). */
  line: number;
}

export interface KernelVariable {
  name: string;
  type: string;
  size: string;
  value: string;
}

export interface KernelFile {
  name: string;
  size: number;
}

export type ToKernel =
  | { type: "init"; indexURL: string; kernelPy: string; mplBackendPy: string }
  | { type: "run"; id: number; cell: number; code: string; stdin: string }
  | { type: "upload"; id: number; files: { name: string; data: ArrayBuffer }[] }
  | { type: "files"; id: number }
  | { type: "read"; id: number; name: string }
  | { type: "delete"; id: number; name: string };

export type FromKernel =
  | { type: "status"; status: "loading" | "ready" | "busy" | "installing"; detail?: string }
  | { type: "ready"; python: string; pyodide: string }
  | { type: "failed"; message: string }
  | { type: "stream"; id: number; name: "stdout" | "stderr"; text: string }
  | { type: "display"; id: number; data: MimeBundle }
  | { type: "done"; id: number; result?: MimeBundle; error?: KernelError; variables: KernelVariable[] }
  | { type: "files"; id: number; files: KernelFile[] }
  | { type: "file"; id: number; name: string; data: ArrayBuffer | null }
  | { type: "problem"; id: number; message: string };

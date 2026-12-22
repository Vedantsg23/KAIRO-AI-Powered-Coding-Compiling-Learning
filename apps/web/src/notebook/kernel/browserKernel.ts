/**
 * The page's side of the browser kernel: starts the Pyodide worker inside a
 * sandboxed iframe with an opaque origin (host.ts), sends it cells and files
 * over a MessagePort, and turns its messages into promises and callbacks.
 *
 * Interrupting a cell ends the iframe, and the worker with it, and starts a
 * new one: Python inside a worker cannot be stopped any other way without
 * cross-origin isolation, so an interrupt is also a restart (the notebook's
 * variables are gone, as the notebook tells the student).
 */
import { useEffect, useRef, useState } from "react";
import { HOST_HTML } from "./host";
import { KERNEL_PY, MPL_BACKEND_PY } from "./kernelPy";
import { PYODIDE_URL, type FromKernel, type KernelError, type KernelFile, type KernelVariable, type MimeBundle, type ToKernel } from "./protocol";
import { WORKER_JS } from "./workerSource";

export type KernelState = "off" | "loading" | "ready" | "busy" | "installing" | "failed";

export interface KernelStatus {
  state: KernelState;
  /** What is happening now ("Downloading Python...", "numpy, pandas"...). */
  detail?: string;
  /** Python and Pyodide versions, once the kernel is up. */
  python?: string;
  pyodide?: string;
  /** Why the kernel could not start. */
  error?: string;
}

export interface RunHandlers {
  onStream(name: "stdout" | "stderr", text: string): void;
  onDisplay(data: MimeBundle): void;
}

export interface RunOutcome {
  result?: MimeBundle;
  error?: KernelError;
  variables: KernelVariable[];
  /** The run ended because the kernel was interrupted or restarted. */
  interrupted?: boolean;
}

type Pending =
  | { kind: "run"; resolve(outcome: RunOutcome): void; handlers: RunHandlers }
  | { kind: "files"; resolve(files: KernelFile[]): void; reject(error: Error): void }
  | { kind: "file"; resolve(data: ArrayBuffer | null): void; reject(error: Error): void };

export class BrowserKernel {
  private frame: HTMLIFrameElement | null = null;
  private port: MessagePort | null = null;
  private unlisten: (() => void) | null = null;
  private pending = new Map<number, Pending>();
  private seq = 1;
  private starting: Promise<void> | null = null;
  private status: KernelStatus = { state: "off" };

  constructor(private readonly onStatus: (status: KernelStatus) => void) {}

  private setStatus(status: KernelStatus) {
    this.status = { ...this.status, ...status, ...(status.state === "failed" ? {} : { error: undefined }) };
    this.onStatus(this.status);
  }

  /** Start Pyodide (once); resolves when the kernel is ready. */
  start(): Promise<void> {
    if (this.starting) return this.starting;
    const starting = new Promise<void>((resolve, reject) => {
      const frame = document.createElement("iframe");
      frame.setAttribute("sandbox", "allow-scripts");
      frame.setAttribute("aria-hidden", "true");
      frame.title = "Python kernel";
      frame.tabIndex = -1;
      frame.style.cssText = "position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none";
      frame.srcdoc = HOST_HTML;
      const channel = new MessageChannel();
      const port = channel.port1;
      port.onmessage = (event: MessageEvent<FromKernel>) => this.receive(event.data, resolve, reject);
      const onMessage = (event: MessageEvent) => {
        if (event.source !== frame.contentWindow || !event.data || typeof event.data !== "object") return;
        if (event.data.type === "kairo-kernel-host-ready") {
          frame.contentWindow?.postMessage({ type: "kairo-kernel-start", code: WORKER_JS }, "*", [channel.port2]);
          port.postMessage({ type: "init", indexURL: PYODIDE_URL, kernelPy: KERNEL_PY, mplBackendPy: MPL_BACKEND_PY } satisfies ToKernel);
        } else if (event.data.type === "kairo-kernel-error") {
          this.crash(String(event.data.message || "The Python kernel stopped unexpectedly."), reject);
        }
      };
      window.addEventListener("message", onMessage);
      this.unlisten = () => window.removeEventListener("message", onMessage);
      this.frame = frame;
      this.port = port;
      this.setStatus({ state: "loading", detail: "Starting Python" });
      document.body.appendChild(frame);
    });
    this.starting = starting;
    // A failed start can be retried.
    starting.catch(() => {
      if (this.starting === starting) this.starting = null;
    });
    return starting;
  }

  /** The kernel could not start or stopped by itself: say why, end what waits for it, and let it start again. */
  private crash(message: string, reject: (e: Error) => void) {
    this.teardown();
    this.setStatus({ state: "failed", error: message });
    reject(new Error(message));
    for (const [id, job] of this.pending) {
      if (job.kind === "run") job.resolve({ variables: [], error: { ename: "KernelError", evalue: message, traceback: message, line: 0 } });
      else job.reject(new Error(message));
      this.pending.delete(id);
    }
  }

  private teardown() {
    this.unlisten?.();
    this.unlisten = null;
    this.port?.close();
    this.port = null;
    this.frame?.remove();
    this.frame = null;
    this.starting = null;
  }

  private receive(message: FromKernel, resolve: () => void, reject: (e: Error) => void) {
    switch (message.type) {
      case "status":
        this.setStatus({ state: message.status, detail: message.detail });
        break;
      case "ready":
        this.setStatus({ state: "ready", detail: undefined, python: message.python, pyodide: message.pyodide });
        resolve();
        break;
      case "failed":
        this.crash(message.message, reject);
        break;
      case "stream": {
        const run = this.pending.get(message.id);
        if (run?.kind === "run") run.handlers.onStream(message.name, message.text);
        break;
      }
      case "display": {
        const run = this.pending.get(message.id);
        if (run?.kind === "run") run.handlers.onDisplay(message.data);
        break;
      }
      case "done": {
        const run = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (run?.kind === "run") run.resolve({ result: message.result, error: message.error, variables: message.variables });
        break;
      }
      case "files": {
        const job = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (job?.kind === "files") job.resolve(message.files);
        break;
      }
      case "file": {
        const job = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (job?.kind === "file") job.resolve(message.data);
        break;
      }
      case "problem": {
        const job = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (job && job.kind !== "run") job.reject(new Error(message.message));
        break;
      }
    }
  }

  /** Run one cell (or a console line) in the kernel's namespace. */
  async run(code: string, cell: number, stdin: string, handlers: RunHandlers): Promise<RunOutcome> {
    await this.start();
    const id = this.seq++;
    return new Promise<RunOutcome>((resolve) => {
      this.pending.set(id, { kind: "run", resolve, handlers });
      this.port!.postMessage({ type: "run", id, cell, code, stdin } satisfies ToKernel);
    });
  }

  private ask<T>(kind: "files" | "file", message: (id: number) => ToKernel, transfer: Transferable[] = []): Promise<T> {
    return this.start().then(
      () =>
        new Promise<T>((resolve, reject) => {
          const id = this.seq++;
          this.pending.set(id, { kind, resolve: resolve as never, reject });
          this.port!.postMessage(message(id), transfer);
        }),
    );
  }

  /** Put files into the kernel's working folder, where open("name") finds them. */
  async upload(files: File[]): Promise<KernelFile[]> {
    const data = await Promise.all(files.map(async (f) => ({ name: f.name, data: await f.arrayBuffer() })));
    return this.ask<KernelFile[]>("files", (id) => ({ type: "upload", id, files: data }), data.map((d) => d.data));
  }

  files(): Promise<KernelFile[]> {
    return this.ask<KernelFile[]>("files", (id) => ({ type: "files", id }));
  }

  read(name: string): Promise<ArrayBuffer | null> {
    return this.ask<ArrayBuffer | null>("file", (id) => ({ type: "read", id, name }));
  }

  remove(name: string): Promise<KernelFile[]> {
    return this.ask<KernelFile[]>("files", (id) => ({ type: "delete", id, name }));
  }

  /** End the kernel (a running cell stops) and start a fresh one. */
  restart(): Promise<void> {
    this.stop();
    return this.start();
  }

  /** End the kernel (its iframe, and the worker with it); runs in progress end as interrupted. */
  stop() {
    this.teardown();
    for (const [id, job] of this.pending) {
      if (job.kind === "run") job.resolve({ variables: [], interrupted: true });
      else job.reject(new Error("The kernel restarted."));
      this.pending.delete(id);
    }
    this.setStatus({ state: "off", detail: undefined });
  }

  get current(): KernelStatus {
    return this.status;
  }
}

/** One browser kernel for the notebook view, started on demand and stopped when the view closes. */
export function useBrowserKernel(): { kernel: BrowserKernel; status: KernelStatus } {
  const [status, setStatus] = useState<KernelStatus>({ state: "off" });
  const ref = useRef<BrowserKernel | null>(null);
  ref.current ??= new BrowserKernel(setStatus);
  useEffect(() => {
    const kernel = ref.current!;
    return () => kernel.stop();
  }, []);
  return { kernel: ref.current, status };
}

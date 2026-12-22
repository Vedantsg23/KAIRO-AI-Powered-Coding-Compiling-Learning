/**
 * The page that hosts the Python kernel: a hidden iframe with
 * sandbox="allow-scripts" and no allow-same-origin, so it (and the worker it
 * starts) has an opaque origin, like the HTML preview. Code in a notebook cell
 * then cannot read or change KAIRO's local storage, Cache Storage (the
 * offline copy of the app), cookies or API: it can only talk to the notebook
 * over the MessagePort it is given.
 *
 * Protocol (window messages, checked by source on both sides):
 *   iframe -> page  {type: "kairo-kernel-host-ready"}
 *   page -> iframe  {type: "kairo-kernel-start", code}  + a MessagePort
 *   iframe -> worker {type: "connect"}                 + that port
 *   iframe -> page  {type: "kairo-kernel-error", message}  when the worker cannot start or crashes
 */
export const HOST_HTML = String.raw`<!doctype html>
<meta charset="utf-8">
<script>
"use strict";
var started = false;
function report(message) {
  window.parent.postMessage({ type: "kairo-kernel-error", message: String(message || "The Python kernel stopped unexpectedly.") }, "*");
}
window.addEventListener("message", function (event) {
  if (event.source !== window.parent || started) return;
  var data = event.data;
  if (!data || data.type !== "kairo-kernel-start" || typeof data.code !== "string" || !event.ports[0]) return;
  started = true;
  var worker;
  try {
    // A data: URL: Chrome refuses module workers from blob: URLs at an opaque origin, and
    // Pyodide needs a module worker.
    worker = new Worker("data:text/javascript;charset=utf-8," + encodeURIComponent(data.code), { type: "module", name: "kairo-python-kernel" });
  } catch (error) {
    report(error && error.message);
    return;
  }
  worker.onerror = function (e) {
    if (e && e.preventDefault) e.preventDefault();
    report(e && e.message);
  };
  worker.postMessage({ type: "connect" }, [event.ports[0]]);
});
window.parent.postMessage({ type: "kairo-kernel-host-ready" }, "*");
</script>
`;

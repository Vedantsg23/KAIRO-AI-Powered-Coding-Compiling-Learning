/**
 * The Python side of the browser kernel, run once in Pyodide when the kernel
 * starts (see worker.ts). It keeps the notebook's namespace between cells and
 * turns what a cell produces into Jupyter-style outputs:
 *
 *  - the value of the cell's last expression (Out[n]) with its rich forms:
 *    text, HTML (pandas tables), Markdown, SVG and PNG;
 *  - display(...) calls, and Matplotlib figures (plt.show() or the end of the
 *    cell) as PNG images, through a small Matplotlib backend of our own;
 *  - errors as a short traceback limited to the notebook's own cells;
 *  - input() reading the lines of the notebook's Input box;
 *  - "%pip install ..." / "!pip install ..." lines (micropip) and
 *    "%matplotlib inline" (accepted, nothing to do).
 *
 * Everything here runs inside the student's own browser tab, in a Web Worker.
 */
export const KERNEL_PY = String.raw`
import ast
import base64
import builtins
import io
import os
import re
import sys
import traceback
import types
import warnings

from pyodide.code import eval_code_async
from pyodide.ffi import to_js
import js

os.environ["MPLBACKEND"] = "module://kairo_mpl_backend"
warnings.filterwarnings("ignore", message=".*non-interactive.*")

NS = {"__name__": "__main__", "__builtins__": builtins}
_emit_js = None
_stdin = []
_PIP = re.compile(r"^[%!]\s*pip\s+install\s+(.+)$")
_MAGIC = re.compile(r"^[%!]")


def _emit(kind, data):
    _emit_js(kind, to_js(data, dict_converter=js.Object.fromEntries))


def _png(fig):
    buf = io.BytesIO()
    fig.savefig(buf, format="png", bbox_inches="tight", dpi=100)
    return base64.b64encode(buf.getvalue()).decode()


def _mime(obj):
    data = {"text/plain": repr(obj)}
    for attr, kind in (("_repr_html_", "text/html"), ("_repr_markdown_", "text/markdown"),
                       ("_repr_svg_", "image/svg+xml"), ("_repr_png_", "image/png")):
        method = getattr(obj, attr, None)
        if not callable(method) or isinstance(obj, type):
            continue
        try:
            value = method()
        except Exception:
            continue
        if value is None:
            continue
        if isinstance(value, tuple):
            value = value[0]
        if kind == "image/png" and isinstance(value, (bytes, bytearray)):
            value = base64.b64encode(value).decode()
        if isinstance(value, str):
            data[kind] = value
    if type(obj).__name__ == "Figure" and type(obj).__module__.startswith("matplotlib"):
        data["image/png"] = _png(obj)
    return data


def display(*objs, **_):
    for obj in objs:
        _emit("display", _mime(obj))


def flush_figures():
    plt = sys.modules.get("matplotlib.pyplot")
    if plt is None:
        return
    for num in plt.get_fignums():
        fig = plt.figure(num)
        _emit("display", {"image/png": _png(fig), "text/plain": f"<Figure {num}>"})
    plt.close("all")


def _input(prompt=""):
    if prompt:
        print(prompt, end="", flush=True)
    if not _stdin:
        raise EOFError("EOF when reading a line: input() has no more lines. Type them in the terminal's Input box, one per call")
    return _stdin.pop(0)


builtins.input = _input
NS["display"] = display


async def _pip(spec):
    import pyodide_js
    await pyodide_js.loadPackage("micropip")
    import micropip
    names = [n for n in re.split(r"[\s,]+", spec.strip()) if n and not n.startswith("-")]
    await micropip.install(names)
    print("Installed " + ", ".join(names))


def _prepare(code):
    """Turn the cell's magic lines into Python (only %pip, !pip and %matplotlib are known)."""
    out = []
    for line in code.split("\n"):
        stripped = line.strip()
        pip = _PIP.match(stripped)
        if pip and line == line.lstrip():
            out.append(f"await _kairo_pip({pip.group(1)!r})")
        elif stripped.startswith("%matplotlib"):
            out.append("pass")
        elif _MAGIC.match(stripped) and line == line.lstrip():
            raise SyntaxError(f"Magic commands are not available here, except %pip install and %matplotlib inline: {stripped}")
        else:
            out.append(line)
    return "\n".join(out)


NS["_kairo_pip"] = _pip


def _error(exc, cell):
    """ename, evalue, the traceback limited to the notebook's cells, and the line in this cell."""
    frames = [f for f in traceback.extract_tb(exc.__traceback__) if f.filename.startswith("<cell ")]
    line = 0
    if isinstance(exc, SyntaxError) and (exc.filename or "").startswith(f"<cell {cell}>"):
        line = exc.lineno or 0
    elif frames:
        own = [f for f in frames if f.filename == f"<cell {cell}>"]
        line = (own[-1] if own else frames[-1]).lineno or 0
    parts = []
    if frames:
        parts.append("Traceback (most recent call last):")
        for f in frames:
            parts.append(f'  File "{f.filename}", line {f.lineno}' + (f", in {f.name}" if f.name != "<module>" else ""))
            if f.line:
                parts.append("    " + f.line.strip())
    if isinstance(exc, SyntaxError) and exc.text:
        parts.append(f'  File "{exc.filename}", line {exc.lineno}')
        parts.append("    " + exc.text.rstrip())
        if exc.offset:
            parts.append("    " + " " * (max(exc.offset, 1) - 1 - (len(exc.text) - len(exc.text.lstrip()))) + "^")
    # With the traceback, Python adds its suggestions ("Did you mean: 'total'?") like it does in a terminal.
    try:
        lines = [l.rstrip("\n") for l in traceback.TracebackException(type(exc), exc, exc.__traceback__).format_exception_only()]
    except Exception:  # noqa: BLE001 - a broken __str__ must not hide the error
        lines = [l.rstrip("\n") for l in traceback.format_exception_only(type(exc), exc)]
    main = next((l for l in lines if l and not l.startswith(" ")), type(exc).__name__)
    evalue = main.split(": ", 1)[1] if ": " in main else str(exc)
    parts.append(main)
    if main in lines:
        parts.extend(lines[lines.index(main) + 1:])  # notes added to the exception
    return {"ename": type(exc).__name__, "evalue": evalue, "traceback": "\n".join(parts), "line": line}


async def run_cell(code, cell, stdin):
    """Run one cell in the notebook's namespace; returns {"result": mime | None} or {"error": ...}."""
    _stdin[:] = stdin.split("\n") if stdin else []
    if _stdin and _stdin[-1] == "":
        _stdin.pop()
    try:
        source = _prepare(code)
        value = await eval_code_async(source, globals=NS, filename=f"<cell {cell}>",
                                      return_mode="last_expr", quiet_trailing_semicolon=True)
        flush_figures()
        if value is not None:
            NS["_"] = value
            return {"result": _mime(value)}
        return {}
    except BaseException as exc:  # noqa: BLE001 - every error (exit() included) is reported to the student
        try:
            flush_figures()
        except Exception:
            pass
        return {"error": _error(exc, cell)}
    finally:
        sys.stdout.flush()
        sys.stderr.flush()


def variables():
    """The notebook's variables: name, type and a short description (modules and functions left out)."""
    out = []
    for name, value in list(NS.items()):
        if name.startswith("_") or name in ("display", "In", "Out"):
            continue
        if isinstance(value, (types.ModuleType, types.FunctionType, types.BuiltinFunctionType, type)):
            continue
        kind = type(value).__name__
        shape = getattr(value, "shape", None)
        if isinstance(shape, tuple):
            summary = " x ".join(str(n) for n in shape)
        elif isinstance(value, (list, tuple, dict, set, str, bytes)):
            summary = f"{len(value)} item{'s' if len(value) != 1 else ''}" if not isinstance(value, str) else f"{len(value)} chars"
        else:
            summary = ""
        try:
            text = repr(value)
        except Exception:
            text = "?"
        if len(text) > 80:
            text = text[:77] + "..."
        out.append({"name": name, "type": kind, "size": summary, "value": text})
    out.sort(key=lambda v: v["name"].lower())
    return out


def list_files(root="."):
    files = []
    for entry in sorted(os.listdir(root)):
        path = os.path.join(root, entry)
        if entry.startswith(".") or not os.path.isfile(path):
            continue
        files.append({"name": entry, "size": os.path.getsize(path)})
    return files
`;

/** The Matplotlib backend that hands figures to the notebook (MPLBACKEND=module://kairo_mpl_backend). */
export const MPL_BACKEND_PY = String.raw`
from matplotlib.backend_bases import FigureManagerBase, _Backend
from matplotlib.backends.backend_agg import FigureCanvasAgg


@_Backend.export
class _BackendKairo(_Backend):
    FigureCanvas = FigureCanvasAgg
    FigureManager = FigureManagerBase

    @staticmethod
    def show(*args, **kwargs):
        import __main__  # noqa: F401
        import sys
        kernel = sys.modules.get("kairo_kernel")
        if kernel is not None:
            kernel.flush_figures()
`;

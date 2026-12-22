"""Block parsers for the languages of the functional sandbox image.

  ghc-diagnostic   GHC "main.hs:4:9-12: error:" + indented message lines (with
                   • bullets) + a source excerpt; the first bullet and any
                   suggestion become the message, the span gives the range.
  ghc-runtime      "main: <message>" from a GHC program, with an optional
                   "CallStack (from HasCallStack):" whose first frame in
                   main.hs gives the line, or a location inside the message
                   ("main.hs:(3,1)-(4,20): Non-exhaustive patterns ...").
  ocaml-diagnostic OCaml 'File "main.ml", line 3, characters 12-16:' + an
                   excerpt + "Error: ..." / "Warning N [name]: ..." with
                   continuation and "Hint:" lines.
  ocaml-exception  "Fatal error: exception E" + "Raised at ... line N" frames.
  polyml-error     Poly/ML "main.sml:2: error: ..." + indented details +
                   "Found near ...", which gives the column when it can be
                   found on the line.
  racket-error     Racket "main.rkt:3:11: msg" or a bare message, followed by
                   indented fields (expected:, given:, in:) and frames
                   (errortrace...: / context...:).
  clojure-error    clojure.main "Syntax error ... at (main.clj:2:1)." or
                   "Execution error (Type) at f (main.clj:3)." + the message.
"""

from __future__ import annotations

import re

from ...schemas.diagnostics import RelatedLocation, Severity
from ..records import BlockContext, BlockResult, Record, location_range
from .common import Frame, callers_as_related, first_user_frame, span_range, utf16_column

_BULLET = re.compile(r"^\s*(?:•|\*)\s+")


def _squash(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


# ------------------------------------------------------------------- GHC

_GHC_HEAD = re.compile(
    r"^(?P<file>[^\s:][^:]*|<no location info>):"
    r"(?:(?:(?P<line>\d+):(?P<col>\d+)(?:-(?P<col2>\d+))?|\((?P<l1>\d+),(?P<c1>\d+)\)-\((?P<l2>\d+),(?P<c2>\d+)\)):)?"
    r"\s*(?P<severity>error|warning)(?::|\b)\s*(?P<rest>.*)$")
_GHC_EXCERPT = re.compile(r"^\s*\d*\s*\|")
_GHC_FLAG = re.compile(r"^\[(?P<flag>-W[\w-]+)(?:,[^\]]*)?\]")
_GHC_CONTEXT = re.compile(r"^(?:In (?:the|an|a|this)\b|In a stmt of|Relevant bindings include|"
                          r"Probable fix:|In an equation for|In the expression|In a case alternative)")


def ghc_diagnostic(lines: list[str], start: int, match: re.Match[str], ctx: BlockContext) -> BlockResult:
    head = _GHC_HEAD.match(lines[start])
    if head is None:  # cannot happen: the grammar matched a stricter form
        return BlockResult(records=[], next_index=start + 1)
    body: list[str] = []
    rest = head["rest"].strip()
    flag = None
    fm = _GHC_FLAG.match(rest)
    if fm:
        flag = fm["flag"]
        rest = rest[fm.end():].strip()
    if rest:
        body.append(rest)
    i = start + 1
    while i < len(lines):
        line = lines[i]
        if not line.strip() or _GHC_HEAD.match(line):
            break
        if _GHC_EXCERPT.match(line):  # the source excerpt ends the message
            i += 1
            while i < len(lines) and lines[i].strip() and _GHC_EXCERPT.match(lines[i]):
                i += 1
            break
        body.append(line)
        i += 1

    # Split into bullets; text without bullets is one bullet.
    bullets: list[str] = []
    for line in body:
        if _BULLET.match(line) or not bullets or line.strip().startswith("Suggested fix:"):
            bullets.append(_BULLET.sub("", line))
        else:
            bullets[-1] += " " + line.strip()
    bullets = [_squash(b) for b in bullets if b.strip()]
    kept = [b for b in bullets if not _GHC_CONTEXT.match(b)] or bullets[:1]
    message = kept[0] if kept else "error"
    extra = [b for b in kept[1:] if b.startswith(("Suggested fix", "Perhaps", "Did you mean"))]
    if extra:
        message += " (" + "; ".join(extra) + ")"
    if flag:
        message += f" [{flag}]"

    file = ctx.normalize_file(head["file"]) if head["file"] != "<no location info>" else None
    line_no = int(head["line"] or head["l1"]) if (head["line"] or head["l1"]) else None
    col = int(head["col"] or head["c1"]) if (head["col"] or head["c1"]) else None
    record = Record(severity=Severity.WARNING if head["severity"] == "warning" else Severity.ERROR,
                    message=message, file=file, line=line_no, column=utf16_column(ctx, file, line_no, col),
                    rule_id="ghc.diagnostic", stream=ctx.stream, raw_start=start + 1, raw_end=i)
    if head["col2"] and line_no is not None and col is not None:
        record.range = span_range(ctx, file, line_no, col, int(head["col2"]) - col + 1)
    return BlockResult(records=[record], next_index=i)


_GHC_CALLED_AT = re.compile(r"^\s+(?P<function>\S+), called at (?P<file>[^:\s]+):(?P<line>\d+):(?P<col>\d+) in ")
_GHC_MSG_LOCATION = re.compile(
    r"^(?P<file>[^\s:]+\.hs):(?:(?P<line>\d+):(?P<col>\d+)(?:-\d+)?|\((?P<l1>\d+),(?P<c1>\d+)\)-\(\d+,\d+\)):\s*(?P<rest>.*)$")


def ghc_runtime(lines: list[str], start: int, match: re.Match[str], ctx: BlockContext) -> BlockResult:
    message = match["message"].strip()
    file = line_no = col = None
    loc = _GHC_MSG_LOCATION.match(message)
    if loc:
        file = ctx.normalize_file(loc["file"])
        line_no = int(loc["line"] or loc["l1"])
        col = int(loc["col"] or loc["c1"])
        message = loc["rest"].strip() or message
    i = start + 1
    frames: list[Frame] = []
    while i < len(lines):
        line = lines[i]
        if line.startswith(("main: Use `+RTS", "main: Use '+RTS", "main: Current ")):
            if line.startswith("main: Current "):
                message = message.rstrip(";") + ": " + line[len("main: "):].strip()
            i += 1
            continue
        if line.startswith("CallStack (from HasCallStack):"):
            i += 1
            continue
        fm = _GHC_CALLED_AT.match(line)
        if fm:
            frames.append(Frame(file=ctx.normalize_file(fm["file"]), line=int(fm["line"]),
                                column=int(fm["col"]), function=fm["function"]))
            i += 1
            continue
        break
    record = Record(severity=Severity.ERROR, message=message, file=None, line=None, column=None,
                    rule_id="ghc.runtime", stream=ctx.stream, raw_start=start + 1, raw_end=i)
    if line_no is not None and ctx.is_user_file(file):
        record.file, record.line, record.column = file, line_no, utf16_column(ctx, file, line_no, col)
    else:
        chosen = first_user_frame(frames, ctx)
        if chosen is not None:
            frame = frames[chosen]
            record.file, record.line = frame.file, frame.line
            record.column = utf16_column(ctx, frame.file, frame.line, frame.column)
            record.related = callers_as_related(frames, chosen, ctx)
    return BlockResult(records=[record], next_index=i)


# ----------------------------------------------------------------- OCaml

_OCAML_HEAD = re.compile(
    r'^File "(?P<file>[^"]+)", lines? (?P<line>\d+)(?:-(?P<line2>\d+))?, characters (?P<c1>-?\d+)-(?P<c2>\d+):$')
_OCAML_EXCERPT = re.compile(r"^(?:\d+ \|.*|\s*\^+\s*|\.\.\.|\s*\.\.\.\s*)$")
_OCAML_KIND = re.compile(
    r"^(?:(?P<error>Error)(?: \(warning (?P<ewarn>\d+)(?: \[(?P<ename>[\w-]+)\])?\))?"
    r"|(?P<warning>Warning|Alert) (?P<wnum>[\w-]+)(?: \[(?P<wname>[\w-]+)\])?)\s*:\s*(?P<text>.*)$")


def _ocaml_block(lines: list[str], start: int, ctx: BlockContext):
    """One 'File ..., characters a-b:' block: (record or None, note text or None, next index)."""
    head = _OCAML_HEAD.match(lines[start])
    if head is None:
        return None, None, start + 1
    file = ctx.normalize_file(head["file"])
    line_no = int(head["line"])
    c1, c2 = int(head["c1"]), int(head["c2"])
    i = start + 1
    while i < len(lines) and _OCAML_EXCERPT.match(lines[i]):
        i += 1
    kind = _OCAML_KIND.match(lines[i]) if i < len(lines) else None
    text_lines: list[str] = []
    severity = Severity.ERROR
    tag = None
    note_text = None
    if kind:
        text_lines.append(kind["text"])
        if kind["warning"]:
            severity = Severity.WARNING
            tag = kind["wname"] or kind["wnum"]
        elif kind["ename"] or kind["ewarn"]:
            tag = kind["ename"] or kind["ewarn"]
        i += 1
    elif i < len(lines) and lines[i].startswith("  "):
        note_text = lines[i].strip()  # "  This '(' might be unmatched": a second location
        i += 1
    hint = None
    while i < len(lines):
        line = lines[i]
        if not line.strip() or _OCAML_HEAD.match(line) or line.startswith(("Fatal error", "Error: ")):
            break
        if line.startswith("Hint: "):
            hint = line[len("Hint: "):].strip()
        elif line.startswith((" ", "\t")):
            if note_text is not None:
                note_text += " " + line.strip()
            else:
                text_lines.append(line.strip())
        else:
            break
        i += 1
    single_line = not head["line2"] or head["line2"] == head["line"]
    column = utf16_column(ctx, file, line_no, c1 + 1)
    if note_text is not None:
        return Record(severity=Severity.INFO, message=note_text, file=file, line=line_no, column=column,
                      rule_id="ocaml.note", stream=ctx.stream, raw_start=start + 1, raw_end=i), note_text, i
    message = _squash(" ".join(text_lines)) or "error"
    if hint:
        message += f" ({hint})"
    if tag:
        message += f" [{tag}]"
    record = Record(severity=severity, message=message, file=file, line=line_no, column=column,
                    rule_id="ocaml.diagnostic", stream=ctx.stream, raw_start=start + 1, raw_end=i)
    if single_line and c2 > c1:
        record.range = span_range(ctx, file, line_no, c1 + 1, c2 - c1)
    return record, None, i


def ocaml_diagnostic(lines: list[str], start: int, match: re.Match[str], ctx: BlockContext) -> BlockResult:
    record, note, i = _ocaml_block(lines, start, ctx)
    if record is None or note is not None:
        return BlockResult(records=[], next_index=i)  # a stray second location: nothing to attach it to
    # Second locations of this error ("This '(' might be unmatched") follow as their own blocks.
    while i < len(lines) and _OCAML_HEAD.match(lines[i]):
        extra, note, j = _ocaml_block(lines, i, ctx)
        if extra is None or note is None:
            break
        record.related.append(RelatedLocation(
            file=extra.file, range=location_range(ctx.sources, extra.file, extra.line, extra.column), message=note))
        record.raw_end = j
        i = j
    return BlockResult(records=[record], next_index=i)


_OCAML_FRAME = re.compile(
    r'^(?:Raised at|Raised by primitive operation at|Called from|Re-raised at)\s+'
    r'(?:(?P<function>\S+) in )?file "(?P<file>[^"]+)"(?: \(inlined\))?, line (?P<line>\d+), '
    r'characters (?P<c1>\d+)-(?P<c2>\d+)$')
_OCAML_UNKNOWN_FRAME = re.compile(r"^(?:Raised|Called|Re-raised) .*unknown location")


def ocaml_exception(lines: list[str], start: int, match: re.Match[str], ctx: BlockContext) -> BlockResult:
    message = match["message"].strip().rstrip(".") if not lines[start].startswith("Fatal error: exception ") \
        else match["message"].strip()
    if message.lower().startswith("out of memory"):
        message = "Out_of_memory"
    i = start + 1
    frames: list[Frame] = []
    widths: list[int] = []
    while i < len(lines):
        fm = _OCAML_FRAME.match(lines[i])
        if fm:
            function = (fm["function"] or "").split(".", 1)[1] if "." in (fm["function"] or "") else None
            frames.append(Frame(file=ctx.normalize_file(fm["file"]), line=int(fm["line"]),
                                column=int(fm["c1"]) + 1, function=function))
            widths.append(int(fm["c2"]) - int(fm["c1"]))
            i += 1
            continue
        if _OCAML_UNKNOWN_FRAME.match(lines[i]):
            i += 1
            continue
        break
    record = Record(severity=Severity.ERROR, message=message, file=None, line=None, column=None,
                    rule_id="ocaml.exception", stream=ctx.stream, raw_start=start + 1, raw_end=i)
    chosen = first_user_frame(frames, ctx)
    if chosen is not None:
        frame = frames[chosen]
        record.file, record.line = frame.file, frame.line
        record.column = utf16_column(ctx, frame.file, frame.line, frame.column)
        if widths[chosen] > 0:
            record.range = span_range(ctx, frame.file, frame.line, frame.column, widths[chosen])
        record.related = callers_as_related(frames, chosen, ctx)
    return BlockResult(records=[record], next_index=i)


# --------------------------------------------------------------- Poly/ML

_POLY_UNDECLARED = re.compile(r"(?:Value or constructor|Type constructor|Structure|Signature) \((?P<name>[^)]+)\) has not been declared")
_POLY_FOUND = re.compile(r"expected but (?P<name>\S+) was found")
_POLY_HEAD = re.compile(r"^(?P<file>[^\s:][^:]*):(?P<line>\d+): (?P<severity>error|warning): (?P<message>.+)$")


def polyml_error(lines: list[str], start: int, match: re.Match[str], ctx: BlockContext) -> BlockResult:
    file = ctx.normalize_file(match["file"])
    line_no = int(match["line"])
    message = match["message"].strip()
    details: list[str] = []
    near = None
    i = start + 1
    while i < len(lines):
        line = lines[i]
        if not line.strip():
            break
        if line.startswith("Found near "):
            near = line[len("Found near "):].strip()
            i += 1
            # "Found near" may continue on indented lines
            while i < len(lines) and lines[i].startswith("   ") and not _POLY_HEAD.match(lines[i]):
                i += 1
            break
        if line.startswith((" ", "\t")):
            text = line.strip()
            if text.startswith(("Can't unify", "(Different type")):
                details.append(text)
            i += 1
            continue
        break
    if details:
        message += " (" + " ".join(details) + ")"
    column = None
    source = ctx.sources.get(file) if file else None
    text_line = source.line(line_no) if source else None
    if text_line is not None:
        name = _POLY_UNDECLARED.search(message) or _POLY_FOUND.search(message)
        needle = name["name"] if name else (re.split(r"[\s(]", near, maxsplit=1)[0] if near else None)
        if needle:
            found = re.search(r"(?<![\w'])" + re.escape(needle) + r"(?![\w'])", text_line) if name else None
            index = found.start() if found else text_line.find(needle)
            if index >= 0:
                column = index + 1
    record = Record(severity=Severity.WARNING if match["severity"] == "warning" else Severity.ERROR,
                    message=message, file=file, line=line_no,
                    column=utf16_column(ctx, file, line_no, column),
                    rule_id="polyml.diagnostic", stream=ctx.stream, raw_start=start + 1, raw_end=i)
    return BlockResult(records=[record], next_index=i)


# ---------------------------------------------------------------- Racket

_RKT_LOCATED = re.compile(r"^(?P<file>[^\s:][^:]*\.rkt):(?P<line>\d+):(?P<col>\d+): (?P<message>.+)$")
_RKT_FRAME = re.compile(r"^\s+(?P<file>/?[^\s:]+\.rkt):(?P<line>\d+):(?P<col>\d+)(?::\s*(?P<what>.*))?$")
_RKT_FIELD = re.compile(r"^\s{1,3}(?P<key>[a-z][\w -]*?):\s*(?P<value>.*)$")
_RKT_SECTION = re.compile(r"^\s{2}(?P<name>errortrace|context|location|compilation context)\.\.\.:\s*$")
_RKT_KEEP = {"expected", "given", "index", "in", "arguments", "valid range", "possible cause", "received",
             "bad index", "argument position", "other arguments"}


def racket_error(lines: list[str], start: int, match: re.Match[str], ctx: BlockContext) -> BlockResult:
    first = lines[start]
    loc = _RKT_LOCATED.match(first)
    message = (loc["message"] if loc else first).strip()
    fields: list[str] = []
    errortrace: list[Frame] = []
    context: list[Frame] = []
    shown: dict[int, str] = {}  # errortrace frame index -> the expression it prints
    section = None
    i = start + 1
    while i < len(lines):
        line = lines[i]
        if not line.strip():
            i += 1
            break
        if not line.startswith(" "):
            break
        sec = _RKT_SECTION.match(line)
        if sec:
            section = sec["name"]
            i += 1
            continue
        fm = _RKT_FRAME.match(line)
        if fm and section in {"errortrace", "context", "location", None}:
            frame = Frame(file=ctx.normalize_file(fm["file"]), line=int(fm["line"]), column=int(fm["col"]) + 1)
            if section == "errortrace" and fm["what"]:
                shown[len(errortrace)] = fm["what"].strip()
            (errortrace if section == "errortrace" else context).append(frame)
            i += 1
            continue
        field = _RKT_FIELD.match(line)
        if field and section is None and field["key"] in _RKT_KEEP:
            key, value = field["key"], field["value"].strip()
            if not (key == "in" and "unbound identifier" in message):
                fields.append(f"{key}: {value}")
        elif section is None and line.startswith(" ") and not line.startswith("  ") and fields == [] \
                and "arity mismatch" in message:
            pass  # " the expected number of arguments does not match the given number"
        i += 1
    if fields:
        message = message.rstrip(";") + " (" + "; ".join(fields) + ")"
    record = Record(severity=Severity.ERROR, message=message, file=None, line=None, column=None,
                    rule_id="racket.error", stream=ctx.stream, raw_start=start + 1, raw_end=i)
    if loc:
        file = ctx.normalize_file(loc["file"])
        line_no = int(loc["line"])
        record.file, record.line = file, line_no
        record.column = utf16_column(ctx, file, line_no, int(loc["col"]) + 1)
    else:
        for frames in (errortrace, context):
            chosen = first_user_frame(frames, ctx)
            if chosen is not None:
                frame = frames[chosen]
                record.file, record.line = frame.file, frame.line
                record.column = utf16_column(ctx, frame.file, frame.line, frame.column)
                if frames is errortrace:
                    record.related = callers_as_related(frames, chosen, ctx)
                    expression = shown.get(chosen)
                    source = ctx.sources.get(frame.file) if frame.file else None
                    text = source.line(frame.line) if source else None
                    if expression and text and text[frame.column - 1:].startswith(expression):
                        record.range = span_range(ctx, frame.file, frame.line, frame.column, len(expression))
                break
    return BlockResult(records=[record], next_index=i)


# --------------------------------------------------------------- Clojure

_CLJ_HEAD = re.compile(
    r"^(?P<kind>Syntax error|Execution error)(?: \((?P<type>[\w.$]+)\))?"
    r"(?: (?:compiling|reading source|macroexpanding|compiling \S+|macroexpanding \S+))*?"
    r"(?: \S+)?(?: at (?:(?P<where>[^\s(]+) )?\((?P<file>[^:()]+)(?::(?P<line>\d+))?(?::(?P<col>\d+))?\))?\.$")


def clojure_error(lines: list[str], start: int, match: re.Match[str], ctx: BlockContext) -> BlockResult:
    head = _CLJ_HEAD.match(lines[start])
    i = start + 1
    text: list[str] = []
    while i < len(lines):
        line = lines[i]
        if not line.strip() or line == "Full report at:":
            break
        text.append(line.strip())
        i += 1
    # The report file lines that follow ("Full report at:" + the path).
    j = i
    while j < len(lines) and not lines[j].strip():
        j += 1
    if j < len(lines) and lines[j] == "Full report at:":
        i = j + 2 if j + 1 < len(lines) and lines[j + 1].startswith("/") else j + 1
    message = _squash(" ".join(text))
    if head is None:
        return BlockResult(records=[Record(severity=Severity.ERROR, message=message or lines[start].strip(),
                                           file=None, line=None, column=None, rule_id="clojure.error",
                                           stream=ctx.stream, raw_start=start + 1, raw_end=i)], next_index=i)
    kind = (head["type"] or "").rsplit(".", 1)[-1]
    message = re.sub(r" \([\w.$]+ and [\w.$]+ are in (?:module|unnamed module).*\)$", "", message)
    if message == "null":
        message = ""  # e.g. IndexOutOfBoundsException without a message
    if head["kind"] == "Execution error" and kind:
        message = f"{kind}: {message}" if message else kind
    elif not message:
        message = lines[start].strip().rstrip(".")
    file = ctx.normalize_file(head["file"]) if head["file"] else None
    line_no = int(head["line"]) if head["line"] else None
    col = int(head["col"]) if head["col"] else None
    record = Record(severity=Severity.ERROR, message=message, file=None, line=None, column=None,
                    rule_id="clojure.error", stream=ctx.stream, raw_start=start + 1, raw_end=i)
    if line_no is not None and ctx.is_user_file(file):
        started = re.search(r"starting at line (\d+)", message)
        if started:  # an unclosed form: point at the line where it starts
            line_no, col = int(started.group(1)), None
        else:
            symbol = re.search(r"Unable to resolve symbol: (\S+) in this context", message)
            text = ctx.sources[file].line(line_no) or ""
            found = re.search(r"(?<![\w*+!?<>=/-])" + re.escape(symbol.group(1)) + r"(?![\w*+!?<>=/-])", text) \
                if symbol else None
            if found:
                col = found.start() + 1
        record.file, record.line = file, line_no
        record.column = utf16_column(ctx, file, line_no, col)
    return BlockResult(records=[record], next_index=i)

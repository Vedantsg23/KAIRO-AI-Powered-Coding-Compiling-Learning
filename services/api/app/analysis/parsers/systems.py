"""Block parsers for Octave, F#, Visual Basic, Objective-C, Crystal and AWK.

  octave-error      Octave "error: ..." (+ "error: called from" frames, the
                    first one in main.m gives the line) and parse errors with
                    their ">>> code" + caret excerpt; also "warning: ...".
  fsc-diagnostic    F# "main.fs(2,14): error FS0039: ..." whose message may
                    continue on the next lines; the code becomes a tag.
  vbc-diagnostic    Visual Basic "main.vb(4) : error BC30451: ..." + the
                    source excerpt and the "~~~~" line, which give the column
                    and length.
  objc-exception    GNUstep "Uncaught exception NSRangeException, reason: ..."
                    The failing method is looked up in the source ("(in
                    'objectAtIndex:')") and used when it is on exactly one line.
  crystal-error     Crystal "In main.cr:5:6" + excerpt + "Error: ..." + hints
                    ("Did you mean 'total'?", the first overload).
  crystal-exception Crystal "Unhandled exception: msg (Type)" + "from file:l:c
                    in 'f'" frames; also stack overflow and invalid memory access.
  gawk-error        gawk syntax errors (a source line, then the same location
                    with "^ syntax error" under the column) and fatal errors.
"""

from __future__ import annotations

import re

from ...schemas.diagnostics import Severity
from ..records import BlockContext, BlockResult, Record
from .common import Frame, callers_as_related, first_user_frame, span_range, utf16_column


def _squash(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


# ---------------------------------------------------------------- Octave

_OCT_PARSE = re.compile(r"^(?:error: )?parse error(?: near line (?P<line>\d+) of file (?P<file>\S+))?:?\s*$")
_OCT_FRAME = re.compile(r"^\s+(?P<name>\S+) at line (?P<line>\d+) column (?P<col>\d+)$")
_OCT_NEAR = re.compile(r"\s*near line (?P<line>\d+)(?:,? column (?P<col>\d+))?(?: of file (?P<file>\S+))?\s*$")
_OCT_FUNCTION = r"^\s*function\b[^=\n]*?(?:=\s*)?{name}\s*(?:\(|$|;|%|#)"


def octave_error(lines: list[str], start: int, match: re.Match[str], ctx: BlockContext) -> BlockResult:
    first = lines[start]
    parse = _OCT_PARSE.match(first)
    if parse:
        return _octave_parse_error(lines, start, parse, ctx)
    severity = Severity.WARNING if first.startswith("warning:") else Severity.ERROR
    message = first.split(": ", 1)[1].strip() if ": " in first else first.strip()
    file = line_no = col = None
    near = _OCT_NEAR.search(message)
    if near:
        message = message[: near.start()].strip()
        line_no, col = int(near["line"]), int(near["col"]) if near["col"] else None
        file = ctx.normalize_file(near["file"]) if near["file"] else _octave_main(ctx)
    i = start + 1
    frames: list[Frame] = []
    # The call stack ("error: called from", or "warning: called from" after a warning);
    # frames outside main.m (Octave's own files, KAIRO's syntax check script) give no location.
    if i < len(lines) and lines[i].strip() in ("error: called from", "warning: called from"):
        i += 1
        while i < len(lines):
            fm = _OCT_FRAME.match(lines[i])
            if not fm:
                break
            frames.append(Frame(file=_octave_frame_file(fm["name"], ctx), line=int(fm["line"]),
                                column=int(fm["col"]), function=fm["name"]))
            i += 1
    record = Record(severity=severity, message=message, file=None, line=None, column=None,
                    rule_id="octave.error", stream=ctx.stream, raw_start=start + 1, raw_end=i)
    chosen = first_user_frame(frames, ctx)
    if chosen is not None:
        frame = frames[chosen]
        record.file, record.line = frame.file, frame.line
        # Octave's frame column points at the statement; the message's own column is more exact.
        use_col = col if (line_no == frame.line and col) else frame.column
        record.column = utf16_column(ctx, frame.file, frame.line, use_col)
        record.related = callers_as_related(frames, chosen, ctx)
    elif line_no is not None and ctx.is_user_file(file):
        record.file, record.line, record.column = file, line_no, utf16_column(ctx, file, line_no, col)
    return BlockResult(records=[record], next_index=i)


def _octave_main(ctx: BlockContext) -> str | None:
    return ctx.profile.source_file if ctx.profile.source_file in ctx.sources else None


def _octave_frame_file(name: str, ctx: BlockContext) -> str | None:
    """The script itself is called "main"; functions defined in main.m are user code too."""
    main = _octave_main(ctx)
    if main is None:
        return None
    if name == main.rsplit(".", 1)[0] or ctx.normalize_file(name) == main:
        return main
    if "/" in name:
        return None  # another file (an Octave library function)
    pattern = re.compile(_OCT_FUNCTION.format(name=re.escape(name.split(">")[-1])), re.MULTILINE)
    return main if pattern.search("\n".join(ctx.sources[main].lines)) else None


def _octave_parse_error(lines: list[str], start: int, parse: re.Match[str], ctx: BlockContext) -> BlockResult:
    file = ctx.normalize_file(parse["file"]) if parse["file"] else _octave_main(ctx)
    line_no = int(parse["line"]) if parse["line"] else None
    detail: list[str] = []
    column = None
    i = start + 1
    while i < len(lines):
        line = lines[i]
        if line.startswith(">>> "):
            if i + 1 < len(lines) and re.match(r"^\s*\^\s*$", lines[i + 1]):
                column = lines[i + 1].index("^") - len(">>> ") + 1
                i += 1
            i += 1
            break
        if line.startswith(("error: ", "warning: ")) and line.strip() != "error:":
            break
        if line.strip():
            detail.append(line.strip())
        i += 1
    message = "parse error: " + "; ".join(detail) if detail else "parse error"
    record = Record(severity=Severity.ERROR, message=message, file=file, line=line_no,
                    column=utf16_column(ctx, file, line_no, column) if column and column > 0 else None,
                    rule_id="octave.parse-error", stream=ctx.stream, raw_start=start + 1, raw_end=i)
    return BlockResult(records=[record], next_index=i)


# -------------------------------------------------------------------- F#

_FSC_HEAD = re.compile(
    r"^(?:(?P<file>[^(\s][^(]*)\((?P<line>\d+),(?P<col>\d+)\): )?(?P<severity>error|warning|info) "
    r"(?P<code>FS\d+): (?P<message>.*)$")


def fsc_diagnostic(lines: list[str], start: int, match: re.Match[str], ctx: BlockContext) -> BlockResult:
    head = _FSC_HEAD.match(lines[start])
    if head is None:
        return BlockResult(records=[], next_index=start + 1)
    text = [head["message"]]
    i = start + 1
    while i < len(lines) and lines[i].strip() and not _FSC_HEAD.match(lines[i]):
        text.append(lines[i])
        i += 1
    message = _squash(" ".join(text))
    message = re.sub(r":\s*$", "", message)
    file = ctx.normalize_file(head["file"]) if head["file"] else None
    line_no = int(head["line"]) if head["line"] else None
    severity = {"warning": Severity.WARNING, "info": Severity.INFO}.get(head["severity"], Severity.ERROR)
    record = Record(severity=severity, message=f"{message} [{head['code']}]", file=file, line=line_no,
                    column=utf16_column(ctx, file, line_no, int(head["col"])) if head["col"] else None,
                    rule_id="fsc.diagnostic", stream=ctx.stream, raw_start=start + 1, raw_end=i)
    return BlockResult(records=[record], next_index=i)


# ------------------------------------------------------------ Visual Basic

_VBC_SQUIGGLE = re.compile(r"^(?P<lead>\s*)(?P<run>~+)\s*$")


def vbc_diagnostic(lines: list[str], start: int, match: re.Match[str], ctx: BlockContext) -> BlockResult:
    file = ctx.normalize_file(match["file"])
    line_no = int(match["line"])
    severity = {"warning": Severity.WARNING, "info": Severity.INFO}.get(match["severity"], Severity.ERROR)
    i = start + 1
    column = length = None
    # Optional blank line, the source line, then the "~~~~" marker line.
    j = i
    while j < len(lines) and not lines[j].strip() and j < i + 2:
        j += 1
    if j + 1 < len(lines):
        squiggle = _VBC_SQUIGGLE.match(lines[j + 1])
        if squiggle and lines[j].strip():
            column, length = len(squiggle["lead"]) + 1, len(squiggle["run"])
            i = j + 2
    record = Record(severity=severity, message=f"{match['message'].strip()} [{match['code']}]", file=file,
                    line=line_no, column=utf16_column(ctx, file, line_no, column),
                    rule_id="vbc.diagnostic", stream=ctx.stream, raw_start=start + 1, raw_end=i)
    if column is not None and length:
        record.range = span_range(ctx, file, line_no, column, length)
    return BlockResult(records=[record], next_index=i)


# ------------------------------------------------------------- Objective-C

_OBJC_SELECTOR = re.compile(r"\(in '(?P<selector>[\w:]+)'\)|-\[\w+ (?P<method>[\w:]+)\]")


def objc_exception(lines: list[str], start: int, match: re.Match[str], ctx: BlockContext) -> BlockResult:
    kind, reason = match["type"], match["message"].strip()
    reason = re.sub(r" sent to instance 0x[0-9a-fA-F]+$", " sent to an object", reason)
    record = Record(severity=Severity.ERROR, message=f"{kind}: {reason}", file=None, line=None, column=None,
                    rule_id="objc.uncaught", stream=ctx.stream, raw_start=start + 1, raw_end=start + 1)
    sel = _OBJC_SELECTOR.search(reason)
    if sel:
        selector = sel["selector"] or sel["method"]
        name = selector.split(":", 1)[0]
        # "objectAtIndex:" is written "objectAtIndex: 5"; a unary selector is followed by "]".
        follows = r"\s*:" if selector.endswith(":") else r"\s*\]"
        hits = [(f, n, text.find(name)) for f, src in ctx.sources.items()
                for n, text in enumerate(src.lines, 1)
                if re.search(r"\b" + re.escape(name) + follows, text.split("//", 1)[0])]
        if len(hits) == 1:
            file, line_no, index = hits[0]
            record.file, record.line = file, line_no
            record.column = utf16_column(ctx, file, line_no, index + 1)
    return BlockResult(records=[record], next_index=start + 1)


# ---------------------------------------------------------------- Crystal

_CR_HEAD = re.compile(r"^(?:In|There was a problem expanding macro '[^']*'|Code in) "
                      r"(?P<file>[^\s:][^:]*):(?P<line>\d+):(?P<col>\d+)$")
_CR_EXCERPT = re.compile(r"^\s*\d+ \| ")
_CR_MARKER = re.compile(r"^(?P<lead>\s*)\^(?P<run>-*)\s*$")
_CR_STOP = re.compile(r"^(?:In |Showing last frame|There was a problem|Code in |Error: )")


def crystal_error(lines: list[str], start: int, match: re.Match[str], ctx: BlockContext) -> BlockResult:
    file = ctx.normalize_file(match["file"])
    line_no, col = int(match["line"]), int(match["column"])
    length = None
    message = None
    hints: list[str] = []
    i = start + 1
    while i < len(lines):
        line = lines[i]
        if not line.strip():
            i += 1
            continue
        if _CR_EXCERPT.match(line):
            i += 1
            if i < len(lines):
                marker = _CR_MARKER.match(lines[i])
                if marker:
                    length = 1 + len(marker["run"])
                    i += 1
            continue
        if message is None and line.startswith("Error: "):
            message = line[len("Error: "):].strip()
            i += 1
            continue
        if message is None:
            break  # an intermediate frame ("In ..." of a macro): its own block follows
        if _CR_STOP.match(line):
            break
        text = line.strip()
        if text.startswith("Did you mean") or text.startswith("- ") and len(hints) < 2:
            hints.append(text.lstrip("- ").strip())
        elif text in {"Overloads are:", "Could not find a matching overload"}:
            pass
        i += 1
    if message is None:
        # A frame without its own "Error:" line: the error belongs to a later frame.
        return BlockResult(records=[], next_index=i)
    if hints:
        message += " (" + "; ".join(hints) + ")"
    record = Record(severity=Severity.ERROR, message=message, file=file, line=line_no,
                    column=utf16_column(ctx, file, line_no, col), rule_id="crystal.error",
                    stream=ctx.stream, raw_start=start + 1, raw_end=i)
    if length and length > 1:
        record.range = span_range(ctx, file, line_no, col, length)
    return BlockResult(records=[record], next_index=i)


_CR_FRAME = re.compile(r"^\s+from (?P<file>[^\s:][^:]*):(?P<line>\d+):(?P<col>\d+) in '(?P<function>[^']*)'")
_CR_OTHER_FRAME = re.compile(r"^\s+from |^\[0x[0-9a-f]+\] ")


def crystal_exception(lines: list[str], start: int, match: re.Match[str], ctx: BlockContext) -> BlockResult:
    message = match["message"].strip()
    i = start + 1
    frames: list[Frame] = []
    while i < len(lines):
        fm = _CR_FRAME.match(lines[i])
        if fm:
            function = fm["function"]
            frames.append(Frame(file=ctx.normalize_file(fm["file"]), line=int(fm["line"]), column=int(fm["col"]),
                                function=None if function.startswith("__crystal") else function))
            i += 1
            continue
        if _CR_OTHER_FRAME.match(lines[i]):
            i += 1
            continue
        break
    record = Record(severity=Severity.ERROR, message=message, file=None, line=None, column=None,
                    rule_id="crystal.exception", stream=ctx.stream, raw_start=start + 1, raw_end=i)
    chosen = first_user_frame(frames, ctx)
    if chosen is not None:
        frame = frames[chosen]
        record.file, record.line = frame.file, frame.line
        record.column = utf16_column(ctx, frame.file, frame.line, frame.column)
        record.related = callers_as_related(frames, chosen, ctx)
    return BlockResult(records=[record], next_index=i)


# -------------------------------------------------------------------- AWK

_GAWK_FATAL = re.compile(r"^(?:\(FILENAME=\S* FNR=\d+\) )?(?P<severity>fatal|error|warning): (?P<message>.+)$")


def gawk_error(lines: list[str], start: int, match: re.Match[str], ctx: BlockContext) -> BlockResult:
    file = ctx.normalize_file(match["file"])
    line_no = int(match["line"])
    rest = match["rest"]
    fatal = _GAWK_FATAL.match(rest)
    if fatal:
        severity = Severity.WARNING if fatal["severity"] == "warning" else Severity.ERROR
        return BlockResult(records=[Record(
            severity=severity, message=fatal["message"].strip(), file=file, line=line_no, column=None,
            rule_id="gawk.fatal", stream=ctx.stream, raw_start=start + 1, raw_end=start + 1)], next_index=start + 1)
    # A syntax error: this line repeats the source, the next one has "^ message" under the column.
    prefix = lines[start][: match.start("rest")]
    if start + 1 < len(lines) and lines[start + 1].startswith(prefix):
        marker = re.match(r"^(?P<lead>\s*)\^ (?P<message>.+)$", lines[start + 1][len(prefix):])
        if marker:
            column = len(marker["lead"]) + 1
            source = ctx.sources.get(file) if file else None
            text = source.line(line_no) if source else None
            if source is not None and text != rest and source.line(line_no - 1) == rest:
                line_no -= 1  # "unexpected newline": gawk has already counted the newline
                text = rest
            if text is not None and column > len(text.encode("utf-8")):
                column = max(len(text.rstrip().encode("utf-8")), 1)  # "^" after the end: the last character
            return BlockResult(records=[Record(
                severity=Severity.ERROR, message=marker["message"].strip(), file=file, line=line_no,
                column=utf16_column(ctx, file, line_no, column), rule_id="gawk.syntax", stream=ctx.stream,
                raw_start=start + 1, raw_end=start + 2)], next_index=start + 2)
    # Anything else at a location, e.g. "gawk: main.awk:3: warning: ..." without the usual form.
    return BlockResult(records=[Record(
        severity=Severity.ERROR, message=rest.strip(), file=file, line=line_no, column=None,
        rule_id="gawk.located", stream=ctx.stream, raw_start=start + 1, raw_end=start + 1)], next_index=start + 1)

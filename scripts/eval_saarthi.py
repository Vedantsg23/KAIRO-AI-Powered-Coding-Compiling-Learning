#!/usr/bin/env python3
"""How accurate are KAIRO's diagnoses and Saarthi's fixes? A mutation corpus.

Correct seed programs (C, Python, Java) with known output get one typical
beginner mistake each (a mutant): a missing semicolon or colon, a misspelt
name, an unclosed string... For every mutant this script asks the running
KAIRO, through its public API:

  1. Detection   did the run report a problem at all?
  2. Diagnosis   is the expected kind of mistake among the reported codes
                 (and is it the first error)? The accepted codes for each
                 mutant are written below, before any run.
  3. Fix         with --fix: Saarthi's suggested patch, run again and checked by
                 /assistant/verify ("fixed" = it now compiles and runs cleanly).
  4. Correct     the fixed program also prints exactly what the original
                 printed (the Tests tab's comparison rules): fixed and right.

    python scripts/eval_saarthi.py --url http://localhost:8080
    python scripts/eval_saarthi.py --url http://localhost:8080 --fix --json eval.json

Detection and diagnosis need no AI. --fix calls Saarthi once per mutant and
waits --ai-interval seconds between calls to stay inside its rate limits. Point
it only at a KAIRO you run, or one you have permission to use: every mutant is a
real run, and --fix uses the server's AI quota. With the canned test provider
(scripts/mock_llm.py) the fix numbers describe that test double, not an AI.
"""

from __future__ import annotations

import argparse
import json
import statistics
import sys
import time
from dataclasses import dataclass, field

import httpx


@dataclass
class Seed:
    name: str
    language: str
    source: str
    stdin: str = ""


@dataclass
class Mutant:
    seed: str
    mistake: str
    old: str                 # replaced once in the seed's source
    new: str
    state: str               # the run state a correct toolchain must report
    codes: set[str] = field(default_factory=set)  # accepted diagnostic codes


SEEDS = [
    Seed("c-average", "c", """#include <stdio.h>

int main(void) {
    int count, total = 0;
    scanf("%d", &count);
    for (int i = 0; i < count; i++) {
        int mark;
        scanf("%d", &mark);
        total += mark;
    }
    printf("Total: %d\\n", total);
    printf("Average: %.1f\\n", (double) total / count);
    return 0;
}
""", "4\n70 80 90 60\n"),
    Seed("c-largest", "c", """#include <stdio.h>

int main(void) {
    int numbers[5] = {12, 45, 7, 30, 21};
    int largest = numbers[0];
    for (int i = 1; i < 5; i++) {
        if (numbers[i] > largest) {
            largest = numbers[i];
        }
    }
    printf("Largest: %d\\n", largest);
    return 0;
}
"""),
    Seed("c-factorial", "c", """#include <stdio.h>

long factorial(int n) {
    long result = 1;
    for (int i = 2; i <= n; i++) {
        result *= i;
    }
    return result;
}

int main(void) {
    int n;
    scanf("%d", &n);
    printf("%d! = %ld\\n", n, factorial(n));
    return 0;
}
""", "10\n"),
    Seed("py-grade", "python", """marks = int(input())
if marks >= 75:
    print("Distinction")
elif marks >= 60:
    print("First class")
else:
    print("Keep going")
""", "68\n"),
    Seed("py-vowels", "python", """text = input()
count = 0
for letter in text.lower():
    if letter in "aeiou":
        count += 1
print("Vowels:", count)
""", "Compiler Design\n"),
    Seed("py-fizzbuzz", "python", """for n in range(1, 16):
    if n % 15 == 0:
        print("FizzBuzz")
    elif n % 3 == 0:
        print("Fizz")
    elif n % 5 == 0:
        print("Buzz")
    else:
        print(n)
"""),
    Seed("java-sum", "java", """public class Main {
    public static void main(String[] args) {
        int[] values = {3, 5, 7, 9};
        int sum = 0;
        for (int value : values) {
            sum += value;
        }
        System.out.println("Sum: " + sum);
    }
}
"""),
    Seed("java-table", "java", """public class Main {
    public static void main(String[] args) {
        int number = 7;
        for (int i = 1; i <= 3; i++) {
            System.out.println(number + " x " + i + " = " + (number * i));
        }
    }
}
"""),
]

CE, RE = "COMPILE_ERROR", "RUNTIME_ERROR"
MUTANTS = [
    # C
    Mutant("c-average", "missing semicolon", "total += mark;", "total += mark", CE, {"C_MISSING_SEMICOLON", "C_EXPECTED_TOKEN"}),
    Mutant("c-average", "misspelt variable", "total += mark;", "total += marks;", CE, {"C_UNDECLARED_IDENTIFIER"}),
    Mutant("c-average", "unclosed string", 'printf("Total: %d\\n", total);', 'printf("Total: %d\\n, total);', CE,
           {"C_UNTERMINATED_LITERAL", "C_EXPECTED_TOKEN"}),
    Mutant("c-largest", "missing semicolon", "int largest = numbers[0];", "int largest = numbers[0]", CE,
           {"C_MISSING_SEMICOLON", "C_EXPECTED_TOKEN"}),
    Mutant("c-largest", "missing closing brace", "            largest = numbers[i];\n        }\n", "            largest = numbers[i];\n", CE,
           {"C_UNEXPECTED_END_OF_INPUT", "C_EXPECTED_TOKEN"}),
    Mutant("c-largest", "misspelt function", 'printf("Largest', 'printff("Largest', CE,
           {"C_IMPLICIT_FUNCTION_DECLARATION", "C_UNDEFINED_REFERENCE"}),
    Mutant("c-factorial", "missing parenthesis", "for (int i = 2; i <= n; i++) {", "for (int i = 2; i <= n; i++ {", CE,
           {"C_EXPECTED_TOKEN"}),
    Mutant("c-factorial", "undeclared variable", "    return result;", "    return answer;", CE, {"C_UNDECLARED_IDENTIFIER"}),
    # Python
    Mutant("py-grade", "missing colon", "if marks >= 75:", "if marks >= 75", CE, {"PY_MISSING_COLON", "PY_SYNTAX_ERROR"}),
    # (A deeper indent of a one-line block is valid Python, so the stray indent goes on the first line.)
    Mutant("py-grade", "unexpected indent", "marks = int(input())", "    marks = int(input())", CE,
           {"PY_UNEXPECTED_INDENT", "PY_INDENTATION_ERROR"}),
    Mutant("py-grade", "unclosed string", 'print("Keep going")', 'print("Keep going)', CE,
           {"PY_UNTERMINATED_STRING", "PY_SYNTAX_ERROR"}),
    Mutant("py-vowels", "misspelt variable", "        count += 1", "        cuont += 1", RE, {"PY_NAME_ERROR", "PY_UNBOUND_LOCAL"}),
    Mutant("py-vowels", "missing colon", "for letter in text.lower():", "for letter in text.lower()", CE,
           {"PY_MISSING_COLON", "PY_SYNTAX_ERROR"}),
    Mutant("py-vowels", "unclosed bracket", 'print("Vowels:", count)', 'print("Vowels:", count', CE,
           {"PY_UNBALANCED_BRACKETS", "PY_SYNTAX_ERROR"}),
    Mutant("py-fizzbuzz", "missing indentation", '        print("Fizz")\n', 'print("Fizz")\n', CE,
           {"PY_INDENTATION_ERROR", "PY_SYNTAX_ERROR"}),
    Mutant("py-fizzbuzz", "text plus number", "        print(n)", '        print("Number: " + n)', RE, {"PY_TYPE_ERROR"}),
    # Java
    Mutant("java-sum", "missing semicolon", "int sum = 0;", "int sum = 0", CE, {"JAVA_MISSING_SEMICOLON", "JAVA_EXPECTED_TOKEN"}),
    Mutant("java-sum", "undeclared variable", 'System.out.println("Sum: " + sum);', 'System.out.println("Sum: " + total);', CE,
           {"JAVA_CANNOT_FIND_SYMBOL"}),
    Mutant("java-sum", "unclosed string", 'System.out.println("Sum: " + sum);', 'System.out.println("Sum: + sum);', CE,
           {"JAVA_UNCLOSED_LITERAL", "JAVA_EXPECTED_TOKEN"}),
    Mutant("java-table", "wrong type", "int number = 7;", 'int number = "7";', CE, {"JAVA_INCOMPATIBLE_TYPES"}),
    Mutant("java-table", "missing semicolon", "System.out.println(number + \" x \" + i + \" = \" + (number * i));",
           "System.out.println(number + \" x \" + i + \" = \" + (number * i))", CE,
           {"JAVA_MISSING_SEMICOLON", "JAVA_EXPECTED_TOKEN"}),
]


def normalized(text: str) -> list[str]:
    lines = [line.rstrip(" \t") for line in text.replace("\r\n", "\n").replace("\r", "\n").split("\n")]
    while lines and lines[-1] == "":
        lines.pop()
    return lines


def run(http: httpx.Client, language: str, source: str, stdin: str) -> dict:
    with http.stream("POST", "/api/v1/executions/run", json={"languageId": language, "source": source, "stdin": stdin}) as response:
        if response.status_code != 200:
            raise RuntimeError(f"run refused: HTTP {response.status_code} {response.read()[:200]!r}")
        last = None
        for line in response.iter_lines():
            if line.strip():
                last = json.loads(line)
                if last.get("terminal"):
                    return last
    raise RuntimeError("the run stream ended without a result")


def stdout_of(execution: dict) -> str:
    return next((s.get("stdout") or "" for s in execution["steps"] if s["kind"] == "run"), "")


def post(http: httpx.Client, path: str, body: dict) -> dict:
    response = http.post(path, json=body)
    if response.status_code == 429:
        wait = float(response.headers.get("Retry-After", "20"))
        time.sleep(wait)
        response = http.post(path, json=body)
    response.raise_for_status()
    return response.json()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--url", default="http://127.0.0.1:8080")
    parser.add_argument("--fix", action="store_true", help="also ask Saarthi for a fix and verify it (uses the AI quota)")
    parser.add_argument("--ai-interval", type=float, default=7.0, help="seconds between Saarthi calls (default %(default)s)")
    parser.add_argument("--only", help="run only mutants whose seed name starts with this, e.g. c- or py-")
    parser.add_argument("--json", help="write every result and the summary to this file")
    args = parser.parse_args()

    seeds = {s.name: s for s in SEEDS}
    rows: list[dict] = []
    with httpx.Client(base_url=args.url, trust_env=False, timeout=httpx.Timeout(120.0)) as http:
        status = http.get("/api/v1/assistant/status").json()
        if args.fix and not status.get("enabled"):
            print("Saarthi is not enabled on this server: --fix is ignored.", file=sys.stderr)
            args.fix = False
        expected_output: dict[str, str] = {}
        for seed in SEEDS:
            if args.only and not seed.name.startswith(args.only):
                continue
            result = run(http, seed.language, seed.source, seed.stdin)
            if result["state"] != "SUCCEEDED":
                print(f"seed {seed.name} did not run cleanly ({result['state']}): is its language installed?", file=sys.stderr)
                continue
            expected_output[seed.name] = stdout_of(result)

        for mutant in MUTANTS:
            seed = seeds[mutant.seed]
            if seed.name not in expected_output:
                continue
            assert seed.source.count(mutant.old) >= 1, (mutant.seed, mutant.mistake)
            source = seed.source.replace(mutant.old, mutant.new, 1)
            started = time.perf_counter()
            result = run(http, seed.language, source, seed.stdin)
            run_ms = (time.perf_counter() - started) * 1000
            errors = [d for d in result["diagnostics"] if d["severity"] == "error"]
            codes = [d["code"] for d in errors] or [d["code"] for d in result["diagnostics"]]
            row = {
                "seed": seed.name, "language": seed.language, "mistake": mutant.mistake,
                "expectedState": mutant.state, "state": result["state"], "codes": codes,
                "detected": result["state"] != "SUCCEEDED",
                "stateRight": result["state"] == mutant.state,
                "diagnosed": bool(set(codes) & mutant.codes),
                "firstRight": bool(codes) and codes[0] in mutant.codes,
                "runMs": round(run_ms),
            }
            if args.fix and row["detected"]:
                row.update(try_fix(http, seed, result, expected_output[seed.name], args.ai_interval))
            rows.append(row)
            mark = "ok " if row["diagnosed"] else "MISS"
            extra = f"  fix: {row.get('verdict', '-')}, correct: {row.get('correct', '-')}" if args.fix else ""
            print(f"[{mark}] {seed.name:12} {mutant.mistake:22} {result['state']:14} {', '.join(codes[:2]) or '-'}{extra}")

    summary = summarize(rows, args.fix)
    print("\n" + "\n".join(f"  {key}: {value}" for key, value in summary.items()))
    if args.json:
        with open(args.json, "w", encoding="utf-8") as out:
            json.dump({"summary": summary, "mutants": rows}, out, indent=1)
    return 0


def try_fix(http: httpx.Client, seed: Seed, broken: dict, expected: str, interval: float) -> dict:
    time.sleep(interval)
    started = time.perf_counter()
    try:
        fix = post(http, "/api/v1/assistant/fix", {"executionId": broken["id"], "sourceHash": broken["sourceHash"],
                                                    "evidence": broken.get("evidence")})
    except httpx.HTTPError as exc:
        return {"verdict": "no_fix", "fixed": False, "correct": False, "fixError": str(exc)[:200]}
    fix_ms = (time.perf_counter() - started) * 1000
    patched = run(http, seed.language, fix["patchedSource"], seed.stdin)
    verdict = post(http, "/api/v1/assistant/verify", {"fixId": fix["fixId"], "executionId": patched["id"],
                                                       "fixToken": fix.get("fixToken"), "evidence": patched.get("evidence")})
    correct = bool(verdict["verified"]) and normalized(stdout_of(patched)) == normalized(expected)
    changed = sum(e["endLine"] - e["startLine"] + 1 for e in fix["edits"])
    return {"verdict": verdict["verdict"], "fixed": bool(verdict["verified"]), "correct": correct,
            "confidence": fix["confidence"], "linesChanged": changed, "fixMs": round(fix_ms), "provider": fix["model"]}


def summarize(rows: list[dict], with_fix: bool) -> dict:
    n = len(rows)

    def pct(k: int, of: int) -> str:
        return f"{k}/{of} ({(100 * k / of):.0f}%)" if of else "0/0"

    summary = {
        "mutants": n,
        "detected (a problem was reported)": pct(sum(r["detected"] for r in rows), n),
        "right outcome (compile vs runtime error)": pct(sum(r["stateRight"] for r in rows), n),
        "diagnosed (expected code reported)": pct(sum(r["diagnosed"] for r in rows), n),
        "diagnosed first (expected code is the first error)": pct(sum(r["firstRight"] for r in rows), n),
        "median run ms": round(statistics.median([r["runMs"] for r in rows])) if rows else None,
    }
    if with_fix:
        tried = [r for r in rows if "verdict" in r]
        summary.update({
            "fix suggested": pct(sum(r["verdict"] != "no_fix" for r in tried), len(tried)),
            "fixed (verified by a real run)": pct(sum(r["fixed"] for r in tried), len(tried)),
            "correct (fixed and same output as the original)": pct(sum(r["correct"] for r in tried), len(tried)),
            "median lines changed": statistics.median([r["linesChanged"] for r in tried if "linesChanged" in r] or [0]),
            "median fix ms": round(statistics.median([r["fixMs"] for r in tried if "fixMs" in r] or [0])),
            "model": sorted({r.get("provider", "") for r in tried if r.get("provider")}),
        })
    return summary


if __name__ == "__main__":
    sys.exit(main())

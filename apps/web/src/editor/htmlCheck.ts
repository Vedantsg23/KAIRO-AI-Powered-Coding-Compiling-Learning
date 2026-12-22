/**
 * HTML checking while you type. Monaco checks CSS and TypeScript itself but
 * not HTML, so KAIRO runs html-validate (an open-source HTML5 validator,
 * loaded only when an HTML file is open) on the page and shows its findings
 * as editor markers with the owner "html". From there they reach the
 * Problems panel and Saarthi like every other checker's findings, including
 * Saarthi's "Fix" button.
 *
 * The rules are html-validate's recommended set, tuned for beginners: style
 * rules are off (quote style, letter case, self-closing tags, implicitly
 * closed <li>/<p>, which is valid HTML), accessibility hints are warnings,
 * and mistakes that change what the browser builds (unclosed or stray tags,
 * duplicate ids, unknown elements, invalid attribute values) are errors.
 * Follow-on reports caused by one unclosed tag are dropped.
 */
import type * as Monaco from "monaco-editor/editor/editor.api";

export interface HtmlProblem {
  severity: "error" | "warning";
  message: string;
  rule: string;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
}

/** What html-validate reports for one problem (the fields KAIRO uses). */
export interface HtmlValidateMessage {
  ruleId: string;
  severity: number;
  message: string;
  line: number;
  column: number;
  size: number;
}

const OFF = [
  "attr-case", "attr-quotes", "attribute-boolean-style", "attribute-empty-style", "doctype-style", "element-case",
  "no-implicit-close", "no-inline-style", "no-self-closing", "no-trailing-whitespace", "no-utf8-bom", "void-style",
  "prefer-native-element", "prefer-button", "prefer-tbody", "no-redundant-role", "no-redundant-for",
  "no-redundant-aria-label", "no-implicit-button-type", "no-implicit-input-type", "script-type", "long-title",
  "tel-non-breaking", "unique-landmark", "meta-refresh", "no-conditional-comment", "no-unused-disable",
  "presentation-role-style", "hidden-focusable", "svg-focusable", "no-autoplay", "multiple-labeled-controls",
  "deprecated-rule",
];
const WARN = [
  "element-required-attributes", "wcag/h30", "wcag/h32", "wcag/h36", "wcag/h37", "wcag/h63", "wcag/h67", "wcag/h71",
  "area-alt", "aria-allowed-attr", "aria-hidden-body", "aria-label-misuse", "no-abstract-role", "no-deprecated-aria-attr",
  "deprecated", "no-deprecated-attr", "doctype-html", "empty-heading", "empty-title", "text-content", "form-dup-name",
  "input-attributes", "valid-autocomplete", "autocomplete-password", "no-raw-characters", "no-dup-class",
  "element-permitted-occurrences", "element-permitted-order", "element-required-content", "no-multiple-main",
  "valid-for", "valid-table-headers", "dialog-name", "map-dup-name", "map-id-name", "valid-id", "attribute-misuse",
];

/** The beginner rule set (exported for the tests). */
export function htmlRules(): Record<string, "off" | "warn" | "error"> {
  const rules: Record<string, "off" | "warn" | "error"> = {};
  for (const rule of OFF) rules[rule] = "off";
  for (const rule of WARN) rules[rule] = "warn";
  return rules;
}

const MAX_PROBLEMS = 15;

/**
 * html-validate's messages as problems: one unclosed tag makes everything after it "not
 * permitted" inside it, so content-model reports after the first unclosed or stray tag are
 * dropped; at most 15 problems, errors first.
 */
export function htmlProblems(messages: HtmlValidateMessage[]): HtmlProblem[] {
  const firstCloseError = messages
    .filter((m) => m.ruleId === "close-order")
    .reduce((line, m) => Math.min(line, m.line), Number.POSITIVE_INFINITY);
  const kept = messages.filter(
    (m) => !(m.line > firstCloseError && (m.ruleId === "element-permitted-content" || m.ruleId === "element-permitted-parent")),
  );
  const problems = kept.map<HtmlProblem>((m) => ({
    severity: m.severity >= 2 ? "error" : "warning",
    message: m.message,
    rule: m.ruleId,
    line: Math.max(1, m.line),
    column: Math.max(1, m.column),
    endLine: Math.max(1, m.line),
    endColumn: Math.max(1, m.column) + Math.max(1, m.size || 1),
  }));
  problems.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "error" ? -1 : 1) || a.line - b.line || a.column - b.column);
  return problems.slice(0, MAX_PROBLEMS).sort((a, b) => a.line - b.line || a.column - b.column);
}

type Validate = (source: string) => Promise<HtmlProblem[]>;
let validator: Promise<Validate> | null = null;

/** html-validate, loaded on first use (it is only needed for HTML files). */
export function loadHtmlValidator(): Promise<Validate> {
  validator ??= import("html-validate/browser").then(({ HtmlValidate, StaticConfigLoader }) => {
    const loader = new StaticConfigLoader({ extends: ["html-validate:recommended"], elements: ["html5"], rules: htmlRules() });
    const hv = new HtmlValidate(loader);
    return async (source: string) => {
      const report = await hv.validateString(source, "index.html");
      const messages = report.results.flatMap((r) => r.messages) as HtmlValidateMessage[];
      return htmlProblems(messages);
    };
  });
  return validator;
}

const OWNER = "html";
const DELAY_MS = 400;

/**
 * Keep the editor's HTML markers up to date: re-check the model a moment after each edit, and
 * when another file (model) is shown. Other languages' models are left alone.
 */
export function attachHtmlCheck(monaco: typeof Monaco, editor: Monaco.editor.IStandaloneCodeEditor): Monaco.IDisposable {
  let timer: number | undefined;
  let version = 0;
  const check = () => {
    window.clearTimeout(timer);
    const model = editor.getModel();
    if (!model || model.getLanguageId() !== "html") return;
    timer = window.setTimeout(() => {
      const mine = ++version;
      const text = model.getValue();
      void loadHtmlValidator()
        .then((validate) => validate(text))
        .then((problems) => {
          if (mine !== version || model.isDisposed() || model.getValue() !== text) return;
          monaco.editor.setModelMarkers(
            model,
            OWNER,
            problems.map((p) => ({
              severity: p.severity === "error" ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning,
              message: p.message,
              code: p.rule,
              source: "HTML checker",
              startLineNumber: p.line,
              startColumn: p.column,
              endLineNumber: p.endLine,
              endColumn: p.endColumn,
            })),
          );
        })
        .catch(() => {
          // The checker could not load (offline, old browser): the page still previews; no markers.
        });
    }, DELAY_MS);
  };
  const subs = [editor.onDidChangeModelContent(check), editor.onDidChangeModel(check), editor.onDidChangeModelLanguage(check)];
  check();
  return {
    dispose() {
      window.clearTimeout(timer);
      for (const sub of subs) sub.dispose();
    },
  };
}

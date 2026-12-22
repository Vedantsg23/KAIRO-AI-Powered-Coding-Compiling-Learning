import { ArrowRight, BookOpenCheck, Crosshair, ShieldCheck, Trophy } from "lucide-react";
import { VERIFIED_LANGUAGES } from "../layout/LanguagePicker";
import { SaarthiMark } from "../layout/Logo";
import { SaarthiMascot } from "../mascot/SaarthiMascot";
import { Dialog, Roll } from "../ui/primitives";

const FEATURES = [
  {
    icon: <ShieldCheck size={16} />,
    title: "Real compilers, safe sandbox",
    body: `${VERIFIED_LANGUAGES.length} languages, from C, Java and Python to Haskell, Assembly, Verilog, Lex and Prolog, run with their real toolchains in a fresh container: no network, strict time and memory limits. HTML, CSS and React get a live preview.`,
  },
  {
    icon: <Crosshair size={16} />,
    title: "Diagnostics pinned to the line",
    body: "Compile errors, warnings and crashes are underlined in the editor, each with a plain-language note. The live analyzer flags syntax slips while you type, names the concept you are on, and offers quick fixes.",
  },
  {
    icon: <SaarthiMark size={18} />,
    title: "Saarthi, your AI guide",
    body: "Explains an error using your run's real evidence, suggests a small fix you approve, then re-runs the code to check that it worked.",
  },
  {
    icon: <Trophy size={16} />,
    title: "Progress you can see",
    body: "Every language you run lights up your language matrix. Earn badges, level up and keep your daily streak alive.",
  },
];

/** The first screen in the workspace for a new student, in the entry page's editorial style. */
export function WelcomeDialog({
  open,
  name,
  onClose,
  onTour,
  onExamples,
}: {
  open: boolean;
  name: string;
  onClose(): void;
  onTour(): void;
  onExamples(): void;
}) {
  return (
    <Dialog open={open} onClose={onClose} labelledBy="welcome-title" width="max-w-2xl">
      <div className="cd-scroll overflow-y-auto">
        <div className="relative isolate overflow-hidden px-6 pb-7 pt-6 sm:px-9 sm:pt-8">
          <div className="k-hero-glow" aria-hidden />
          {/* Clear of the dialog's close button. */}
          <div className="k-sechead mr-8">
            <p>
              <span className="k-sechead-index">(01)</span>Welcome
            </p>
            <p className="k-sechead-meta">System ready · {VERIFIED_LANGUAGES.length} languages</p>
          </div>
          <div className="mt-6 flex items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-brand-fg" data-testid="welcome-greeting">
                Namaste, {name}!
              </p>
              <h2 id="welcome-title" className="mt-1 text-[clamp(2.1rem,6vw,3.3rem)] font-medium leading-[0.95] tracking-[-0.045em] text-fg">
                Welcome to KAIRO
              </h2>
              <p className="mt-4 max-w-md text-sm leading-relaxed text-muted">
                I'm Saarthi, your AI guide. Write code, press Run, and watch it go through the build pipeline. I'll help you see exactly why it works,{" "}
                <span className="text-faint">or why it doesn't.</span>
              </p>
            </div>
            <div className="shrink-0 max-sm:hidden">
              <SaarthiMascot size={104} mood="wave" label="Saarthi waving" />
            </div>
          </div>
        </div>
        <ol className="border-t border-line px-6 sm:px-9">
          {FEATURES.map(({ icon, title, body }, i) => (
            <li
              key={title}
              className="grid animate-slide-up grid-cols-[2.4rem_minmax(0,1fr)] gap-3 border-b border-line py-4 last:border-b-0 sm:gap-5"
              style={{ animationDelay: `${120 + i * 90}ms` }}
            >
              <span className="text-[1.55rem] font-medium leading-none tracking-[-0.05em] text-faint" aria-hidden>
                {String(i + 1).padStart(2, "0")}
              </span>
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-[15px] font-semibold text-fg">
                  <span className="text-brand-fg" aria-hidden>
                    {icon}
                  </span>
                  {title}
                </p>
                <p className="mt-1 text-[13px] leading-relaxed text-muted">{body}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-6 py-5 sm:px-9">
          <button type="button" onClick={onClose} className="k-pill k-pill-ghost k-pill-plain !h-10 !text-[13.5px]" data-testid="welcome-start">
            Start coding
          </button>
          <button type="button" onClick={onExamples} className="k-pill k-pill-ghost k-pill-plain !h-10 !gap-2 !text-[13.5px]">
            <BookOpenCheck size={15} /> Browse examples
          </button>
          <button type="button" onClick={onTour} className="k-pill k-pill-brand !h-10 !pl-4 !text-[13.5px]" data-testid="welcome-tour" data-autofocus>
            <span className="k-pill-dot" />
            <Roll text="Take the 1-minute tour" />
            <span className="k-pill-go !h-7 !w-7">
              <ArrowRight size={14} />
            </span>
          </button>
        </div>
      </div>
    </Dialog>
  );
}

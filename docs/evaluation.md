# Evaluation

Three questions, and how to answer each with this repository: does KAIRO name the mistake correctly, does Saarthi
fix it (and is the fixed program right), and does it help students in a real class.

## 1. Diagnosis and fix accuracy: the mutation corpus

`scripts/eval_saarthi.py` takes correct seed programs in C, Python and Java with known output and gives each one
typical beginner mistake (a *mutant*): a missing semicolon or colon, a misspelt name, an unclosed string or bracket,
a stray indent, a wrong type, text plus a number. The accepted diagnostic codes for every mutant are written in the
script before anything runs. For each mutant it asks the running KAIRO, through the public API:

| Measure | Question | Needs AI |
|---|---|---|
| Detected | Did the run report a problem at all? | no |
| Right outcome | Compile error versus runtime error, as it should be? | no |
| Diagnosed | Is an accepted code among the reported errors? Is it the first one? | no |
| Fixed | Saarthi's patch, run again: does `/assistant/verify` confirm it now runs cleanly? | yes |
| Correct | Is the fixed program's output the same as the original's (the Tests tab's rules)? | yes |

```bash
python scripts/eval_saarthi.py --url http://localhost:8080                       # detection and diagnosis
python scripts/eval_saarthi.py --url http://localhost:8080 --fix --json eval.json  # plus Saarthi's fixes
```

`--fix` uses the server's AI quota (one fix request per mutant, spaced by `--ai-interval`, default 7 seconds, to stay
inside the per-minute limit).

### Results so far (16 December 2026)

Docker runners on a Linux VM, GCC 13, Python 3.12 and Java 21 sandbox images, 21 mutants:

| Measure | Result |
|---|---|
| Detected | 21 of 21 |
| Right outcome (compile or runtime error) | 21 of 21 |
| Diagnosed (accepted code reported) | 21 of 21 |
| Diagnosed first (accepted code is the first error) | 21 of 21 |
| Median time per run | about 0.3 s |
| Fixed / Correct with Saarthi | **not measured yet**: needs the real AI (see below) |

Read these numbers for what they are: a small hand-made corpus of common mistakes, all in three languages, so it
shows that the normalizer names these mistakes correctly, not that every mistake in every language is named
correctly. One mutant of the first draft (a deeper indent of a one-line block) turned out to be valid Python; KAIRO
ran it correctly, and it was replaced by a real indentation error before the results above.

The fix pipeline itself (fix request, patched run, verify, output comparison) was checked end to end with the canned
test provider (`scripts/mock_llm.py`), which knows only one fix; its numbers say nothing about Saarthi. To measure
Saarthi, run the `--fix` command against a KAIRO that uses the real model (Gemini on the live site, or your own key),
then record the *fixed* and *correct* rates here with the date, the model name the script prints and the corpus size.
Worth adding next: more mutants per language (logic errors that compile, where only the Tests tab can tell), and the
other 31 languages.

## 2. Many students at once

See [scaling.md](scaling.md): `scripts/loadtest.py` and the measured results for 1, 20 and 50 simultaneous students.

## 3. Classroom study

A study needs real students, consent and a few lab hours, so it cannot be run from the code alone. This is a
ready-to-use plan; record the real results here once it has been done.

**Question.** Do beginners find and fix compiler errors faster, and understand them better, with KAIRO (diagnosis,
explanation, verified fix, tests) than with a plain compiler?

**Participants.** 20 to 40 first-year students who know basic C or Python. Taking part is voluntary and has no
effect on marks; anyone may stop at any time. Ask the guide whether the college needs ethics approval.

**Design.** Within-subjects with counterbalancing: every student solves two comparable task sets (A and B), one with
a plain compiler (an online compiler or the terminal) and one with KAIRO. Half do A with KAIRO first, half B with
KAIRO first, so practice and task difficulty even out.

**Tasks.** Each set has 4 short programs with one mistake each, matched across sets (for example missing
semicolon, undeclared variable, wrong output in a loop, missing colon in Python). `scripts/eval_saarthi.py` holds
suitable seeds; give each task a Tests file (Tests tab, "Save as file") so "done" means the output is right.

**Procedure (about 50 minutes).**

1. Consent form and 3-minute introduction (5 min).
2. Pre-test: 5 questions on reading error messages (5 min).
3. Set 1 with tool 1, 15 minutes at most (15 min).
4. Set 2 with tool 2, 15 minutes at most (15 min).
5. Post-test (the same kind of questions, new examples), the System Usability Scale for KAIRO and three open
   questions (10 min).

**What to record per task.** Time until the tests pass (or the limit), number of runs, whether it was solved, and
for KAIRO which help was used (Explain, Fix, Ask). The browser keeps run history for signed-in accounts; otherwise an
observer notes it on a sheet. Never record names with the data: use participant numbers.

**Analysis.** Paired comparison of time to solve and tasks solved (Wilcoxon signed-rank test, as the sample is
small), pre/post-test gain, the SUS score (0 to 100; about 68 is average), and the open answers grouped by theme.
Report the numbers, the test used and the p-values, including results that favour the plain compiler.

**System Usability Scale** (Brooke, 1996; free to use with attribution). Each statement on a 1 (strongly disagree)
to 5 (strongly agree) scale:

1. I think that I would like to use this system frequently.
2. I found the system unnecessarily complex.
3. I thought the system was easy to use.
4. I think that I would need the support of a technical person to be able to use this system.
5. I found the various functions in this system were well integrated.
6. I thought there was too much inconsistency in this system.
7. I would imagine that most people would learn to use this system very quickly.
8. I found the system very cumbersome to use.
9. I felt very confident using the system.
10. I needed to learn a lot of things before I could get going with this system.

Score: for odd items subtract 1 from the answer, for even items subtract the answer from 5, add everything and
multiply by 2.5.

**Open questions.** What helped you most? What confused you? Would you use KAIRO for your next assignment, and why?

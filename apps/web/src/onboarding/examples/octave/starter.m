% Welcome to GNU Octave! Press Run (Ctrl+Enter) to run this script.
marks = [72 88 95 64 81];

printf("Total: %d\n", sum(marks));
printf("Average: %.1f\n", mean(marks));
printf("Highest: %d, lowest: %d\n", max(marks), min(marks));
passed = marks(marks >= 70)

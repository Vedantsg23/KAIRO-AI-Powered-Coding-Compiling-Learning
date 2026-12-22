# Welcome to AWK! Press Run (Ctrl+Enter). AWK reads the Input tab line by line;
# this program expects "name,mark" lines, for example:  asha,72
BEGIN { FS = "," }
{
  total += $2
  count++
  if ($2 >= 70) passed = passed " " $1
}
END {
  if (count == 0) {
    print "Type some lines like  asha,72  in the Input tab, then press Run again."
    exit
  }
  printf "Total: %d\n", total
  printf "Average: %.1f\n", total / count
  print "Passed:" passed
}

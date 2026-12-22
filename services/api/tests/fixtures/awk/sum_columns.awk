# Sums the second column, line by line
BEGIN { FS = "," }
NR > 1 { total += $2; rows++ }
END { printf "rows=%d total=%d average=%.1f\n", rows, total, total / rows }

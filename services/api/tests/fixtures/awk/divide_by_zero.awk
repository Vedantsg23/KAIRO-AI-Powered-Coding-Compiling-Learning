{
  total += $1
  count++
}
END {
  print "average:", total / count
}

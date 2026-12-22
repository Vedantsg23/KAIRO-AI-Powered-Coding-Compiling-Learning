# Welcome to Crystal! Press Run (Ctrl+Enter) to compile and run this program.
marks = [72, 88, 95, 64, 81]

total = marks.sum
average = total / marks.size

puts "Total: #{total}"
puts "Average: #{average.round(1)}"
puts "Passed: #{marks.select { |m| m >= 70 }}"

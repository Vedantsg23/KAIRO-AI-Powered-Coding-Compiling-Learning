// Welcome to F#! Press Run (Ctrl+Enter) to compile and run this program.
// Top-level code runs from the first line.
let marks = [ 72; 88; 95; 64; 81 ]

let total = List.sum marks
let average = float total / float (List.length marks)

printfn "Total: %d" total
printfn "Average: %.1f" average
printfn "Passed: %A" (List.filter (fun m -> m >= 70) marks)

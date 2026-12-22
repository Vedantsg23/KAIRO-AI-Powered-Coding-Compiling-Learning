(* Welcome to Standard ML (Poly/ML)! Press Run (Ctrl+Enter) to run this program. *)
val marks = [72, 88, 95, 64, 81]

val total = List.foldl (op +) 0 marks
val average = Real.fromInt total / Real.fromInt (length marks)

val () = print ("Total: " ^ Int.toString total ^ "\n")
val () = print ("Average: " ^ Real.fmt (StringCvt.FIX (SOME 1)) average ^ "\n")
val passed = List.filter (fn m => m >= 70) marks
val () = print ("Passed: " ^ Int.toString (length passed) ^ " students\n")

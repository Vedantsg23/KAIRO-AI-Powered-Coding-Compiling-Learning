(* Welcome to OCaml! Press Run (Ctrl+Enter) to compile and run this program. *)
let marks = [72; 88; 95; 64; 81]

let total = List.fold_left ( + ) 0 marks
let average = float_of_int total /. float_of_int (List.length marks)

let () =
  Printf.printf "Total: %d\n" total;
  Printf.printf "Average: %.1f\n" average;
  List.iter (fun m -> if m >= 70 then Printf.printf "Passed: %d\n" m) marks

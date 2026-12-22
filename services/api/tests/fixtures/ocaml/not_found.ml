let find_age name =
  List.assoc name [("asha", 21); ("ravi", 23)]

let () =
  print_endline "start";
  print_int (find_age "meena")

val name =
  case TextIO.inputLine TextIO.stdIn of
      SOME line => String.substring (line, 0, String.size line - 1)
    | NONE => ""

val () = print ("Hello, " ^ name ^ "!\n")

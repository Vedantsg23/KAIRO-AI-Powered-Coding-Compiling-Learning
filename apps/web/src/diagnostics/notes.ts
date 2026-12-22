import type { Category } from "../api/types";

/**
 * Short, plain-language notes keyed by diagnostic code.
 *
 * These are fixed reference texts written for beginners, NOT AI output; the
 * UI labels them "Quick note". Explanations for the student's own code come
 * from Saarthi and are always marked as AI.
 *
 * Lookup order: the exact code (C and the shared RUNTIME_/LIMIT_ codes),
 * then a language-neutral note chosen by the code's ending (every language
 * uses the same endings, e.g. PY_NAME_ERROR and JS_NOT_DEFINED are both
 * "name not defined"), then a note for the category.
 */
export interface Note {
  title: string;
  meaning: string;
  tip: string;
  concept: string;
}

export const NOTES: Record<string, Note> = {
  C_MISSING_SEMICOLON: {
    title: "Missing semicolon",
    meaning:
      "Most C statements end with ';'. When one is missing, the compiler only notices at the next token, so the error often points at the line after the real mistake.",
    tip: "Add ';' at the end of the statement before the highlighted token, usually the end of the previous line.",
    concept: "Statements and semicolons",
  },
  C_UNDECLARED_IDENTIFIER: {
    title: "Name not declared",
    meaning:
      "You used a name the compiler has not seen declared in this part of the program. Common causes are a typo, using a variable before declaring it, or declaring it inside a different { } block.",
    tip: "Check the spelling (GCC often suggests the name you meant) or declare the variable before its first use.",
    concept: "Variables and scope",
  },
  C_IMPLICIT_FUNCTION_DECLARATION: {
    title: "Function used without a declaration",
    meaning:
      "You called a function the compiler has not seen declared. For library functions such as printf or strlen this almost always means a missing #include.",
    tip: "Add the header the compiler suggests (for example #include <stdio.h> for printf) or declare your own function above main.",
    concept: "Headers and declarations",
  },
  C_UNKNOWN_TYPE_NAME: {
    title: "Unknown type",
    meaning: "The compiler does not recognise this type name. It may be misspelled, or it is defined in a header you did not include.",
    tip: "Check the spelling (int, char, double, ...) and include the header that defines it, e.g. <stdbool.h> for bool.",
    concept: "Data types",
  },
  C_REDEFINITION: {
    title: "Name defined twice",
    meaning: "The same name is declared or defined more than once in the same scope.",
    tip: "Rename one of them, or remove the duplicate definition.",
    concept: "Variables and scope",
  },
  C_MISSING_HEADER: {
    title: "Header file not found",
    meaning: "The file named in #include does not exist in the sandbox. It is often a typo in the header name.",
    tip: "Check the spelling: <stdio.h>, <stdlib.h>, <string.h>, <math.h> ...",
    concept: "Preprocessor and headers",
  },
  C_UNDEFINED_REFERENCE: {
    title: "Function declared but never defined",
    meaning:
      "The program compiled, but the linker could not find the body of a function you call. A declaration (prototype) tells the compiler a function exists; a definition provides its code.",
    tip: "Write the function's definition (with a body { ... }) or fix the spelling of its name.",
    concept: "Functions: declaration vs definition",
  },
  C_UNEXPECTED_END_OF_INPUT: {
    title: "The file ended too early",
    meaning: "The compiler reached the end of the file while a block was still open. Usually a closing brace } is missing.",
    tip: "Count your { and } braces; editors highlight matching pairs when you place the cursor next to one.",
    concept: "Blocks and braces",
  },
  C_EXPECTED_TOKEN: {
    title: "Something is missing here",
    meaning: "The compiler expected a different symbol at this point, e.g. a bracket, a parenthesis or an expression.",
    tip: "Look at the highlighted spot and the line before it for an unclosed ( or [, a missing operator, or a stray keyword.",
    concept: "Syntax",
  },
  C_STRAY_CHARACTER: {
    title: "Character that is not valid C",
    meaning: "The code contains a character C does not allow here. Code copied from documents often brings smart quotes or invisible characters.",
    tip: "Delete the character and retype it; use straight quotes \" and '.",
    concept: "Syntax",
  },
  C_UNTERMINATED_LITERAL: {
    title: "String or character not closed",
    meaning: "A string or character literal starts with a quote but never ends, so everything after it looks like part of the text.",
    tip: "Add the closing \" or ' on the same line.",
    concept: "Strings and characters",
  },
  C_WRONG_ARGUMENT_COUNT: {
    title: "Wrong number of arguments",
    meaning: "The call passes a different number of values than the function's parameter list expects.",
    tip: "Compare the call with the function's declaration (the note points to it) and pass one value per parameter.",
    concept: "Functions and parameters",
  },
  C_FORMAT_MISMATCH: {
    title: "printf/scanf format does not match",
    meaning: "A format specifier does not match the type of the value passed: %d expects an int, %f a double, %c a char, %s a string (char *).",
    tip: "Change the specifier or the argument so that they agree. With scanf, remember & before non-array variables.",
    concept: "Formatted input and output",
  },
  C_POINTER_INTEGER_CONVERSION: {
    title: "Pointer and integer mixed up",
    meaning: "A pointer is used where a number is expected, or the other way round. Assigning a string to an int is a common example.",
    tip: "Check the variable's type: text needs char * or a char array; numbers need int, double, ...",
    concept: "Pointers and data types",
  },
  C_TYPE_MISMATCH: {
    title: "Types do not fit together",
    meaning: "A value of one type is used where a different, incompatible type is required.",
    tip: "Check the types of both sides of the assignment or operation, and the types a function expects.",
    concept: "Data types",
  },
  C_RETURN_MISMATCH: {
    title: "Return value does not match the function",
    meaning: "A function returns a value although it is declared void, or returns nothing although it promises a value.",
    tip: "Make the return statements match the return type in the function's header.",
    concept: "Functions and return values",
  },
  C_MISSING_RETURN: {
    title: "A path ends without returning a value",
    meaning: "The function promises to return a value, but on some path it reaches the closing brace without a return.",
    tip: "Add a return statement for every possible path, including after if/else blocks.",
    concept: "Functions and return values",
  },
  C_UNINITIALIZED_VARIABLE: {
    title: "Variable used before it has a value",
    meaning: "The variable is read before anything was stored in it, so it holds whatever happened to be in memory.",
    tip: "Give the variable a starting value when you declare it, e.g. int total = 0;",
    concept: "Variables and initialisation",
  },
  C_ASSIGNMENT_IN_CONDITION: {
    title: "= used where == was probably meant",
    meaning: "x = 5 stores 5 in x; x == 5 compares. Inside an if or while condition, a single = is almost always a mistake.",
    tip: "Use == to compare. If you really meant to assign, wrap it in extra parentheses.",
    concept: "Operators: assignment vs comparison",
  },
  C_UNUSED: {
    title: "Declared but never used",
    meaning: "Something is declared but never used. It is harmless, but it often means a typo or unfinished code.",
    tip: "Remove it, or check whether you meant to use it somewhere.",
    concept: "Clean code",
  },
  C_ARRAY_BOUNDS: {
    title: "Array index out of range",
    meaning: "An index outside the array is used. An array of size n has valid indexes 0 to n-1.",
    tip: "Check loop bounds: for (i = 0; i < n; i++), not i <= n.",
    concept: "Arrays",
  },
  C_ASSERTION_FAILED: {
    title: "An assertion failed",
    meaning: "assert(condition) stops the program when the condition is false. The message shows the condition and the line of the assert.",
    tip: "Find out why the condition is false at that point: print the values involved just before the assert.",
    concept: "Debugging with assertions",
  },
  C_HEAP_CORRUPTION: {
    title: "Heap memory misused",
    meaning: "The C library detected misuse of malloc'd memory, such as freeing the same pointer twice or writing past the end of a block.",
    tip: "Free each pointer exactly once and set it to NULL afterwards; allocate enough bytes for what you store.",
    concept: "Dynamic memory (malloc/free)",
  },
  C_STACK_BUFFER_OVERFLOW: {
    title: "Wrote past the end of a local array",
    meaning: "The program wrote more data into a local array than it can hold, e.g. strcpy of a long string into a small buffer.",
    tip: "Make the buffer larger or use bounded functions such as snprintf and strncpy.",
    concept: "Arrays and strings",
  },
  RUNTIME_SEGMENTATION_FAULT: {
    title: "Segmentation fault",
    meaning:
      "The program touched memory it is not allowed to use. Typical causes: using a NULL or uninitialised pointer, an array index out of range, scanf without &, or recursion that never stops.",
    tip: "Check pointers before using them and array indexes against the array size. Print values before the crash to narrow it down.",
    concept: "Pointers and memory",
  },
  RUNTIME_ARITHMETIC_ERROR: {
    title: "Arithmetic error",
    meaning: "The processor refused a calculation, almost always an integer division or % by zero.",
    tip: "Check the divisor before dividing, especially when it comes from input.",
    concept: "Arithmetic and input validation",
  },
  RUNTIME_ABORTED: {
    title: "The program aborted itself",
    meaning: "abort() was called, directly or by the C library after it detected a serious problem.",
    tip: "Read the program's error output above; it usually says why.",
    concept: "Runtime errors",
  },
  RUNTIME_NONZERO_EXIT: {
    title: "Exited with an error status",
    meaning: "main returned (or exit was called with) a value other than 0. By convention 0 means success and anything else means failure.",
    tip: "If this is intended, ignore it; otherwise make main end with return 0;",
    concept: "Program exit status",
  },
  RUNTIME_KILLED: {
    title: "Forcibly stopped",
    meaning: "The sandbox stopped the program, usually because it exceeded a resource limit.",
    tip: "Look for loops or allocations that never end.",
    concept: "Resource limits",
  },
  LIMIT_TIMEOUT: {
    title: "Time limit reached",
    meaning: "The program ran longer than allowed. Usually a loop never ends, or the program waits for input that was never given.",
    tip: "Check that each loop's condition eventually becomes false, and put any input the program reads in the Input tab.",
    concept: "Loops and termination",
  },
  LIMIT_MEMORY: {
    title: "Memory limit reached",
    meaning: "The program (or the compiler) used more memory than the sandbox allows.",
    tip: "Look for allocations inside loops that are never freed, huge arrays, or recursion that never stops.",
    concept: "Memory usage",
  },
  LIMIT_OUTPUT: {
    title: "Too much output",
    meaning: "The program printed more than the output limit, usually a print inside a loop that never ends.",
    tip: "Check the loop around your printf calls.",
    concept: "Loops and termination",
  },
  LIMIT_FILE_SIZE: {
    title: "File too large",
    meaning: "The program tried to write a file bigger than the sandbox allows.",
    tip: "Write less data, or print the results instead.",
    concept: "Resource limits",
  },
  TOOLCHAIN_RESOURCE_LIMIT: {
    title: "The compiler hit a sandbox limit",
    meaning: "Compiling this file needed more memory or disk than allowed, e.g. because of a gigantic initialised array.",
    tip: "Reduce array sizes, or allocate large arrays with malloc at run time.",
    concept: "Resource limits",
  },
  UNPARSED: {
    title: "Output the platform could not interpret",
    meaning: "The toolchain printed something this adapter does not recognise yet. Nothing was thrown away: the raw text is in the Compiler log.",
    tip: "Read the raw output; if you see this often, the language adapter needs a new grammar rule.",
    concept: "About the platform",
  },

  // ----- notes for codes that the shared endings below would misread or not cover
  HS_UNDEFINED: {
    title: "undefined was evaluated",
    meaning: "The program reached `undefined`, a placeholder that stops the program when its value is needed.",
    tip: "Replace `undefined` with the real expression for that case.",
    concept: "Placeholders and partial code",
  },
  HS_EMPTY_LIST: {
    title: "Empty list",
    meaning: "head, tail, maximum and similar functions need at least one element; the list here was empty.",
    tip: "Match the empty case first (case xs of [] -> ...; (x:_) -> ...) or check with null xs.",
    concept: "Lists and pattern matching",
  },
  HS_NON_EXHAUSTIVE_PATTERNS: {
    title: "No pattern matched",
    meaning: "The function's equations (or a case) have no pattern for the value it received.",
    tip: "Add an equation for the missing case, often a catch-all `_` at the end.",
    concept: "Pattern matching",
  },
  HS_NO_INSTANCE: {
    title: "No instance (type class)",
    meaning: "An operation is used on a type that does not support it, e.g. + on a String (No instance for Num String).",
    tip: "Convert the value first (read, show, fromIntegral) or use the right operator (++ joins strings).",
    concept: "Types and type classes",
  },
  HS_INDENTATION: {
    title: "Indentation or do block",
    meaning: "Haskell uses indentation to group the lines of a do block, let and where; the last line of a do block must be an action.",
    tip: "Line up the statements of the block in the same column and end it with an expression.",
    concept: "Layout and indentation",
  },
  HS_NO_MAIN: { title: "No main", meaning: "A Haskell program starts at `main :: IO ()`, which is missing.", tip: "Add `main :: IO ()` and `main = do ...`.", concept: "Program structure" },
  HS_READ_NO_PARSE: {
    title: "read could not parse the text",
    meaning: "read turned text into a value, but the text did not look like that type (e.g. \"abc\" as an Int).",
    tip: "Check the input in the Input tab, and annotate the type: read line :: Int.",
    concept: "Input and conversion",
  },
  ML_NOT_FOUND: {
    title: "Not_found",
    meaning: "A lookup (List.assoc, Hashtbl.find, String.index ...) found no matching element and raised Not_found.",
    tip: "Use the _opt version (List.assoc_opt, Hashtbl.find_opt) and match on None, or handle Not_found with try ... with.",
    concept: "Exceptions and option",
  },
  ML_UNIT_EXPECTED: {
    title: "A value is thrown away",
    meaning: "In a sequence (a; b) every part except the last must have type unit; this one produces a value.",
    tip: "Use the value, or wrap it in ignore (...) if you really do not need it.",
    concept: "Expressions and sequencing",
  },
  ML_NOT_A_FUNCTION: { title: "Not a function", meaning: "A value is applied to arguments as if it were a function.", tip: "Check for a missing operator or semicolon between two expressions.", concept: "Functions" },
  ML_BAD_ARGUMENT: {
    title: "A library function failed",
    meaning: "A function such as List.hd, int_of_string or List.nth was given a value it cannot handle (an empty list, text that is not a number ...).",
    tip: "Check the value before the call, or use the _opt version and match on None.",
    concept: "Exceptions and option",
  },
  SML_OPTION_NONE: { title: "valOf NONE", meaning: "valOf (or Option.valOf) was applied to NONE, an empty option.", tip: "Match on SOME x / NONE instead of using valOf.", concept: "Options" },
  SML_COMPILER_ERROR: { title: "Compiler message", meaning: "Poly/ML could not compile this declaration.", tip: "Read the message and look at the reported line; the error often concerns the line just before.", concept: "Syntax and types" },
  RKT_MISSING_LANG: {
    title: "#lang line",
    meaning: "A Racket program starts with a #lang line that names its language, usually `#lang racket`.",
    tip: "Put `#lang racket` on the first line.",
    concept: "Program structure",
  },
  RKT_CONTRACT_VIOLATION: {
    title: "Contract violation",
    meaning: "A function received a value of the wrong kind; the message names what it expected and what it was given.",
    tip: "Look at the 'expected' and 'given' parts and convert the value (string->number, number->string).",
    concept: "Types and functions",
  },
  RKT_NOT_A_PROCEDURE: {
    title: "Not a procedure",
    meaning: "Something that is not a function was called, usually because of extra parentheses: ((f x)) or (5).",
    tip: "In Lisp-style languages every ( starts a call; remove the extra pair of parentheses.",
    concept: "Functions",
  },
  CLJ_NOT_A_FUNCTION: {
    title: "Not a function",
    meaning: "A value that is not a function was called, usually because of an extra pair of parentheses.",
    tip: "Every ( starts a call in Clojure: write x, not (x), when you mean the value.",
    concept: "Functions",
  },
  OCT_SCRIPT_STARTS_WITH_FUNCTION: {
    title: "Script starts with a function",
    meaning: "When the first statement of a .m file is `function`, Octave reads the file as a function file, not a script.",
    tip: "Start the script with `1;` (or any statement), then define the functions and call them below.",
    concept: "Scripts and functions",
  },
  OCT_DIMENSION_MISMATCH: {
    title: "Sizes do not match",
    meaning: "Matrix and vector operations need compatible sizes, e.g. two 1x3 vectors for +.",
    tip: "Print size(a) and size(b); use .* ./ for element-by-element work and ' to transpose.",
    concept: "Matrices",
  },
  OCT_NO_DISPLAY: {
    title: "No plotting here",
    meaning: "Programs run without a screen, so figure and plot are not available.",
    tip: "Print the numbers with disp or printf, or use the Notebook (Python + matplotlib) for charts.",
    concept: "About the platform",
  },
  OCT_RECURSION_LIMIT: { title: "Recursion too deep", meaning: "A function called itself more times than Octave allows (max_recursion_depth).", tip: "Check the stopping case of the recursive function.", concept: "Recursion and base cases" },
  FS_NOT_MUTABLE: {
    title: "Value is not mutable",
    meaning: "F# values are fixed once bound; `<-` only works on values declared with `let mutable`.",
    tip: "Declare it as `let mutable name = ...`, or compute a new value instead of changing the old one.",
    concept: "Immutability",
  },
  FS_VALUE_IGNORED: { title: "Result ignored", meaning: "An expression's result is not used, which is usually a mistake in F#.", tip: "Use the value, or pipe it to ignore: expr |> ignore.", concept: "Expressions" },
  FS_INDENTATION: { title: "Indentation", meaning: "F# uses indentation to group code; this line is not indented where F# expects it.", tip: "Indent the body of let, if, for and match further than the line that opens it.", concept: "Layout and indentation" },
  FS_KEY_NOT_FOUND: { title: "Key not found", meaning: "A Map or dictionary lookup used a key that is not in it.", tip: "Use Map.tryFind and match on Some/None.", concept: "Maps and options" },
  FS_EMPTY_COLLECTION: { title: "Empty list or sequence", meaning: "A function that needs at least one element (List.head, List.max, Seq.average ...) got an empty one.", tip: "Check for the empty case first (match xs with [] -> ... | _ -> ...).", concept: "Lists" },
  JAVA_MAIN_CLASS_NOT_FOUND: {
    title: "Main class not found",
    meaning: "Java could not find the class to start: the public class's name must match the file, and that class needs `public static void main(String[] args)`.",
    tip: "Name the class that holds main `Main` (or the name the file uses) and keep it public.",
    concept: "Program structure",
  },
  JAVA_MAIN_METHOD_NOT_FOUND: {
    title: "No main method",
    meaning: "The class has no `public static void main(String[] args)`, where a Java program starts.",
    tip: "Add `public static void main(String[] args) { ... }` to the class, spelled exactly like that.",
    concept: "Program structure",
  },
  VERILOG_MODULE_NOT_FOUND: {
    title: "Module not defined",
    meaning: "The design instantiates a module that is not defined in the file (often a typo in the module's name).",
    tip: "Check the instance's module name against the `module name (...)` line, or add the missing module ... endmodule.",
    concept: "Modules and hierarchy",
  },
  SH_COMMAND_NOT_FOUND: {
    title: "Command not found",
    meaning: "The script runs a command that does not exist here: a typo, or a program that is not installed in the sandbox.",
    tip: "Check the command's spelling; only standard commands (echo, grep, sed, awk, sort...) are available.",
    concept: "Commands",
  },
  VHDL_ASSERTION_FAILED: {
    title: "Assertion failed",
    meaning: "An assert's condition was false (or a report ran) with severity error or failure: the testbench found a value it did not expect.",
    tip: "Compare the signals at that simulation time with what the assert expects; its message says which check failed.",
    concept: "Testbenches",
  },
  VB_NO_SUB_MAIN: { title: "No Sub Main", meaning: "A Visual Basic program starts at Sub Main inside a Module, which was not found.", tip: "Add `Sub Main()` ... `End Sub` inside `Module Program`.", concept: "Program structure" },
  VB_MISSING_END: {
    title: "Block not closed",
    meaning: "Every If, For, While, Sub and Module block needs its matching End If, Next, End While, End Sub or End Module.",
    tip: "Add the closing line for the highlighted block, at the right indentation.",
    concept: "Blocks",
  },
  VB_INVALID_CONVERSION: { title: "Conversion failed", meaning: "Text could not be turned into a number (or one type into another), e.g. CInt(\"abc\").", tip: "Check the input, or use Integer.TryParse to test it first.", concept: "Input and conversion" },
  VHDL_NO_TOP_ENTITY: {
    title: "Which entity to simulate?",
    meaning: "The simulator runs the one entity that no other unit instantiates (your testbench). It found none, or more than one.",
    tip: "Keep exactly one top-level testbench entity, and instantiate the other entities inside it.",
    concept: "Testbenches",
  },
  VHDL_ASSERTION_WARNING: { title: "Assertion warning", meaning: "An assert or report with severity warning fired; the simulation went on.", tip: "Check the condition of the assertion at the highlighted line.", concept: "Testbenches" },
  VHDL_MISSING_WAIT: {
    title: "Process never waits",
    meaning: "This process loops forever without a wait statement, so simulated time can never move on and the run is stopped at the time limit.",
    tip: "Add `wait for 10 ns;` inside the loop, or end the process with `wait;` once its work is done.",
    concept: "Processes and time",
  },
  OBJC_METHOD_NOT_FOUND: {
    title: "Method not found",
    meaning: "The object's class has no method with this name; at run time the call would fail with 'unrecognized selector'.",
    tip: "Check the spelling (the message may suggest the right one) and the class of the object.",
    concept: "Messages and methods",
  },
  OBJC_UNRECOGNIZED_SELECTOR: {
    title: "Unrecognized selector",
    meaning: "A message was sent to an object that has no method of that name.",
    tip: "Check the method name and the object's class; the compiler's warning usually points at the same line.",
    concept: "Messages and methods",
  },
  OBJC_SUBSCRIPTING_UNSUPPORTED: {
    title: "Use objectAtIndex: / objectForKey:",
    meaning: "This Objective-C setup (Clang with the GNU runtime) does not support a[0] or d[@\"key\"] on NSArray and NSDictionary.",
    tip: "Write [a objectAtIndex:0] and [d objectForKey:@\"key\"] instead. Literals like @[...] and @{...} do work.",
    concept: "Collections",
  },
  OBJC_PROPERTY_NOT_SYNTHESIZED: {
    title: "Property needs @synthesize",
    meaning: "With the GNU runtime, properties are not synthesized automatically.",
    tip: "Declare the instance variable in braces after @interface and add `@synthesize name;` in the @implementation.",
    concept: "Classes and properties",
  },
  OBJC_INVALID_ARGUMENT: { title: "Invalid argument", meaning: "A Foundation method received a value it cannot use (often nil where an object is needed).", tip: "Check the arguments of the call at the highlighted line.", concept: "Exceptions" },
  CR_NIL_ERROR: {
    title: "Value may be nil",
    meaning: "Crystal checks types at compile time: this value can be nil (for example gets at the end of the input), and nil has no such method.",
    tip: "Handle the nil case (if line = gets ...), or use .not_nil! when you are sure the value is there.",
    concept: "Nil and union types",
  },
  CR_NIL_ASSERTION: { title: "not_nil! on nil", meaning: "not_nil! was used on a value that was nil after all (e.g. no more input).", tip: "Check the Input tab, or handle the nil case instead of using not_nil!.", concept: "Nil and union types" },
  CR_INVALID_NUMBER: { title: "Not a number", meaning: "to_i or to_f was given text that is not a number.", tip: "Strip the text first (.strip) and check the input; to_i? returns nil instead of failing.", concept: "Input and conversion" },
  AWK_ARRAY_SCALAR_MIX: { title: "Array used as a value (or the other way)", meaning: "A name was used both as an array and as a plain variable.", tip: "Give the array and the variable different names.", concept: "Arrays" },
  AWK_FILE_ERROR: { title: "File could not be opened", meaning: "The program tried to read or write a file that is not available in the sandbox.", tip: "Read the data from standard input (the Input tab) instead.", concept: "Input and files" },
};

const CATEGORY_FALLBACK: Record<Category, Note> = {
  syntax: { title: "Syntax problem", meaning: "The code breaks the language's grammar rules.", tip: "Look at the highlighted spot and the line before it.", concept: "Syntax" },
  name: { title: "Name problem", meaning: "A name is unknown, misspelled or declared twice.", tip: "Check spelling and where the name is declared.", concept: "Variables and scope" },
  type: { title: "Type problem", meaning: "A value has a different type than the code expects.", tip: "Compare the types on both sides.", concept: "Data types" },
  build: { title: "Build problem", meaning: "Compiling or linking failed for a reason outside a single line.", tip: "Read the full message and the Compiler log.", concept: "How programs are built" },
  runtime: { title: "Runtime problem", meaning: "The program compiled but failed while running.", tip: "Print values before the failing point to narrow it down.", concept: "Runtime errors" },
  timeout: { title: "Time limit", meaning: "The program ran too long.", tip: "Look for loops that never end.", concept: "Loops and termination" },
  memory: { title: "Memory problem", meaning: "Invalid memory access or too much memory used.", tip: "Check pointers, array indexes and allocations.", concept: "Pointers and memory" },
  other: { title: "Worth a look", meaning: "The compiler noticed something that may be a mistake.", tip: "Read the message; warnings often point to real bugs.", concept: "Clean code" },
};

// Language-neutral notes, matched on the part of the code after the prefix.
const SHARED_NOTES: [RegExp, Note][] = [
  [/_(?:MISSING_SEMICOLON)$/, {
    title: "Missing semicolon",
    meaning: "The statement is not ended with ';'. The compiler often notices only at the next token, so the reported line can be the one after the real mistake.",
    tip: "Add ';' at the end of the statement just before the highlighted spot.",
    concept: "Statements and semicolons",
  }],
  [/_(?:MISSING_COLON|INDENTATION_ERROR|UNEXPECTED_INDENT|TAB_ERROR|MISMATCHED_INDENTATION)$/, {
    title: "Colon or indentation problem",
    meaning: "Blocks (after if, for, def, class...) start with ':' and their lines must be indented the same way.",
    tip: "Check the ':' at the end of the line that opens the block, and indent its body with the same number of spaces.",
    concept: "Blocks and indentation",
  }],
  [/_(?:SYNTAX_ERROR|EXPECTED_TOKEN|UNEXPECTED_END_OF_INPUT|UNEXPECTED_END_OF_FILE|UNBALANCED_BRACKETS|STRAY_CHARACTER|UNTERMINATED_LITERAL|UNTERMINATED_STRING|UNCLOSED_LITERAL|ILLEGAL_START|NOT_A_STATEMENT|PRINT_STATEMENT|PARSE_ERROR|UNBALANCED_PARENS|UNEXPECTED_NEWLINE)$/, {
    title: "Syntax problem",
    meaning: "The code does not follow the language's grammar at this spot: a missing bracket, quote, keyword or punctuation mark.",
    tip: "Look at the highlighted spot and the line before it. Check that every (, [, { and quote is closed.",
    concept: "Syntax",
  }],
  [/_(?:MODULE_NOT_FOUND|PACKAGE_NOT_FOUND|UNIT_NOT_FOUND|LIBRARY_NOT_FOUND|IMPORT_ERROR|IMPORT_UNAVAILABLE|CANNOT_FIND_MODULE)$/, {
    title: "Module not found",
    meaning: "The program imports a module, package or library that is not installed here, or whose name is misspelt.",
    tip: "Check the spelling of the import. Only the standard library and the packages listed for this language are available (in the notebook's browser kernel, %pip install adds pure-Python packages).",
    concept: "Modules and imports",
  }],
  [/_(?:UNDECLARED_IDENTIFIER|NAME_ERROR|NOT_DEFINED|UNDEFINED|UNDEFINED_VARIABLE|UNDEFINED_FUNCTION|NOT_FOUND|NAME_NOT_FOUND|NOT_IN_SCOPE|CANNOT_FIND_SYMBOL|CANNOT_FIND_NAME|UNRESOLVED_REFERENCE|REFERENCE_ERROR|UNBOUND_VARIABLE|UNBOUND_LOCAL|UNDECLARED|NOT_DECLARED|UNBOUND|UNBOUND_IDENTIFIER|UNRESOLVED_SYMBOL)$/, {
    title: "Name not defined",
    meaning: "The program uses a name (variable, function, class) that does not exist at that point: usually a typo, or a name used before it is created or outside its block.",
    tip: "Check the spelling (the message may suggest the name you meant) and make sure the name is defined before it is used.",
    concept: "Variables and scope",
  }],
  [/_(?:TYPE_MISMATCH|INCOMPATIBLE_TYPES|TYPE_ERROR|BAD_OPERANDS|NO_MATCHING_OPERATOR|CLASS_CAST|RETURN_MISMATCH|IMPLICIT_ANY)$/, {
    title: "Type mismatch",
    meaning: "A value of one type is used where another type is needed, for example text where a number is expected.",
    tip: "Compare the types on both sides; convert explicitly (e.g. parse a number from text) where you really mean it.",
    concept: "Data types",
  }],
  [/_(?:WRONG_ARGUMENT_COUNT|WRONG_ARGUMENTS|ARGUMENT_MISMATCH|ARGUMENT_ERROR|NO_MATCHING_FUNCTION|WRONG_ARGUMENT|ARGUMENT_TYPE)$/, {
    title: "Wrong arguments",
    meaning: "A function was called with the wrong number or kind of values.",
    tip: "Compare the call with the function's definition: how many parameters does it take, and of which types?",
    concept: "Functions and parameters",
  }],
  [/_(?:INDEX_OUT_OF_BOUNDS|INDEX_OUT_OF_RANGE|INDEX_ERROR|ARRAY_BOUNDS|UNDEFINED_INDEX|RANGE_ERROR|KEY_ERROR|SUBSCRIPT|RANGE_EXCEPTION)$/, {
    title: "Index out of range",
    meaning: "The program asked for an element that does not exist, e.g. item 5 of a list with 3 items. Indexes usually start at 0, so the last valid index is length - 1.",
    tip: "Check loop limits (< instead of <=) and print the index and the length just before the failing line.",
    concept: "Arrays, lists and indexes",
  }],
  [/_(?:DIVIDE_BY_ZERO|DIVISION_BY_ZERO|ZERO_DIVISION|ARITHMETIC_EXCEPTION)$/, {
    title: "Division by zero",
    meaning: "The program divided a number by zero, which has no result.",
    tip: "Check the divisor before dividing, e.g. if (count != 0).",
    concept: "Arithmetic",
  }],
  [/_(?:NULL_POINTER|NIL_POINTER|NULL_REFERENCE|NULL_SAFETY|POSSIBLY_NULL|POSSIBLE_NULL|NIL_UNWRAP|OPTIONAL_NOT_UNWRAPPED|CALL_NIL|INDEX_NIL|NIL_MAP|NO_METHOD_ERROR|UNWRAP_FAILED|UNDEFINED_PROPERTY)$/, {
    title: "Missing value (null / nil / None)",
    meaning: "The program used something that holds no value: a variable that was never set, or a result that can be empty.",
    tip: "Find where the value should have been created and check for the empty case before using it.",
    concept: "Null values and optionals",
  }],
  [/_STACK_BUFFER_OVERFLOW$/, {
    title: "Wrote past the end of a local array",
    meaning: "The program wrote more data into a local array than it can hold, e.g. a long string copied into a small buffer.",
    tip: "Make the buffer larger, or use std::string / std::vector (or bounded functions such as snprintf) instead of fixed arrays.",
    concept: "Arrays and strings",
  }],
  [/_(?:STACK_OVERFLOW|RECURSION_ERROR)$/, {
    title: "Recursion too deep",
    meaning: "A function called itself (directly or indirectly) so many times that the call stack ran out, usually because the stopping case is never reached.",
    tip: "Check the base case of the recursive function and that each call moves closer to it.",
    concept: "Recursion and base cases",
  }],
  [/(?:_ARITHMETIC_OVERFLOW|_INTEGER_OVERFLOW|^SML_OVERFLOW|^VHDL_OVERFLOW)$/, {
    title: "Number too large",
    meaning: "A calculation went past the largest (or smallest) value its number type can hold.",
    tip: "Use a bigger number type (64-bit integers, BigInteger), or check the values before the calculation.",
    concept: "Data types",
  }],
  [/_(?:OUT_OF_MEMORY|MEMORY_ERROR|MEMORY_LIMIT)$/, {
    title: "Out of memory",
    meaning: "The program asked for more memory than it is allowed to use, often by growing a list or string forever.",
    tip: "Look for data structures that keep growing inside a loop, or a size computed from a wrong value.",
    concept: "Memory usage",
  }],
  [/_(?:THREAD_LIMIT)$/, {
    title: "Too many threads or processes",
    meaning: "The program kept starting threads or processes until the sandbox refused more.",
    tip: "Start a fixed number of workers, and wait for them to finish before starting new ones.",
    concept: "Processes and threads",
  }],
  [/_(?:UNUSED|UNUSED_VARIABLE|UNUSED_IMPORT|UNREACHABLE_CODE|UNASSIGNED_VARIABLE|UNINITIALIZED_VARIABLE)$/, {
    title: "Unused or uninitialised value",
    meaning: "Something is declared but never used, never given a value, or can never run. It is often a sign of a typo or leftover code.",
    tip: "Remove what you do not need, or check whether you meant to use this name somewhere else.",
    concept: "Clean code",
  }],
  [/_(?:NON_EXHAUSTIVE_MATCH|INCOMPLETE_MATCH)$/, {
    title: "Not every case is handled",
    meaning: "A match does not cover every possible value: a value no case was written for would stop the program.",
    tip: "Add the missing cases, or a last catch-all case (`_`).",
    concept: "Pattern matching",
  }],
  [/_(?:MATCH_FAILURE)$/, {
    title: "No case matched",
    meaning: "A match met a value that none of its cases covers, so the program stopped.",
    tip: "Add a case for that value, or a last catch-all case (`_`) that handles everything else.",
    concept: "Pattern matching",
  }],
  [/_(?:EMPTY_LIST|EMPTY_SEQUENCE)$/, {
    title: "Empty list",
    meaning: "The program took the first element (or the rest) of a list that has no elements.",
    tip: "Check that the list is not empty first, or handle the empty case in a match.",
    concept: "Lists",
  }],
  [/_(?:END_OF_INPUT|EOF_ERROR|NO_MORE_INPUT)$/, {
    title: "No more input",
    meaning: "The program tried to read another line, but the input has no lines left.",
    tip: "Type every value the program reads in the Input box, one per line, or stop reading at the end of the input.",
    concept: "Input",
  }],
  [/_(?:NUMBER_FORMAT|INPUT_MISMATCH|FORMAT_ERROR|INVALID_NUMBER)$/, {
    title: "Text is not a number",
    meaning: "The program tried to read a number from text that is not one: letters, extra spaces, or an empty line.",
    tip: "Check the input (one value per line) and convert only text that holds a number.",
    concept: "Input and conversion",
  }],
  [/_(?:REDEFINITION|DUPLICATE_DEFINITION|DUPLICATE_DECLARATION|REDECLARED)$/, {
    title: "Defined twice",
    meaning: "The same name is defined twice in the same place, so the compiler cannot tell which one you mean.",
    tip: "Rename one of them, or delete the extra definition.",
    concept: "Variables and scope",
  }],
  [/_(?:MISSING_RETURN)$/, {
    title: "Missing return",
    meaning: "A function that promises to return a value can reach its end without returning one.",
    tip: "Add a return with a value at the end, or on every branch of the if/else.",
    concept: "Functions",
  }],
  [/_(?:UNDEFINED_REFERENCE)$/, {
    title: "Defined nowhere (linker)",
    meaning: "The code compiles, but a function it uses was declared and never defined (or main is missing), so the program cannot be linked.",
    tip: "Check the function's name and that its body is written in this file, and that main exists.",
    concept: "Compiling and linking",
  }],
  [/_(?:MISSING_HEADER)$/, {
    title: "Header not found",
    meaning: "An #include names a header file that does not exist here.",
    tip: "Check the spelling (stdio.h, iostream...); only the standard library's headers are available.",
    concept: "Headers and libraries",
  }],
  [/_(?:NO_MAIN|NO_ENTRY_POINT)$/, {
    title: "No starting point",
    meaning: "The program has no main (or entry point), so there is nothing to run.",
    tip: "Add the main function (or entry point) the language expects.",
    concept: "Program structure",
  }],
  [/_(?:CONST_ASSIGNMENT|VAL_REASSIGNED|IMMUTABLE_ASSIGNMENT|NOT_MUTABLE)$/, {
    title: "Changed a constant",
    meaning: "The program changes a name that was declared as constant (const, val, let).",
    tip: "Declare it as changeable (var, let mut, mutable) if it really needs to change, or use a new name for the new value.",
    concept: "Variables and constants",
  }],
  [/_(?:NOT_A_FUNCTION|NOT_A_PROCEDURE|NOT_CALLABLE)$/, {
    title: "Not a function",
    meaning: "The program calls something that is not a function: a number, text or a misspelt name.",
    tip: "Check the name before the ( ... ) and what it holds at that point.",
    concept: "Functions",
  }],
  [/_(?:UNKNOWN_TYPE|UNKNOWN_TYPE_NAME)$/, {
    title: "Unknown type",
    meaning: "The code uses a type name that is not defined here: a typo, or a missing #include or import.",
    tip: "Check the spelling, and include (or import) what defines the type.",
    concept: "Data types",
  }],
  [/_(?:NOT_A_MEMBER|NO_MEMBER|NO_ATTRIBUTE)$/, {
    title: "No such member",
    meaning: "The program uses a field or method that the object (or class) does not have, usually because of a typo.",
    tip: "Check the spelling against the class or object's definition.",
    concept: "Classes and objects",
  }],
  [/_(?:NO_SUCH_FILE|FILE_NOT_FOUND)$/, {
    title: "File not found",
    meaning: "The program opens a file that does not exist here.",
    tip: "Check the name; programs run in an empty folder, so create the file first, or read from the Input box instead.",
    concept: "Files",
  }],
  [/_(?:PERMISSION_DENIED)$/, {
    title: "Permission denied",
    meaning: "The program tried to change or run something it is not allowed to: the sandbox protects its own files.",
    tip: "Write files only in the current folder or /tmp.",
    concept: "Files",
  }],
  [/_(?:DEADLOCK)$/, {
    title: "Deadlock",
    meaning: "Every part of the program is waiting for another, so nothing can continue.",
    tip: "Check channel sends and receives (or locks): an unbuffered send needs a receiver running at the same time.",
    concept: "Concurrency",
  }],
  [/_(?:UNCAUGHT_EXCEPTION|UNCAUGHT_ERROR|UNHANDLED_EXCEPTION|PANIC|TERMINATE|ASSERTION_ERROR|ASSERTION_FAILED|RUNTIME_CHECK_FAILED|VALUE_ERROR)$/, {
    title: "The program stopped with an error",
    meaning: "While running, the program hit a situation it did not handle and stopped. For input errors: the program read something that was not there or not in the expected form.",
    tip: "Read the error's type and message, look at the reported line, and check the input in the Input tab.",
    concept: "Runtime errors and input",
  }],
];

export function noteFor(code: string, category: Category): Note {
  if (NOTES[code]) return NOTES[code];
  for (const [pattern, note] of SHARED_NOTES) if (pattern.test(code)) return note;
  return CATEGORY_FALLBACK[category];
}

/** How many quick notes KAIRO ships (shown by the boot sequence). */
export const NOTE_COUNT = Object.keys(NOTES).length + SHARED_NOTES.length + Object.keys(CATEGORY_FALLBACK).length;

use std.textio.all;

entity main is
end entity main;

architecture sim of main is
begin
  process
    variable inl, outl : line;
  begin
    readline(input, inl);
    write(outl, string'("Hello, "));
    write(outl, inl.all);
    write(outl, string'("!"));
    writeline(output, outl);
    wait;
  end process;
end architecture sim;

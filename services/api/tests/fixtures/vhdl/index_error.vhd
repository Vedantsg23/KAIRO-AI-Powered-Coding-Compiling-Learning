use std.textio.all;

entity main is
end entity main;

architecture sim of main is
  type arr is array (0 to 2) of integer;
begin
  process
    variable a : arr := (1, 2, 3);
    variable i : integer := 5;
    variable l : line;
  begin
    write(l, string'("start"));
    writeline(output, l);
    a(i) := 7;
    wait;
  end process;
end architecture sim;

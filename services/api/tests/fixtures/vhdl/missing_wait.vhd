use std.textio.all;

entity main is
end entity main;

architecture sim of main is
begin
  process
    variable i : integer := 0;
  begin
    loop
      i := (i + 1) mod 10;
    end loop;
  end process;
end architecture sim;

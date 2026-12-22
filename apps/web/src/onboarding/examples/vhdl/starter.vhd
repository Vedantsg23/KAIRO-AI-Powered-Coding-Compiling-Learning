-- Welcome to VHDL (GHDL)! Press Run (Ctrl+Enter) to analyse and simulate this design.
-- A half adder and a testbench that tries every input and prints the results.
library ieee;
use ieee.std_logic_1164.all;
use std.textio.all;

entity half_adder is
  port (a, b : in std_logic; sum, carry : out std_logic);
end entity half_adder;

architecture rtl of half_adder is
begin
  sum   <= a xor b;
  carry <= a and b;
end architecture rtl;

library ieee;
use ieee.std_logic_1164.all;
use std.textio.all;

entity testbench is
end entity testbench;

architecture sim of testbench is
  signal a, b, sum, carry : std_logic := '0';
begin
  dut : entity work.half_adder port map (a => a, b => b, sum => sum, carry => carry);

  process
    variable l : line;
  begin
    for i in 0 to 3 loop
      if i / 2 = 1 then a <= '1'; else a <= '0'; end if;
      if i mod 2 = 1 then b <= '1'; else b <= '0'; end if;
      wait for 10 ns;
      write(l, "a=" & to_string(a) & " b=" & to_string(b) &
               " sum=" & to_string(sum) & " carry=" & to_string(carry));
      writeline(output, l);
    end loop;
    wait;
  end process;
end architecture sim;

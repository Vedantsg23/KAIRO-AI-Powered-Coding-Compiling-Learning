entity main is
end entity main;

architecture sim of main is
  signal flag : boolean := false;
begin
  process
  begin
    flag <= 1;
    wait;
  end process;
end architecture sim;

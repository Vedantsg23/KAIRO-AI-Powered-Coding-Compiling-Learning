entity main is
end entity main;

architecture sim of main is
  signal count : integer := 0
begin
  process
  begin
    count <= count + 1;
    wait;
  end process;
end architecture sim;

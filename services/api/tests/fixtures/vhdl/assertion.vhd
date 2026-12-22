entity adder_tb is
end entity;

architecture sim of adder_tb is
begin
  process
  begin
    report "checking the adder";
    assert 1 + 1 = 3 report "1 + 1 should be 3" severity failure;
    wait;
  end process;
end architecture;

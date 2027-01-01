defmodule AshBookings.LocalTimeTest do
  use ExUnit.Case, async: true

  alias AshBookings.LocalTime

  @madrid "Europe/Madrid"

  test "18:00 stays 18:00 on both sides of a clock change" do
    assert LocalTime.to_instant(~N[2026-03-28 18:00:00], @madrid) ==
             {:ok, ~U[2026-03-28 17:00:00Z]}

    assert LocalTime.to_instant(~N[2026-03-29 18:00:00], @madrid) ==
             {:ok, ~U[2026-03-29 16:00:00Z]}
  end

  test "a time the clocks jump over is skipped" do
    assert LocalTime.to_instant(~N[2026-03-29 02:30:00], @madrid) == :skipped
    assert LocalTime.boundary(~N[2026-03-29 02:30:00], @madrid) == ~U[2026-03-29 01:00:00Z]
  end

  test "a time that occurs twice means its first occurrence" do
    assert LocalTime.to_instant(~N[2026-10-25 02:30:00], @madrid) ==
             {:ok, ~U[2026-10-25 00:30:00Z]}
  end
end

defmodule AshBookings.IsolationTest do
  @moduledoc """
  The library in `lib/ash_bookings` must stay reusable outside Chironium and
  outside healthcare.
  """

  use ExUnit.Case, async: true

  @folder Path.expand("../../lib/ash_bookings", __DIR__)
  @sources Path.wildcard(Path.join(@folder, "**/*.ex"))

  test "its code never mentions Chironium or healthcare" do
    assert length(@sources) > 20

    for path <- @sources, {line, number} <- Enum.with_index(File.stream!(path), 1) do
      refute line =~ ~r/chironium|patient|practitioner|clinic|doctor|health/i,
             "#{Path.relative_to_cwd(path)}:#{number} is not neutral: #{line}"
    end
  end

  test "its compiled modules call nothing in Chironium" do
    {:ok, modules} = :application.get_key(:chironium, :modules)
    library = Enum.filter(modules, &(&1 |> Module.split() |> hd() == "AshBookings"))
    assert AshBookings.Booking in library

    for module <- library do
      {:ok, {_module, [imports: imports]}} =
        module |> :code.which() |> :beam_lib.chunks([:imports])

      for {called, _function, _arity} <- imports do
        refute String.starts_with?(Atom.to_string(called), "Elixir.Chironium"),
               "#{inspect(module)} calls #{inspect(called)}"
      end
    end
  end

  test "it never reads names" do
    for path <- @sources, Path.basename(path) != "service.ex" do
      refute File.read!(path) =~ ~r/\.name\b|:name\b/,
             "#{Path.relative_to_cwd(path)} reads a name"
    end
  end

  test "it has its own Apache 2.0 license" do
    assert File.read!(Path.join(@folder, "LICENSE")) =~ "Apache License"
  end
end

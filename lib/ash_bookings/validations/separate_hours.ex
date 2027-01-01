defmodule AshBookings.Validations.SeparateHours do
  @moduledoc "Rejects weekly hours that overlap on the same day."

  use Ash.Resource.Validation

  @impl true
  def validate(changeset, _opts, _context) do
    overlap? =
      changeset
      |> Ash.Changeset.get_argument(:working_hours)
      |> List.wrap()
      |> Enum.group_by(&field(&1, :weekday))
      |> Enum.any?(fn {_weekday, hours} -> overlap?(hours) end)

    if overlap?,
      do: {:error, field: :working_hours, message: "Hours on the same day must not overlap."},
      else: :ok
  end

  defp overlap?(hours) do
    hours
    |> Enum.map(&{time(field(&1, :starts_at)), time(field(&1, :ends_at))})
    |> Enum.reject(fn {from, to} -> is_nil(from) or is_nil(to) end)
    |> Enum.sort_by(&elem(&1, 0), Time)
    |> Enum.chunk_every(2, 1, :discard)
    |> Enum.any?(fn [{_, first_end}, {second_start, _}] ->
      Time.before?(second_start, first_end)
    end)
  end

  defp field(hours, name), do: Map.get(hours, name) || Map.get(hours, to_string(name))

  # Missing or malformed times get their own error from the working hours themselves.
  defp time(value) do
    case Ash.Type.cast_input(:time, value) do
      {:ok, time} -> time
      _error -> nil
    end
  end
end

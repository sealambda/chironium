defmodule AshBookings.LocalTime do
  @moduledoc """
  Converts between instants in UTC and wall-clock times in a time zone.

  When the clocks change, a wall-clock time can be skipped or occur twice. A
  repeated time always means its first occurrence.
  """

  @utc "Etc/UTC"

  @doc "The instant of a wall-clock time, or `:skipped` when the clocks jump over it."
  @spec to_instant(NaiveDateTime.t(), String.t()) :: {:ok, DateTime.t()} | :skipped
  def to_instant(local, time_zone) do
    case DateTime.from_naive(local, time_zone) do
      {:ok, instant} -> {:ok, utc(instant)}
      {:ambiguous, first, _second} -> {:ok, utc(first)}
      {:gap, _before, _after} -> :skipped
    end
  end

  @doc "Like `to_instant/2`, but a skipped time becomes the first instant after the jump."
  @spec boundary(NaiveDateTime.t(), String.t()) :: DateTime.t()
  def boundary(local, time_zone) do
    case DateTime.from_naive(local, time_zone) do
      {:ok, instant} -> utc(instant)
      {:ambiguous, first, _second} -> utc(first)
      {:gap, _before, just_after} -> utc(just_after)
    end
  end

  @spec to_local(DateTime.t(), String.t()) :: NaiveDateTime.t()
  def to_local(instant, time_zone),
    do: instant |> DateTime.shift_zone!(time_zone) |> DateTime.to_naive()

  @spec to_date(DateTime.t(), String.t()) :: Date.t()
  def to_date(instant, time_zone), do: instant |> to_local(time_zone) |> NaiveDateTime.to_date()

  @doc "The instants at which the first day starts and the last day ends."
  @spec days(Date.t(), Date.t(), String.t()) :: {DateTime.t(), DateTime.t()}
  def days(first, last, time_zone),
    do: {midnight(first, time_zone), midnight(Date.add(last, 1), time_zone)}

  defp midnight(date, time_zone),
    do: date |> NaiveDateTime.new!(~T[00:00:00]) |> boundary(time_zone)

  defp utc(instant), do: instant |> DateTime.shift_zone!(@utc) |> DateTime.truncate(:second)
end

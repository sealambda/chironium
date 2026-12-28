defmodule Chironium.Scheduling.SeriesWithColleague do
  @moduledoc "A practitioner tried to change a series that a colleague has taken over in part."

  use Splode.Error, fields: [], class: :invalid

  @impl true
  def message(_error) do
    "A later appointment of this series is with a colleague. " <>
      "Change your own ones one by one, or ask an administrator."
  end
end

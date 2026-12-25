defmodule Chironium.Scheduling.Calculations.VideoUrl do
  @moduledoc """
  Where an online appointment takes place: the video room of the practitioner who
  has it now. Nothing for an appointment in person, or a cancelled one.
  """

  use Ash.Resource.Calculation

  @impl true
  def load(_query, _opts, _context),
    do: [:status, service: [:online, :video_links], allocations: [:active, :schedule_id]]

  @impl true
  def calculate(appointments, _opts, _context), do: Enum.map(appointments, &url/1)

  defp url(%{status: status, service: %{online: true} = service} = appointment)
       when status != :cancelled do
    current = for %{active: true, schedule_id: id} <- appointment.allocations, do: id
    Enum.find_value(service.video_links, &(&1.schedule_id in current && &1.url))
  end

  defp url(_appointment), do: nil
end

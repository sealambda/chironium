defmodule Chironium.Scheduling.BookingListener do
  @moduledoc """
  What Chironium does after a booking: opens the patient to the booked
  practitioner, and emails the patient. The shared context `skip_emails?: true`
  leaves the emails out, for sample data with invented addresses.
  """

  @behaviour AshBookings.Listener

  alias Chironium.Health.CareTeams
  alias Chironium.Notifications

  @reminder_lead_hours 24

  @impl true
  def handle_event(%{type: type} = event) do
    if type in [:booked, :moved], do: add_to_care_teams(event)

    if not Map.get(event.shared, :skip_emails?, false) do
      # The emails only tell the time, so without a new one there is nothing to say.
      if event.new_time?, do: email_patients(event)
      if type in [:booked, :moved], do: schedule_reminders(event)
    end

    :ok
  end

  defp add_to_care_teams(event) do
    practitioners = Map.new(event.appointments, &{&1.id, practitioner_ids(&1)})

    event.attendees
    |> Enum.flat_map(fn attendee ->
      Enum.map(practitioners[attendee.appointment_id], &{attendee.patient_id, &1})
    end)
    |> Enum.uniq()
    |> Enum.each(fn {patient_id, practitioner_id} ->
      CareTeams.ensure_member!(patient_id, practitioner_id,
        tenant: event.tenant,
        actor: event.actor
      )
    end)
  end

  defp practitioner_ids(appointment) do
    for %{active: true, schedule: %{practitioner_id: id}} when is_binary(id) <-
          appointment.allocations,
        do: id
  end

  # Include only the old times belonging to this recipient.
  defp email_patients(event) do
    event.attendees
    |> Enum.group_by(& &1.patient_id, & &1.id)
    |> Enum.each(fn {_patient_id, attendee_ids} ->
      ids = for a <- event.attendees, a.id in attendee_ids, do: a.appointment_id
      params = %{attendee_ids: attendee_ids, tenant: event.tenant}

      params =
        if event.type == :moved,
          do: Map.put(params, :previous_starts, Map.take(event.previous_starts, ids)),
          else: params

      Notifications.send(:"appointment_#{event.type}", params)
    end)
  end

  # Each job names the start it was made for. The worker drops it when the
  # appointment has moved or was cancelled, so no job has to be found and changed.
  # An appointment that only changes practitioner, or moves back, keeps its job.
  defp schedule_reminders(event) do
    starts = Map.new(event.appointments, &{&1.id, &1.starts_at})

    Enum.each(event.attendees, fn attendee ->
      starts_at = starts[attendee.appointment_id]
      remind_at = DateTime.add(starts_at, -@reminder_lead_hours, :hour)

      if DateTime.after?(remind_at, DateTime.utc_now()) do
        Notifications.send(
          :appointment_reminder,
          %{
            attendee_ids: [attendee.id],
            tenant: event.tenant,
            starts_at: DateTime.to_iso8601(starts_at)
          },
          scheduled_at: remind_at,
          unique: [period: :infinity, states: :incomplete]
        )
      end
    end)
  end
end

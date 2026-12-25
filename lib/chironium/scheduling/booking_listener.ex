defmodule Chironium.Scheduling.BookingListener do
  @moduledoc """
  What Chironium does after a booking: opens the patient to the booked
  practitioner, and emails the patient. The shared context `skip_emails?: true`
  leaves the emails out, for sample data with invented addresses.
  """

  @behaviour Scheduling.Listener

  alias Chironium.Health.CareTeams
  alias Chironium.Notifications

  @reminder_lead_hours 24

  @impl true
  def handle_event(%{type: type} = event) do
    if type in [:booked, :moved], do: add_to_care_teams(event)

    if not Map.get(event.shared, :skip_emails?, false) do
      email_patients(event)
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

  # One email per patient, however many appointments changed. Jobs hold IDs only.
  defp email_patients(%{type: :moved, new_time?: false} = event) do
    # Another room alone is no news to the patient.
    event.attendees
    |> Enum.filter(&(&1.appointment_id in event.new_staff))
    |> email_each(:appointment_practitioner_changed, event)
  end

  defp email_patients(event), do: email_each(event.attendees, :"appointment_#{event.type}", event)

  defp email_each(attendees, notification, event) do
    attendees
    |> Enum.group_by(& &1.patient_id)
    |> Enum.each(fn {_patient_id, places} ->
      Notifications.send(notification, %{
        attendee_ids: Enum.map(places, & &1.id),
        new_practitioner: Enum.any?(places, &(&1.appointment_id in event.new_staff)),
        tenant: event.tenant
      })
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

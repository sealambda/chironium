defmodule Chironium.Seed.Appointments do
  @moduledoc "Switches scheduling on and seeds services, rooms, weekly hours and appointments."

  alias Chironium.Accounts.Authorization
  alias Chironium.Accounts.Organization
  alias Chironium.Accounts.OrganizationCalendar
  alias Chironium.Scheduling.Appointment
  alias Chironium.Scheduling.Attendee
  alias Chironium.Scheduling.Schedule
  alias Chironium.Scheduling.Series
  alias Chironium.Scheduling.Service
  alias Chironium.Scheduling.Switch
  alias Chironium.Seed.Tenant

  @hours for weekday <- 1..5,
             {from, to} <- [{~T[09:00:00], ~T[13:00:00]}, {~T[14:00:00], ~T[18:00:00]}],
             do: %{weekday: weekday, starts_at: from, ends_at: to}

  @doc """
  Fills the next two weeks with appointments, without emailing the sample
  patients: their addresses are invented, but could belong to someone.
  """
  def seed(tenant, patients) do
    {:ok, organization_id} = Authorization.organization_id_from_tenant(tenant)
    organization = Ash.get!(Organization, organization_id, authorize?: false)
    {:ok, _organization} = Switch.set(organization.slug, true)

    opts = [{:context, %{shared: %{skip_emails?: true}}} | Tenant.ash_opts(tenant)]
    staff = open_staff(opts)

    [room, studio] =
      for name <- ["Room 1", "Studio"],
          do: create!(Schedule, :create, %{name: name, kind: :room}, opts)

    staff_ids = Enum.map(staff, & &1.id)

    consultation =
      service!(
        "Nutrition consultation",
        %{duration_minutes: 45, cleanup_minutes: 15},
        staff_ids,
        opts
      )

    follow_up = service!("Follow-up", %{duration_minutes: 30}, staff_ids ++ [room.id], opts)

    yoga =
      service!(
        "Yoga class",
        %{duration_minutes: 60, places: 12},
        [hd(staff_ids), studio.id],
        opts
      )

    days = working_days(tenant)
    seed_individual(days, staff, [consultation, follow_up], patients, tenant, opts)
    seed_group(days, hd(staff), yoga, patients, tenant, opts)
    :ok
  end

  defp open_staff(opts) do
    Schedule
    |> Ash.read!(opts)
    |> Enum.filter(&(&1.kind == :staff))
    |> Enum.map(fn schedule ->
      schedule
      |> Ash.Changeset.for_update(:set_working_hours, %{working_hours: @hours}, opts)
      |> Ash.update!()
    end)
  end

  defp service!(name, params, schedule_ids, opts) do
    create!(Service, :create, Map.merge(params, %{name: name, schedule_ids: schedule_ids}), opts)
  end

  # The next ten weekdays, so the demo's calendar is never empty.
  defp working_days(tenant) do
    tenant
    |> OrganizationCalendar.today()
    |> Date.add(1)
    |> Stream.iterate(&Date.add(&1, 1))
    |> Stream.filter(&(Date.day_of_week(&1) <= 5))
    |> Enum.take(10)
  end

  defp seed_individual(days, staff, services, patients, tenant, opts) do
    for day <- days, schedule <- staff, hour <- Enum.take_random([9, 10, 11, 14, 15], 3) do
      # A room can be taken by a colleague at the same time; that slot just stays free.
      Appointment
      |> Ash.Changeset.for_create(
        :book,
        %{
          service_id: Enum.random(services).id,
          schedule_id: schedule.id,
          client_id: Enum.random(patients).id,
          starts_at: at(day, hour, tenant)
        },
        opts
      )
      |> Ash.create()
    end
  end

  defp seed_group([first_day | _], schedule, yoga, patients, tenant, opts) do
    starts = for week <- 0..3, do: first_day |> Date.add(week * 7) |> at(17, tenant)

    series =
      create!(
        Series,
        :book,
        %{service_id: yoga.id, schedule_id: schedule.id, starts_at: starts, interval_weeks: 1},
        opts
      )

    for session <- Ash.load!(series, :appointments, opts).appointments,
        patient <- Enum.take_random(patients, Enum.random(3..8)) do
      create!(Attendee, :join, %{appointment_id: session.id, client_id: patient.id}, opts)
    end
  end

  defp at(day, hour, tenant) do
    day
    |> NaiveDateTime.new!(Time.new!(hour, 0, 0))
    |> AshBookings.LocalTime.boundary(OrganizationCalendar.time_zone(tenant))
  end

  defp create!(resource, action, params, opts),
    do: resource |> Ash.Changeset.for_create(action, params, opts) |> Ash.create!()
end

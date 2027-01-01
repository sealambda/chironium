defmodule Chironium.SchedulingFixtures do
  @moduledoc "Builds organizations with scheduling on, and what they need to book appointments."

  import Chironium.Generator

  require Ash.Query

  alias Chironium.Accounts.ActorResolver
  alias Chironium.QuestionnaireRequestFixtures
  alias Chironium.Scheduling.Allocation
  alias Chironium.Scheduling.Appointment
  alias Chironium.Scheduling.Attendee
  alias Chironium.Scheduling.Closure
  alias Chironium.Scheduling.PublicBooking
  alias Chironium.Scheduling.Schedule
  alias Chironium.Scheduling.Series
  alias Chironium.Scheduling.Service
  alias Chironium.Scheduling.Switch

  @time_zone "Europe/Madrid"

  @doc "An organization in Madrid with scheduling on."
  def scheduling_context(opts \\ []) do
    owner = generate(user())
    timezone = Keyword.get(opts, :timezone, @time_zone)
    organization = generate(organization(actor: owner, timezone: timezone))
    {:ok, organization} = Switch.set(organization.slug, true)
    %{owner: owner, organization: organization, tenant: "org_#{organization.id}"}
  end

  @doc "A practitioner open every day from 9:00 to 17:00. Returns their schedule."
  def staff(ctx, name \\ "Dr. Meier", hours \\ all_week()) do
    practitioner =
      create!(ctx, Chironium.Health.Practitioner, :create, %{name: [%{text: name}], active: true})

    Schedule
    |> Ash.Query.filter(practitioner_id == ^practitioner.id)
    |> Ash.read_one!(opts(ctx))
    |> set_hours(ctx, hours)
  end

  def set_hours(schedule, ctx, hours),
    do: update!(ctx, schedule, :set_working_hours, %{working_hours: hours})

  def room(ctx, name \\ "Room 1", kind \\ :room),
    do: create!(ctx, Schedule, :create, %{name: name, kind: kind})

  def all_week(from \\ ~T[09:00:00], to \\ ~T[17:00:00]),
    do: for(weekday <- 1..7, do: %{weekday: weekday, starts_at: from, ends_at: to})

  @doc "An hour-long individual service, provided by the given schedules."
  def service(ctx, schedules, params \\ %{}) do
    defaults = %{name: "Consultation", duration_minutes: 60}
    params = defaults |> Map.merge(params) |> Map.put(:schedule_ids, Enum.map(schedules, & &1.id))
    create!(ctx, Service, :create, params)
  end

  @doc "An online service, with a video room for each practitioner in `links`."
  def online_service(ctx, links, params \\ %{}) do
    video_links = for {schedule, url} <- links, do: %{schedule_id: schedule.id, url: url}
    params = Map.merge(%{online: true, video_links: video_links}, params)
    service(ctx, Enum.map(links, &elem(&1, 0)), params)
  end

  def close(ctx, from, to, schedule \\ nil) do
    create!(ctx, Closure, :create, %{
      starts_at: from,
      ends_at: to,
      schedule_id: schedule && schedule.id
    })
  end

  def patient(ctx, email \\ "ana@example.com", given \\ "Ana", family \\ "López") do
    telecom = if email, do: [%{system: :email, value: email, use: :home}], else: []

    create!(ctx, Chironium.Health.Patient, :create_patient_with_person, %{
      person: %{name: [%{given: [given], family: family}], telecom: telecom}
    })
  end

  @doc "The signed-in user behind a staff schedule, as an actor."
  def actor_for(ctx, schedule) do
    user = generate(user())

    Chironium.Accounts.OrganizationUsers
    |> Ash.Changeset.for_create(
      :create,
      %{organization_id: ctx.organization.id, user_id: user.id, role: :member},
      authorize?: false
    )
    |> Ash.create!()

    create!(ctx, Chironium.Accounts.PrincipalGrant, :create, %{
      user_id: user.id,
      principal_type: :practitioner,
      principal_id: schedule.practitioner_id,
      active: true
    })

    ActorResolver.resolve(user, ctx.tenant, principal_types: [:practitioner])
  end

  defdelegate practitioner_actor(ctx, patient), to: QuestionnaireRequestFixtures

  @doc "A local date some days from now."
  def day(days \\ 7, time_zone \\ @time_zone),
    do: time_zone |> DateTime.now!() |> DateTime.to_date() |> Date.add(days)

  @doc "The instant of a local time, some days from now."
  def at(time, days \\ 7), do: on(day(days), time)

  def on(date, time, time_zone \\ @time_zone) do
    {:ok, instant} =
      date |> NaiveDateTime.new!(time) |> AshBookings.LocalTime.to_instant(time_zone)

    instant
  end

  @doc "Books as `actor`, or without authorization."
  def book(ctx, service, params, actor \\ nil) do
    params =
      params
      |> Map.new()
      |> Map.put(:service_id, service.id)
      |> ids(:schedule, :schedule_id)
      |> ids(:client, :client_id)

    run(ctx, Appointment, :book, params, actor)
  end

  def book!(ctx, service, params), do: ok!(book(ctx, service, params))

  def book_series(ctx, service, params, actor \\ nil) do
    params =
      params
      |> Map.new()
      |> Map.put(:service_id, service.id)
      |> ids(:schedule, :schedule_id)
      |> ids(:client, :client_id)

    run(ctx, Series, :book, params, actor)
  end

  def add_client(ctx, session, patient, params \\ %{}, actor \\ nil) do
    params = Map.merge(params, %{appointment_id: session.id, client_id: patient.id})
    run(ctx, Attendee, :join, params, actor)
  end

  def preview_versions(appointments), do: Enum.map(appointments, &Map.take(&1, [:id, :version]))

  def move(ctx, appointment, params, actor \\ nil) do
    params = params |> Map.new() |> ids(:schedule, :schedule_id)
    change(ctx, appointment, :move, Map.put_new(params, :version, appointment.version), actor)
  end

  def cancel(ctx, record, params \\ %{}, actor \\ nil),
    do: change(ctx, record, :cancel, Map.put_new(params, :version, record.version), actor)

  def mark(ctx, attendee, status, actor \\ nil),
    do: change(ctx, attendee, :mark, %{status: status, version: attendee.version}, actor)

  def change(ctx, record, action, params, actor \\ nil) do
    record |> Ash.Changeset.for_update(action, params, opts(ctx, actor)) |> Ash.update()
  end

  @doc "Calls an action of the public booking page."
  def visit(ctx, action, params) do
    PublicBooking
    |> Ash.ActionInput.for_action(
      action,
      Map.put_new(params, :organization, to_string(ctx.organization.slug)),
      context: %{client_ip: "203.0.113.#{System.unique_integer([:positive])}"}
    )
    |> Ash.run_action()
  end

  def free_times(ctx, params, actor \\ nil) do
    Appointment
    |> Ash.ActionInput.for_action(:free_times, Map.new(params), opts(ctx, actor))
    |> Ash.run_action!()
  end

  @doc "Local start times offered to staff on a date, as \"HH:MM\"."
  def free_starts(ctx, service, date, params \\ %{}) do
    ctx
    |> free_times(Map.merge(params, %{service_id: service.id, from: date, to: date}))
    |> Enum.map(&clock(&1.starts_at))
  end

  def clock(instant, time_zone \\ @time_zone),
    do: instant |> DateTime.shift_zone!(time_zone) |> Calendar.strftime("%H:%M")

  def attendees(ctx, appointment) do
    Attendee
    |> Ash.Query.filter(appointment_id == ^appointment.id)
    |> Ash.Query.sort(:inserted_at)
    |> Ash.read!(opts(ctx))
  end

  def active_allocations(ctx, appointment) do
    Allocation
    |> Ash.Query.filter(appointment_id == ^appointment.id and active == true)
    |> Ash.Query.load(:schedule)
    |> Ash.read!(opts(ctx))
  end

  def all_patients(ctx),
    do: Ash.read!(Chironium.Health.Patient, opts(ctx) ++ [page: [limit: 50]]).results

  def reload(ctx, record), do: Ash.get!(record.__struct__, record.id, opts(ctx))
  def count(ctx, resource), do: resource |> Ash.read!(opts(ctx)) |> length()

  @doc "The code of the booking rule that refused a request."
  def error_code({:error, %{errors: errors}}) do
    Enum.find_value(errors, fn
      %AshBookings.Error{code: code} -> code
      _other -> nil
    end)
  end

  def error_code(_result), do: nil

  def create!(ctx, resource, action, params), do: ok!(run(ctx, resource, action, params, nil))
  def update!(ctx, record, action, params), do: ok!(change(ctx, record, action, params))

  def opts(ctx, actor \\ nil)
  def opts(ctx, nil), do: [tenant: ctx.tenant, authorize?: false]
  def opts(ctx, actor), do: [tenant: ctx.tenant, actor: actor]

  defp run(ctx, resource, action, params, actor),
    do: resource |> Ash.Changeset.for_create(action, params, opts(ctx, actor)) |> Ash.create()

  defp ids(params, key, id_key) do
    case Map.pop(params, key) do
      {nil, params} -> params
      {record, params} -> Map.put(params, id_key, record.id)
    end
  end

  defp ok!({:ok, record}), do: record
  defp ok!({:error, error}), do: raise(error)
end

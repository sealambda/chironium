defmodule AshBookings.Rules do
  @moduledoc "The limits a service puts on clients who book or cancel online. Staff skip them."

  alias AshBookings.Error
  alias AshBookings.LocalTime
  alias AshBookings.Scope

  @doc "Whether clients book times of this service themselves. Group sessions are scheduled by staff."
  def client_bookable?(service), do: not service.staff_only and service.places == 1

  @doc "Whether clients can book `service` with this schedule. Only staff can be held back."
  def offered?(%Scope{} = scope, service, schedule),
    do: schedule.kind != :staff or scope.offered?.(service, schedule)

  @doc "The first and last instant at which a client can start an appointment."
  def client_window(%Scope{} = scope, service) do
    last_day =
      scope.now |> LocalTime.to_date(scope.time_zone) |> Date.add(service.horizon_days)

    {_start, latest} = LocalTime.days(last_day, last_day, scope.time_zone)
    {DateTime.add(scope.now, service.minimum_notice_minutes, :minute), latest}
  end

  @doc "Whether `starts_at` lies in the window from `client_window/2`."
  def within?(starts_at, {earliest, latest}),
    do: not DateTime.before?(starts_at, earliest) and DateTime.before?(starts_at, latest)

  @doc "The last instant at which a client can cancel online."
  def cancellation_deadline(appointment, service),
    do: DateTime.add(appointment.starts_at, -service.cancellation_notice_minutes, :minute)

  def check_cancellation(appointment, service, now) do
    if DateTime.after?(now, cancellation_deadline(appointment, service)),
      do: {:error, Error.exception(code: :too_late_to_cancel)},
      else: :ok
  end
end

defmodule Chironium.Scheduling do
  @moduledoc """
  Appointments of an organization's patients. See docs/scheduling.md.

  `AshBookings` provides the booking behavior. These resources add
  Chironium's tables, permissions, history and API.
  """

  use Ash.Domain,
    otp_app: :chironium,
    extensions: [AshGraphql.Domain, AshAdmin.Domain, AshPaperTrail.Domain]

  admin do
    show? true
  end

  paper_trail do
    include_versions? true
  end

  resources do
    resource Chironium.Scheduling.Allocation
    resource Chironium.Scheduling.Appointment
    resource Chironium.Scheduling.Attendee
    resource Chironium.Scheduling.Closure
    resource Chironium.Scheduling.PublicBooking
    resource Chironium.Scheduling.Schedule
    resource Chironium.Scheduling.Series
    resource Chironium.Scheduling.Service
    resource Chironium.Scheduling.ServiceSchedule
    resource Chironium.Scheduling.WorkingHours
  end
end

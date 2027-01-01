defmodule Chironium.Scheduling.Appointment do
  @moduledoc """
  A booking of a service, for one patient or for a group.

  https://hl7.org/fhir/R4/appointment.html
  """

  use Chironium.Scheduling.Resource, type: :appointment

  use AshBookings.Appointment,
    service: Chironium.Scheduling.Service,
    service_read_action: :read_including_archived,
    series: Chironium.Scheduling.Series,
    attendee: Chironium.Scheduling.Attendee,
    allocation: Chironium.Scheduling.Allocation,
    time_zone: &Chironium.Accounts.OrganizationCalendar.time_zone/1,
    listener: Chironium.Scheduling.BookingListener,
    keep: [:online],
    authorize_series: &Chironium.Scheduling.StaffAccess.authorize_series/2,
    offered?: &Chironium.Scheduling.VideoLink.offered?/2

  postgres do
    table "appointments"

    custom_indexes do
      index [:starts_at]
      index [:series_id]
    end
  end

  graphql do
    queries do
      get :get_appointment, :read
      action :free_times, :free_times
      action :calendar_times, :calendar_times
      action :preview_series, :preview_series
    end

    mutations do
      create :book_appointment, :book
      update :move_appointment, :move
      update :cancel_appointment, :cancel
    end
  end

  actions do
    defaults [:read]
  end

  policies do
    policy action_type(:read) do
      authorize_if Chironium.Scheduling.Checks.AppointmentVisibleToActor
    end

    policy action([:free_times, :calendar_times, :preview_series]) do
      authorize_if Chironium.Accounts.Checks.StaffActor
    end

    policy action(:book) do
      authorize_if Chironium.Scheduling.Checks.TargetsOwnSchedule
    end

    policy action(:move) do
      forbid_unless {Chironium.Scheduling.Checks.TargetsOwnSchedule, optional?: true}
      authorize_if Chironium.Scheduling.Checks.OnOwnSchedule
    end

    policy action(:cancel) do
      authorize_if Chironium.Scheduling.Checks.OnOwnSchedule
    end

    # The library and the public booking page run these without authorization.
    policy action([:book_online, :book_in_series, :reschedule, :mark_cancelled, :set_status]) do
      forbid_if always()
    end
  end

  attributes do
    attribute :online, :boolean do
      description "Takes place by video call, as the service did when it was booked"
      allow_nil? false
      public? true
      default false
    end
  end

  calculations do
    calculate :video_url, :string, Chironium.Scheduling.Calculations.VideoUrl do
      description "Where to join an online appointment"
      public? true
    end
  end

  validations do
    validate Chironium.Scheduling.Validations.ClientVisibleToActor, on: [:create]
  end
end

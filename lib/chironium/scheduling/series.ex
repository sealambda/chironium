defmodule Chironium.Scheduling.Series do
  @moduledoc "Appointments booked together, such as \"every Tuesday at 18:00, 10 times\"."

  use Chironium.Scheduling.Resource, type: :appointment_series
  use AshBookings.Series, appointment: Chironium.Scheduling.Appointment

  postgres do
    table "appointment_series"
  end

  graphql do
    mutations do
      create :book_appointment_series, :book
    end
  end

  actions do
    defaults [:read]
  end

  policies do
    policy action_type(:read) do
      authorize_if Chironium.Accounts.Checks.StaffActor
    end

    policy action(:book) do
      authorize_if Chironium.Scheduling.Checks.TargetsOwnSchedule
    end
  end

  validations do
    validate Chironium.Scheduling.Validations.ClientVisibleToActor, on: [:create]
  end
end

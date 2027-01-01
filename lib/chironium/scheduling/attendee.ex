defmodule Chironium.Scheduling.Attendee do
  @moduledoc "One patient's place in an appointment."

  use Chironium.Scheduling.Resource, type: :attendee

  use AshBookings.Attendee,
    appointment: Chironium.Scheduling.Appointment,
    client: {:patient, Chironium.Health.Patient}

  postgres do
    table "attendees"

    custom_indexes do
      index [:patient_id]
    end
  end

  graphql do
    queries do
      list :list_patient_attendances, :for_patient, paginate_with: nil
    end

    mutations do
      create :add_attendee, :join
      update :mark_attendee, :mark
      update :cancel_attendee, :cancel
    end
  end

  actions do
    defaults [:read]

    read :for_patient do
      description "A patient's upcoming and past appointments, latest first."
      argument :patient_id, :uuid, allow_nil?: false
      filter expr(patient_id == ^arg(:patient_id))
      prepare build(sort: ["appointment.starts_at": :desc])
    end

    update :set_contact_email do
      description "Internal: keeps the address the patient booked with."
      accept [:contact_email]
    end
  end

  policies do
    policy action_type(:read) do
      authorize_if {Chironium.Health.Checks.PatientSubjectVisibleToActor, relationship: :patient}
    end

    policy action(:join) do
      authorize_if Chironium.Scheduling.Checks.JoinsOwnSession
    end

    policy action([:mark, :cancel]) do
      authorize_if {Chironium.Scheduling.Checks.OnOwnSchedule, through: :appointment}
    end

    # The library and the public booking page run these without authorization.
    policy action([
             :create,
             :join_online,
             :cancel_online,
             :expect_again,
             :release,
             :set_contact_email,
             :transfer
           ]) do
      forbid_if always()
    end
  end

  changes do
    # Two transfers can start from the same record. Increment the stored revision
    # so the second transfer also revokes links issued after the first.
    change atomic_update(:link_revision, expr(link_revision + 1)),
      on: [:update],
      where: action_is(:transfer)
  end

  attributes do
    attribute :link_revision, :integer, allow_nil?: false, default: 0

    attribute :contact_email, :string do
      description "The address given when booking online, which gets this appointment's emails"
      sensitive? true
    end
  end

  validations do
    validate Chironium.Scheduling.Validations.ClientVisibleToActor, on: [:create]
  end
end

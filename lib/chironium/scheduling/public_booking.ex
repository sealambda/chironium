defmodule Chironium.Scheduling.PublicBooking do
  @moduledoc """
  What the public booking page can do, without an account.

  Every action names the organization by its slug and answers "not found" while
  scheduling is off there. Results hold only what the page shows: never who
  booked, and never whether the visitor is already a patient.
  """

  use Ash.Resource,
    otp_app: :chironium,
    domain: Chironium.Scheduling,
    authorizers: [Ash.Policy.Authorizer],
    extensions: [AshGraphql.Resource]

  alias Chironium.Scheduling.PublicBooking.Actions
  alias Chironium.Scheduling.PublicBooking.Types

  graphql do
    queries do
      action :booking_page, :page
      action :booking_free_times, :free_times
      action :booking_sessions, :sessions
    end

    mutations do
      action :book_online, :book
    end
  end

  resource do
    require_primary_key? false
  end

  actions do
    action :page, Types.Page do
      description "The organization and the services clients can book online."
      argument :organization, :string, allow_nil?: false
      run Actions.Page
    end

    action :free_times, {:array, Types.Time} do
      description "Free times for an individual service, between two dates."
      argument :organization, :string, allow_nil?: false
      argument :service_id, :uuid, allow_nil?: false
      argument :schedule_id, :uuid, description: "A practitioner; without one, anyone available"
      argument :from, :date, allow_nil?: false
      argument :to, :date, allow_nil?: false
      run Actions.FreeTimes
    end

    action :sessions, {:array, Types.Session} do
      description "Upcoming sessions of a group service, with the places left."
      argument :organization, :string, allow_nil?: false
      argument :service_id, :uuid, allow_nil?: false
      argument :schedule_id, :uuid, description: "A practitioner; without one, anyone"
      run Actions.Sessions
    end

    action :book, Types.Confirmation do
      description "Books a free time, or a place in a group session."
      # One transaction, so a refused booking leaves no new patient behind.
      transaction? true
      touches_resources [Chironium.Scheduling.Appointment]
      argument :organization, :string, allow_nil?: false
      argument :request_id, :uuid, allow_nil?: false

      argument :service_id, :uuid, description: "With `starts_at`, for an individual appointment"
      argument :starts_at, :utc_datetime
      argument :schedule_id, :uuid
      argument :session_id, :uuid, description: "For a place in a group session"

      argument :given_name, :string, allow_nil?: false, constraints: [max_length: 100]
      argument :family_name, :string, allow_nil?: false, constraints: [max_length: 100]

      argument :email, :string do
        allow_nil? false
        constraints max_length: 254, match: ~r/\A[^\s@]+@[^\s@]+\.[^\s@]+\z/
      end

      argument :phone, :string, constraints: [max_length: 32]
      run Actions.Book
    end
  end

  policies do
    policy always() do
      description """
      Open to everyone on the booking page. The actions check that the organization
      offers booking.
      """

      authorize_if Chironium.Scheduling.Checks.FromBookingPage
    end
  end
end

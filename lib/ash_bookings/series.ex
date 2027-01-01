defmodule AshBookings.Series do
  @moduledoc """
  Links the appointments created together by a repeat. Each one is a normal
  appointment that can be moved or cancelled on its own.

      use AshBookings.Series, appointment: MyApp.Appointment
  """

  defmacro __using__(opts) do
    quote do
      actions do
        create :book do
          description "Books every given start, all at once or not at all."
          accept [:interval_weeks, :request_id]
          argument :service_id, :uuid, allow_nil?: false
          argument :schedule_id, :uuid

          argument :staff_id, :uuid do
            description "The staff member for every date; without one, whoever is free on most"
          end

          argument :client_id, :uuid

          argument :starts_at, {:array, :utc_datetime} do
            description "The dates to book, after skipping or changing those that are not free"
            allow_nil? false
            constraints min_length: 1, max_length: 52
          end

          change AshBookings.Changes.BookSeries
        end
      end

      attributes do
        attribute :interval_weeks, :integer do
          allow_nil? false
          public? true
          default 1
          constraints min: 1, max: 12
        end

        attribute :request_id, :uuid
      end

      relationships do
        has_many :appointments, unquote(opts[:appointment]) do
          public? true
          destination_attribute :series_id
          sort starts_at: :asc
        end
      end

      identities do
        identity :unique_request, [:request_id]
      end
    end
  end
end

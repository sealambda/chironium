defmodule AshBookings.Appointment do
  @moduledoc """
  A booked service, with a start, an end, places and a status. A group session
  is one appointment with several places.

      use AshBookings.Appointment,
        service: MyApp.Service,
        series: MyApp.Series,
        attendee: MyApp.Attendee,
        allocation: MyApp.Allocation,
        time_zone: &MyApp.Settings.time_zone/1,
        listener: MyApp.BookingEmails

  Pass `service_read_action` when deleted services should keep their name on
  existing appointments, and `keep` with the names of the application's own service
  fields that each appointment keeps as they were when it was booked. The
  appointment needs attributes with the same names.

  Pass `offered?`, a function that takes a service and a staff member's schedule, to
  hide that combination from clients. Staff can still book it.

  For a series edit, pass the IDs and versions from the preview in `expected_series`.
  The optional `authorize_series` callback receives the locked appointments and
  scope and must return `:ok` or `{:error, reason}`.

  The `:book`, `:book_online`, `:move` and `:cancel` actions are for the
  application's API. The rest are internal.
  """

  defmacro __using__(opts) do
    offered? = opts[:offered?] || quote(do: fn _service, _schedule -> true end)

    quote do
      @doc false
      def __ash_bookings__,
        do: %{
          time_zone: unquote(opts[:time_zone]),
          listener: unquote(opts[:listener]),
          keep: unquote(opts[:keep] || []),
          offered?: unquote(offered?),
          authorize_series: unquote(opts[:authorize_series])
        }

      unquote(booking_actions())
      unquote(changing_actions())
      unquote(calculating_actions())

      attributes do
        attribute :starts_at, :utc_datetime, allow_nil?: false, public?: true
        attribute :ends_at, :utc_datetime, allow_nil?: false, public?: true
        attribute :places, :integer, allow_nil?: false, public?: true, default: 1

        attribute :status, AshBookings.Types.AppointmentStatus do
          allow_nil? false
          public? true
          default :booked
        end

        attribute :version, :integer do
          description "Changes with every edit, so that simultaneous edits are noticed"
          allow_nil? false
          public? true
          default 1
        end

        attribute :request_id, :uuid do
          description "Chosen by the caller; sending the same one again books nothing new"
        end
      end

      relationships do
        belongs_to :service, unquote(opts[:service]) do
          allow_nil? false
          public? true
          attribute_public? true
          read_action unquote(opts[:service_read_action])
        end

        belongs_to :series, unquote(opts[:series]), public?: true, attribute_public?: true

        has_many :attendees, unquote(opts[:attendee]) do
          public? true
          destination_attribute :appointment_id
        end

        has_many :allocations, unquote(opts[:allocation]) do
          public? true
          destination_attribute :appointment_id
        end
      end

      calculations do
        calculate :places_left, :integer, expr(^ref(:places) - ^ref(:places_taken)), public?: true
      end

      aggregates do
        count :places_taken, :attendees do
          filter expr(^ref(:status) != :cancelled)
          public? true
          # Everyone who sees a session sees how full it is, but not who comes.
          authorize? false
        end
      end

      identities do
        identity :unique_request, [:request_id]
      end
    end
  end

  defp booking_actions do
    quote do
      actions do
        create :book do
          description "Books an appointment or schedules a group session, as staff."
          accept [:request_id]
          argument :service_id, :uuid, allow_nil?: false

          argument :schedule_id, :uuid do
            description "The staff member, room or equipment to book; without it, any free one"
          end

          argument :client_id, :uuid,
            description: "Required unless the service has several places"

          argument :starts_at, :utc_datetime, allow_nil?: false
          change {AshBookings.Changes.Book, audience: :staff}
        end

        create :book_online do
          description "Books an appointment as a client, within the service's rules."
          accept [:request_id]
          argument :service_id, :uuid, allow_nil?: false
          argument :schedule_id, :uuid
          argument :client_id, :uuid, allow_nil?: false
          argument :starts_at, :utc_datetime, allow_nil?: false
          change {AshBookings.Changes.Book, audience: :client}
        end

        create :book_in_series do
          description "Books one date of a series."
          accept [:series_id]
          argument :service_id, :uuid, allow_nil?: false
          argument :schedule_id, :uuid
          argument :staff_id, :uuid
          argument :client_id, :uuid
          argument :starts_at, :utc_datetime, allow_nil?: false
          change {AshBookings.Changes.Book, audience: :staff, announce?: false}
        end
      end
    end
  end

  defp changing_actions do
    quote do
      actions do
        update :move do
          description "Moves an appointment to another time or staff member."
          require_atomic? false
          accept []
          argument :starts_at, :utc_datetime, allow_nil?: false

          argument :schedule_id, :uuid,
            description: "The new staff member; without it, the same one"

          argument :scope, AshBookings.Types.SeriesScope, default: :one

          argument :expected_series, {:array, AshBookings.Types.AppointmentVersion} do
            description "All appointments shown in the series preview, including this one."
            constraints max_length: 52, nil_items?: false
          end

          argument :version, :integer, allow_nil?: false
          change AshBookings.Changes.Move
        end

        update :cancel do
          description "Cancels an appointment for every client."
          require_atomic? false
          accept []
          argument :scope, AshBookings.Types.SeriesScope, default: :one

          argument :expected_series, {:array, AshBookings.Types.AppointmentVersion} do
            description "All appointments shown in the series preview, including this one."
            constraints max_length: 52, nil_items?: false
          end

          argument :version, :integer, allow_nil?: false
          change AshBookings.Changes.Cancel
        end

        update :reschedule do
          description "Internal: moves a later appointment along with an earlier one."
          accept [:starts_at, :ends_at]
          change increment(:version)
        end

        update :mark_cancelled do
          description "Internal: cancels an appointment along with another one or its only client."
          accept []
          change set_attribute(:status, :cancelled)
          change increment(:version)
        end

        update :set_status do
          description "Internal: follows the clients' arrivals."
          accept [:status]
        end
      end
    end
  end

  defp calculating_actions do
    quote do
      actions do
        action :calendar_times, {:array, AshBookings.Types.CalendarTimes} do
          description "Available starts for each linked service in the seven days from the given date."

          argument :schedule_ids, {:array, :uuid},
            allow_nil?: false,
            constraints: [min_length: 1, nil_items?: false]

          argument :from, :date, allow_nil?: false
          run AshBookings.Actions.CalendarTimes
        end

        action :free_times, {:array, AshBookings.Types.FreeTime} do
          description "Free times for a new appointment, or for moving an existing one, as staff."
          argument :service_id, :uuid

          argument :appointment_id, :uuid,
            description: "The appointment to move, instead of a service"

          argument :schedule_id, :uuid

          argument :staff_id, :uuid,
            description: "The staff member, when `schedule_id` is a room or equipment"

          argument :from, :date, allow_nil?: false
          argument :to, :date, allow_nil?: false
          run AshBookings.Actions.FreeTimes
        end

        action :preview_series, {:array, AshBookings.Types.Occurrence} do
          description "The dates of a series, and which of them are not free."
          argument :service_id, :uuid, allow_nil?: false
          argument :schedule_id, :uuid
          argument :starts_at, :utc_datetime, allow_nil?: false
          argument :interval_weeks, :integer, allow_nil?: false, constraints: [min: 1, max: 12]
          argument :occurrences, :integer, allow_nil?: false, constraints: [min: 2, max: 52]
          run AshBookings.Actions.PreviewSeries
        end
      end
    end
  end
end

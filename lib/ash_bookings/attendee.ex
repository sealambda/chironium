defmodule AshBookings.Attendee do
  @moduledoc """
  One client's place in an appointment, with its own status.

  `client` names the relationship to the application's own client records:

      use AshBookings.Attendee,
        appointment: MyApp.Appointment,
        client: {:customer, MyApp.Customer}
  """

  defmacro __using__(opts) do
    {client, client_resource} = opts[:client]
    client_attribute = :"#{client}_id"

    quote do
      @doc false
      def __ash_bookings__, do: %{client_attribute: unquote(client_attribute)}

      actions do
        create :create do
          description "Internal: adds the client of a new appointment."
          primary? true
          accept [:appointment_id, unquote(client_attribute)]
        end

        create :join do
          description "Gives a client a place in a group session, as staff."
          accept [:request_id]
          argument :appointment_id, :uuid, allow_nil?: false
          argument :client_id, :uuid, allow_nil?: false
          change {AshBookings.Changes.Join, audience: :staff}
        end

        create :join_online do
          description "Books a place in a group session as a client."
          accept [:request_id]
          argument :appointment_id, :uuid, allow_nil?: false
          argument :client_id, :uuid, allow_nil?: false
          change {AshBookings.Changes.Join, audience: :client}
        end

        update :mark do
          description "Records whether the client arrived."
          require_atomic? false
          accept []

          argument :status, AshBookings.Types.AttendeeStatus, allow_nil?: false
          argument :version, :integer, allow_nil?: false

          # Cancelling also frees the place, so it has its own action.
          validate argument_in(:status, [:booked, :arrived, :no_show])
          change AshBookings.Changes.Mark
        end

        update :cancel do
          description "Cancels the client's place, as staff."
          require_atomic? false
          accept []
          argument :version, :integer, allow_nil?: false
          change {AshBookings.Changes.Leave, audience: :staff}
        end

        update :cancel_online do
          description "Cancels the client's own place, before the service's deadline."
          require_atomic? false
          accept []
          argument :version, :integer, allow_nil?: false
          change {AshBookings.Changes.Leave, audience: :client}
        end

        update :transfer do
          description "Internal: a repeated request corrected who the place is for."
          require_atomic? false
          accept []
          argument :client_id, :uuid, allow_nil?: false
          change AshBookings.Changes.Transfer
        end

        update :expect_again do
          description "Internal: clears a no-show when the appointment moves."
          accept []
          change set_attribute(:status, :booked)
          change increment(:version)
        end

        update :release do
          description "Internal: cancels the place along with its appointment."
          accept []
          change set_attribute(:status, :cancelled)
          change increment(:version)
        end
      end

      attributes do
        attribute :status, AshBookings.Types.AttendeeStatus do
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
        belongs_to :appointment, unquote(opts[:appointment]) do
          allow_nil? false
          public? true
          attribute_public? true
        end

        belongs_to unquote(client), unquote(client_resource) do
          allow_nil? false
          public? true
          attribute_public? true
        end
      end

      identities do
        identity :unique_request, [:request_id]

        identity :one_place_per_client, [:appointment_id, unquote(client_attribute)] do
          where expr(^ref(:status) != :cancelled)
        end
      end

      postgres do
        identity_wheres_to_sql one_place_per_client: "status <> 'cancelled'"
      end
    end
  end
end

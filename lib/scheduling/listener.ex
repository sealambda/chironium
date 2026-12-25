defmodule Scheduling.Listener do
  @moduledoc """
  Tells the application that appointments were booked, moved or cancelled.

  The callback runs inside the booking's transaction, so work it queues in the
  same database is undone together with a failed booking.
  """

  defmodule Event do
    @moduledoc """
    One announcement. A series, or a change to "this one and all later ones",
    is a single event with several `appointments`, whose `allocations` and
    their `schedule` are loaded. `attendees` are the clients it concerns, and
    `shared` is the shared Ash context of the action. `new_time?` is false when
    only the staff member or room changed. `new_staff` has the IDs of the
    appointments that got another staff member.
    """
    @enforce_keys [:type, :appointments, :attendees, :tenant]
    defstruct [
      :type,
      :appointments,
      :attendees,
      :tenant,
      :actor,
      shared: %{},
      new_time?: true,
      new_staff: []
    ]

    @type t :: %__MODULE__{type: :booked | :moved | :cancelled}
  end

  @callback handle_event(Event.t()) :: :ok | {:error, term()}

  alias Scheduling.Scope

  @doc false
  def announce(type, appointments, attendees, scope, opts \\ [])
  def announce(_type, [], _attendees, _scope, _opts), do: :ok

  def announce(type, appointments, attendees, %Scope{} = scope, opts) do
    scope.listener.handle_event(%Event{
      type: type,
      appointments: Ash.load!(appointments, [allocations: :schedule], Scope.opts(scope)),
      attendees: attendees,
      tenant: scope.tenant,
      actor: scope.actor,
      shared: scope.shared,
      new_time?: Keyword.get(opts, :new_time?, true),
      new_staff: Keyword.get(opts, :new_staff, [])
    })
  end
end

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
    `shared` is the shared Ash context of the action.
    """
    @enforce_keys [:type, :appointments, :attendees, :tenant]
    defstruct [:type, :appointments, :attendees, :tenant, :actor, shared: %{}]

    @type t :: %__MODULE__{type: :booked | :moved | :cancelled}
  end

  @callback handle_event(Event.t()) :: :ok | {:error, term()}

  alias Scheduling.Scope

  @doc false
  def announce(_type, [], _attendees, _scope), do: :ok

  def announce(type, appointments, attendees, %Scope{} = scope) do
    scope.listener.handle_event(%Event{
      type: type,
      appointments: Ash.load!(appointments, [allocations: :schedule], Scope.opts(scope)),
      attendees: attendees,
      tenant: scope.tenant,
      actor: scope.actor,
      shared: scope.shared
    })
  end
end

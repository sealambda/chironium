defmodule Chironium.Notifications.Channels.Email do
  @moduledoc """
  Email delivery channel. Enqueues an Oban job for async sending.
  """

  alias Chironium.Workers.NotificationEmailWorker

  @doc "Enqueue an email notification for delivery, now or at `scheduled_at`. `unique` is Oban's option."
  @spec deliver(atom(), map(), keyword()) :: :ok
  def deliver(event, params, opts \\ []) when is_atom(event) do
    %{type: Atom.to_string(event), params: stringify_keys(params)}
    |> NotificationEmailWorker.new(Keyword.take(opts, [:scheduled_at, :unique]))
    |> Oban.insert!()

    :ok
  end

  # Oban serializes args as JSON, so keys must be strings.
  defp stringify_keys(map) do
    Map.new(map, fn {k, v} -> {to_string(k), v} end)
  end
end

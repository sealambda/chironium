defmodule Chironium.Accounts.PrincipalResolver do
  @moduledoc """
  Behaviour for resolving a domain principal from a PrincipalGrant.

  Each domain that exposes principal types implements this behaviour and
  registers itself in application config under
  `config :chironium, Chironium.Accounts.ActorResolver`.

  This keeps the Accounts domain decoupled from downstream domains
  (Health, CRM, etc.) while still supporting polyglot principal resolution.
  """

  @doc """
  Loads a principal by ID and attaches audit metadata.

  `principal_id` is the primary key of the first matching grant.
  `all_ids` contains all active grant IDs for the same principal type
  (useful for multi-practitioner users). `user` is the authenticated
  `%User{}` — implementations should store it as metadata on the returned
  struct so audit trails can reference the underlying human.

  Returns `{:ok, principal_struct}` on success or `:error` when the
  principal cannot be found (e.g. soft-deleted).
  """
  @callback resolve(
              principal_id :: String.t(),
              all_ids :: [String.t()],
              user :: struct(),
              tenant :: String.t()
            ) :: {:ok, struct()} | :error

  @doc """
  Winds down principals whose last grant is being removed, inside the caller's
  transaction. `successor_id` names a principal of the same type that takes
  over their responsibilities, or is `nil` when nobody does. `actor` is whoever
  removes the grants, for the audit trail.

  Optional: a principal type with nothing to wind down omits it.
  """
  @callback release(
              principal_ids :: [String.t()],
              successor_id :: String.t() | nil,
              actor :: struct(),
              tenant :: String.t()
            ) :: :ok | {:error, term()}

  @doc """
  Brings back released principals when a member is granted them or accepts an
  invitation to act as them, inside the caller's transaction. Those still in use
  stay as they are. `actor` is whoever grants or accepts, for the audit trail.

  Optional: a principal type that is never released omits it.
  """
  @callback restore(principal_ids :: [String.t()], actor :: struct(), tenant :: String.t()) ::
              :ok

  @optional_callbacks release: 4, restore: 3
end

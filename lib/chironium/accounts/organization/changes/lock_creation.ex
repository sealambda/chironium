defmodule Chironium.Accounts.Organization.Changes.LockCreation do
  @moduledoc """
  Makes organizations that are created at the same moment wait for each other.

  Creating one also creates its schema, whose foreign keys lock shared tables
  such as `users`. Two at once could each hold a lock the other needs, and
  PostgreSQL would cancel one. The lock ends with the transaction.
  """

  use Ash.Resource.Change

  alias Chironium.Repo

  @impl true
  def change(changeset, _opts, _context) do
    # Before the insert, which already locks `organizations`.
    Ash.Changeset.before_action(changeset, fn changeset ->
      Repo.query!("SELECT pg_advisory_xact_lock(hashtext('create_organization'))")
      changeset
    end)
  end
end

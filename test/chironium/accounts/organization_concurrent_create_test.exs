defmodule Chironium.Accounts.OrganizationConcurrentCreateTest do
  @moduledoc """
  Creates organizations from many processes at once. The connections commit for
  real, unlike in other tests, because only separate transactions can deadlock.
  """

  use ExUnit.Case, async: false

  import Chironium.Generator

  alias Chironium.Accounts.Organization
  alias Chironium.Repo
  alias Ecto.Adapters.SQL.Sandbox

  setup do
    :ok = Sandbox.mode(Repo, :auto)

    on_exit(fn ->
      for tenant <- Repo.all_tenants(), do: Repo.query!(~s(DROP SCHEMA "#{tenant}" CASCADE))
      # Nothing else commits to this database, so it is empty between tests.
      Repo.query!("TRUNCATE organizations, users, oban_jobs CASCADE")
      Sandbox.mode(Repo, :manual)
    end)
  end

  test "organizations created at the same moment don't deadlock" do
    results =
      1..4
      |> Enum.map(&{&1, generate(user())})
      |> Task.async_stream(
        fn {n, owner} ->
          Organization
          |> Ash.Changeset.for_create(:create, %{name: "Clinic #{n}", slug: "clinic-#{n}"},
            actor: owner
          )
          |> Ash.create()
        end,
        max_concurrency: 4,
        timeout: 50_000
      )
      |> Enum.map(fn {:ok, result} -> result end)

    assert [{:ok, _}, {:ok, _}, {:ok, _}, {:ok, _}] = results
    assert length(Repo.all_tenants()) == 4
  end
end

defmodule Chironium.Scheduling.ConcurrencyTest do
  @moduledoc """
  Books from many processes at once. The connections commit for real, unlike in
  other tests, because rows can only conflict between separate transactions.
  """

  use ExUnit.Case, async: false

  import Chironium.SchedulingFixtures

  alias Chironium.Repo
  alias Chironium.Scheduling.Appointment
  alias Ecto.Adapters.SQL.Sandbox

  @clients 12

  setup do
    :ok = Sandbox.mode(Repo, :auto)
    ctx = scheduling_context()

    on_exit(fn ->
      Repo.query!(~s(DROP SCHEMA IF EXISTS "#{ctx.tenant}" CASCADE))
      # Nothing else commits to this database, so it is empty between tests.
      Repo.query!("TRUNCATE organizations, users, oban_jobs CASCADE")
      Sandbox.mode(Repo, :manual)
    end)

    staff = staff(ctx)

    patients =
      for n <- 1..@clients, do: patient(ctx, "client#{n}@example.com", "Client", "Number #{n}")

    Map.merge(ctx, %{staff: staff, patients: patients})
  end

  defp all_at_once(items, fun) do
    items
    |> Task.async_stream(fun, max_concurrency: length(items), timeout: 60_000)
    |> Enum.map(fn {:ok, result} -> result end)
  end

  defp successes(results), do: Enum.count(results, &match?({:ok, _}, &1))

  test "when many clients book the same time, exactly one gets it", ctx do
    service = service(ctx, [ctx.staff, room(ctx)])

    results =
      all_at_once(ctx.patients, fn patient ->
        book(ctx, service, schedule: ctx.staff, client: patient, starts_at: at(~T[10:00:00]))
      end)

    assert successes(results) == 1
    assert Enum.count(results, &(error_code(&1) == :taken)) == @clients - 1
    assert count(ctx, Appointment) == 1
  end

  test "overlapping times and different rooms never deadlock or double book", ctx do
    colleague = staff(ctx, "Dr. Rossi")
    service = service(ctx, [ctx.staff, colleague, room(ctx), room(ctx, "Room 2")])

    results =
      ctx.patients
      |> Enum.with_index()
      |> all_at_once(fn {patient, n} ->
        start = Time.add(~T[10:00:00], rem(n, 4) * 15, :minute)
        book(ctx, service, client: patient, starts_at: at(start))
      end)

    assert successes(results) == 2
    assert Enum.count(results, &(error_code(&1) == :taken)) == @clients - 2
  end

  test "when many clients want the last place, exactly one gets it", ctx do
    session =
      book!(ctx, service(ctx, [ctx.staff], %{places: 3}),
        schedule: ctx.staff,
        starts_at: at(~T[10:00:00])
      )

    results = all_at_once(ctx.patients, &add_client(ctx, session, &1))

    assert successes(results) == 3
    assert Enum.count(results, &(error_code(&1) == :session_full)) == @clients - 3
  end

  test "the same request sent many times at once books one appointment", ctx do
    service = service(ctx, [ctx.staff])

    request = %{
      service_id: service.id,
      starts_at: at(~T[10:00:00]),
      request_id: Ash.UUID.generate(),
      given_name: "Nora",
      family_name: "Vidal",
      email: "nora@example.com"
    }

    results = all_at_once(List.duplicate(request, 6), &visit(ctx, :book, &1))

    assert successes(results) == 6
    assert results |> Enum.uniq() |> length() == 1
    assert count(ctx, Appointment) == 1
    # Nor does it create the patient more than once.
    assert ctx |> all_patients() |> length() == @clients + 1
  end

  test "a series move and a concurrent cancellation of its last date cannot both succeed", ctx do
    {:ok, series} =
      book_series(ctx, service(ctx, [ctx.staff]),
        schedule: ctx.staff,
        client: hd(ctx.patients),
        starts_at: [at(~T[10:00:00]), at(~T[10:00:00], 14)]
      )

    [first, last] = dates = Ash.load!(series, :appointments, opts(ctx)).appointments

    results =
      all_at_once([:move, :cancel], fn
        :move ->
          move(ctx, first,
            starts_at: at(~T[12:00:00]),
            scope: :later,
            expected_series: preview_versions(dates)
          )

        :cancel ->
          cancel(ctx, last)
      end)

    assert successes(results) == 1
    assert Enum.any?(results, &(error_code(&1) == :changed))

    case reload(ctx, last).status do
      :cancelled -> assert reload(ctx, first).starts_at == first.starts_at
      :booked -> assert reload(ctx, first).starts_at == at(~T[12:00:00])
    end
  end

  test "two staff members moving the same appointment don't overwrite each other", ctx do
    appointment =
      book!(ctx, service(ctx, [ctx.staff]),
        schedule: ctx.staff,
        client: hd(ctx.patients),
        starts_at: at(~T[09:00:00])
      )

    results =
      all_at_once([~T[12:00:00], ~T[14:00:00]], &move(ctx, appointment, starts_at: at(&1)))

    assert successes(results) == 1
    assert Enum.any?(results, &(error_code(&1) == :changed))
    assert length(active_allocations(ctx, appointment)) == 1
  end
end

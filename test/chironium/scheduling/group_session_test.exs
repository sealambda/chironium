defmodule Chironium.Scheduling.GroupSessionTest do
  use Chironium.DataCase, async: false

  import Chironium.SchedulingFixtures

  setup do
    ctx = scheduling_context()
    staff = staff(ctx)
    studio = room(ctx, "Studio")
    yoga = service(ctx, [staff, studio], %{name: "Yoga", places: 2})
    session = book!(ctx, yoga, schedule: staff, starts_at: at(~T[10:00:00]))

    Map.merge(ctx, %{staff: staff, yoga: yoga, session: session, ana: patient(ctx)})
  end

  defp places(ctx),
    do:
      Ash.load!(ctx.session, [:places_taken, :places_left], opts(ctx))
      |> Map.take([:places_taken, :places_left])

  test "staff schedule a session without clients", ctx do
    assert ctx.session.places == 2
    assert places(ctx) == %{places_taken: 0, places_left: 2}
  end

  test "it takes the instructor and room once, however many clients attend", ctx do
    {:ok, _} = add_client(ctx, ctx.session, ctx.ana)
    {:ok, _} = add_client(ctx, ctx.session, patient(ctx, "tom@example.com", "Tom", "Berg"))

    assert length(active_allocations(ctx, ctx.session)) == 2
    again = [schedule: ctx.staff, starts_at: at(~T[10:30:00])]
    assert error_code(book(ctx, ctx.yoga, again)) == :taken
  end

  test "places can be booked until the session is full", ctx do
    {:ok, place} = add_client(ctx, ctx.session, ctx.ana)
    {:ok, _} = add_client(ctx, ctx.session, patient(ctx, "tom@example.com", "Tom", "Berg"))
    eva = patient(ctx, "eva@example.com", "Eva", "Ruiz")

    assert error_code(add_client(ctx, ctx.session, eva)) == :session_full

    # Cancelling one place frees it, and the session stays for the others.
    {:ok, _} = cancel(ctx, place)
    assert reload(ctx, ctx.session).status == :booked
    assert places(ctx).places_left == 1
    assert {:ok, _} = add_client(ctx, ctx.session, eva)
  end

  test "a client can take only one place, and can come back after cancelling", ctx do
    {:ok, place} = add_client(ctx, ctx.session, ctx.ana)
    assert error_code(add_client(ctx, ctx.session, ctx.ana)) == :already_booked

    {:ok, _} = cancel(ctx, place)
    assert {:ok, _} = add_client(ctx, ctx.session, ctx.ana)
  end

  test "sending the same request twice takes one place", ctx do
    request = %{request_id: Ash.UUID.generate()}
    {:ok, first} = add_client(ctx, ctx.session, ctx.ana, request)
    assert {:ok, second} = add_client(ctx, ctx.session, ctx.ana, request)
    assert second.id == first.id
    assert places(ctx).places_taken == 1
  end

  test "each client is marked on their own", ctx do
    {:ok, ana} = add_client(ctx, ctx.session, ctx.ana)
    {:ok, tom} = add_client(ctx, ctx.session, patient(ctx, "tom@example.com", "Tom", "Berg"))

    {:ok, _} = mark(ctx, ana, :arrived)
    {:ok, _} = mark(ctx, tom, :no_show)

    assert ctx |> attendees(ctx.session) |> Enum.map(& &1.status) == [:arrived, :no_show]
    assert reload(ctx, ctx.session).status == :fulfilled
  end

  test "cancelling the session cancels every place", ctx do
    {:ok, _} = add_client(ctx, ctx.session, ctx.ana)
    {:ok, _} = cancel(ctx, ctx.session)
    assert [%{status: :cancelled}] = attendees(ctx, ctx.session)
    assert error_code(add_client(ctx, ctx.session, ctx.ana)) == :not_open
  end
end

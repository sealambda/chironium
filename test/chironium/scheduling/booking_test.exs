defmodule Chironium.Scheduling.BookingTest do
  use Chironium.DataCase, async: false

  import Chironium.SchedulingFixtures

  alias Chironium.Health.Practitioner
  alias Chironium.Scheduling.Allocation
  alias Chironium.Scheduling.Appointment

  setup do
    ctx = scheduling_context()
    staff = staff(ctx)
    room = room(ctx)

    Map.merge(ctx, %{
      staff: staff,
      room: room,
      patient: patient(ctx),
      service: service(ctx, [staff, room], %{setup_minutes: 5, cleanup_minutes: 10})
    })
  end

  defp params(ctx, time, extra \\ []),
    do: Keyword.merge([schedule: ctx.staff, client: ctx.patient, starts_at: at(time)], extra)

  describe "booking" do
    test "takes one schedule of each kind, including setup and cleanup", ctx do
      appointment = book!(ctx, ctx.service, params(ctx, ~T[10:00:00]))

      assert %{status: :booked, places: 1} = appointment
      assert appointment.ends_at == at(~T[11:00:00])
      assert [%{status: :booked}] = attendees(ctx, appointment)

      allocations = active_allocations(ctx, appointment)
      assert Enum.sort(Enum.map(allocations, & &1.schedule.kind)) == [:room, :staff]

      for allocation <- allocations do
        assert allocation.starts_at == at(~T[09:55:00])
        assert allocation.ends_at == at(~T[11:10:00])
      end
    end

    test "back to back appointments don't conflict", ctx do
      service = service(ctx, [ctx.staff])
      book!(ctx, service, params(ctx, ~T[10:00:00]))
      assert {:ok, _} = book(ctx, service, params(ctx, ~T[11:00:00]))
      assert {:ok, _} = book(ctx, service, params(ctx, ~T[09:00:00]))
    end

    test "a taken time returns its own error and leaves nothing behind", ctx do
      book!(ctx, ctx.service, params(ctx, ~T[10:00:00]))
      result = book(ctx, ctx.service, params(ctx, ~T[10:30:00]))

      assert error_code(result) == :taken
      assert {:error, error} = result
      assert Exception.message(error) =~ "This time was just taken."
      assert count(ctx, Appointment) == 1
      assert count(ctx, Allocation) == 2
    end

    test "staff must stay inside working hours, outside closures, and in the future", ctx do
      assert error_code(book(ctx, ctx.service, params(ctx, ~T[18:00:00]))) == :outside_hours
      assert error_code(book(ctx, ctx.service, params(ctx, ~T[16:30:00]))) == :outside_hours

      past = params(ctx, ~T[10:00:00], starts_at: at(~T[10:00:00], -1))
      assert error_code(book(ctx, ctx.service, past)) == :in_the_past

      close(ctx, at(~T[12:00:00]), at(~T[13:00:00]))
      assert error_code(book(ctx, ctx.service, params(ctx, ~T[12:30:00]))) == :closed
    end

    test "staff skip the notice, the horizon and \"staff only\"", ctx do
      service =
        service(ctx, [ctx.staff], %{
          staff_only: true,
          minimum_notice_minutes: 43_200,
          horizon_days: 1
        })

      assert {:ok, _} = book(ctx, service, params(ctx, ~T[10:00:00]))
      far = params(ctx, ~T[10:00:00], starts_at: at(~T[10:00:00], 90))
      assert {:ok, _} = book(ctx, service, far)
    end

    test "an individual appointment needs a client", ctx do
      result = book(ctx, ctx.service, schedule: ctx.staff, starts_at: at(~T[10:00:00]))
      assert error_code(result) == :client_required
    end

    test "a schedule that can't provide the service, or a deleted service, can't be booked",
         ctx do
      other = staff(ctx, "Dr. Rossi")
      result = book(ctx, ctx.service, params(ctx, ~T[10:00:00], schedule: other))
      assert error_code(result) == :not_bookable

      Ash.destroy!(ctx.service, opts(ctx))
      assert error_code(book(ctx, ctx.service, params(ctx, ~T[10:00:00]))) == :not_bookable
    end

    test "a free room is picked automatically", ctx do
      colleague = staff(ctx, "Dr. Rossi")
      second_room = room(ctx, "Room 2")
      service = service(ctx, [ctx.staff, colleague, ctx.room, second_room])

      rooms =
        for schedule <- [ctx.staff, colleague] do
          appointment = book!(ctx, service, params(ctx, ~T[10:00:00], schedule: schedule))

          Enum.find(active_allocations(ctx, appointment), &(&1.schedule.kind == :room)).schedule_id
        end

      assert Enum.sort(rooms) == Enum.sort([ctx.room.id, second_room.id])
    end

    test "without a choice, the free practitioner with the fewest appointments that day gets it",
         ctx do
      colleague = staff(ctx, "Dr. Rossi")
      service = service(ctx, [ctx.staff, colleague])
      book!(ctx, service, params(ctx, ~T[09:00:00]))
      # A busy tomorrow doesn't count for today.
      tomorrow = [starts_at: at(~T[09:00:00], 8), schedule: colleague]
      book!(ctx, service, params(ctx, ~T[09:00:00], tomorrow))

      book!(
        ctx,
        service,
        params(ctx, ~T[11:00:00], tomorrow |> Keyword.put(:starts_at, at(~T[11:00:00], 8)))
      )

      appointment =
        book!(ctx, service, client: ctx.patient, starts_at: at(~T[14:00:00]))

      assert [%{schedule_id: id}] = active_allocations(ctx, appointment)
      assert id == colleague.id
    end
  end

  test "sending the same booking twice creates one appointment", ctx do
    request = params(ctx, ~T[10:00:00], request_id: Ash.UUID.generate())
    first = book!(ctx, ctx.service, request)

    assert {:ok, second} = book(ctx, ctx.service, request)
    assert second.id == first.id
    assert count(ctx, Appointment) == 1
    assert length(attendees(ctx, first)) == 1
    assert length(active_allocations(ctx, first)) == 2
  end

  describe "the database constraint" do
    test "rejects overlaps on its own, and ignores freed time", ctx do
      appointment = book!(ctx, ctx.service, params(ctx, ~T[10:00:00]))

      insert = fn from, to ->
        Allocation
        |> Ash.Changeset.for_create(
          :create,
          %{
            appointment_id: appointment.id,
            schedule_id: ctx.staff.id,
            starts_at: at(from),
            ends_at: at(to)
          },
          opts(ctx)
        )
        |> Ash.create()
      end

      assert {:error, error} = insert.(~T[11:00:00], ~T[12:00:00])
      assert Exception.message(error) =~ "This time was just taken."
      # The first one ends at 11:10 with its cleanup.
      assert {:ok, _} = insert.(~T[11:10:00], ~T[12:00:00])

      {:ok, _} = cancel(ctx, appointment)
      assert {:ok, _} = insert.(~T[10:00:00], ~T[11:00:00])
    end
  end

  describe "settings changes" do
    test "never change existing appointments", ctx do
      appointment = book!(ctx, ctx.service, params(ctx, ~T[10:00:00]))
      before = active_allocations(ctx, appointment)

      update!(ctx, ctx.service, :update, %{
        duration_minutes: 30,
        cleanup_minutes: 0,
        places: 5,
        schedule_ids: []
      })

      set_hours(ctx.staff, ctx, [])
      close(ctx, at(~T[00:00:00]), at(~T[00:00:00], 8))

      unchanged = reload(ctx, appointment)

      assert Map.take(unchanged, [:starts_at, :ends_at, :places, :status, :version]) ==
               Map.take(appointment, [:starts_at, :ends_at, :places, :status, :version])

      spans = &Enum.map(&1, fn a -> {a.id, a.starts_at, a.ends_at} end)
      assert spans.(active_allocations(ctx, appointment)) == spans.(before)
    end

    test "a moved appointment keeps its length, setup and cleanup", ctx do
      appointment = book!(ctx, ctx.service, params(ctx, ~T[10:00:00]))

      update!(ctx, ctx.service, :update, %{
        duration_minutes: 30,
        cleanup_minutes: 0,
        schedule_ids: []
      })

      assert {:ok, moved} = move(ctx, appointment, starts_at: at(~T[14:00:00]))
      assert moved.ends_at == at(~T[15:00:00])
      assert [%{ends_at: ends_at}, _] = active_allocations(ctx, moved)
      assert ends_at == at(~T[15:10:00])
    end
  end

  describe "moving" do
    test "takes the new time and frees the old one", ctx do
      appointment = book!(ctx, ctx.service, params(ctx, ~T[10:00:00]))
      assert {:ok, moved} = move(ctx, appointment, starts_at: at(~T[14:00:00]))

      assert moved.starts_at == at(~T[14:00:00])
      assert length(active_allocations(ctx, moved)) == 2
      assert {:ok, _} = book(ctx, ctx.service, params(ctx, ~T[10:00:00]))
    end

    test "can overlap its own old time", ctx do
      appointment = book!(ctx, ctx.service, params(ctx, ~T[10:00:00]))
      assert {:ok, _} = move(ctx, appointment, starts_at: at(~T[10:15:00]))
    end

    test "offers the times around its own", ctx do
      appointment = book!(ctx, ctx.service, params(ctx, ~T[10:00:00]))
      request = [appointment_id: appointment.id, from: day(), to: day()]
      starts = ctx |> free_times(request) |> Enum.map(&clock(&1.starts_at))
      assert "10:15" in starts
    end

    test "a failed move leaves the appointment as it was", ctx do
      appointment = book!(ctx, ctx.service, params(ctx, ~T[10:00:00]))
      book!(ctx, ctx.service, params(ctx, ~T[14:00:00]))

      assert error_code(move(ctx, appointment, starts_at: at(~T[14:30:00]))) == :taken
      unchanged = reload(ctx, appointment)
      assert {unchanged.starts_at, unchanged.version} == {appointment.starts_at, 1}
      assert [%{starts_at: starts_at}, _] = active_allocations(ctx, appointment)
      assert starts_at == at(~T[09:55:00])
    end

    test "to another practitioner frees the first one", ctx do
      colleague = staff(ctx, "Dr. Rossi")

      update!(ctx, ctx.service, :update, %{
        schedule_ids: [ctx.staff.id, colleague.id, ctx.room.id]
      })

      appointment = book!(ctx, ctx.service, params(ctx, ~T[10:00:00]))

      assert {:ok, moved} =
               move(ctx, appointment, starts_at: at(~T[10:00:00]), schedule: colleague)

      ids = ctx |> active_allocations(moved) |> Enum.map(& &1.schedule_id)
      assert colleague.id in ids
      refute ctx.staff.id in ids
    end

    test "again reserves the latest time only", ctx do
      appointment = book!(ctx, ctx.service, params(ctx, ~T[10:00:00]))
      {:ok, appointment} = move(ctx, appointment, starts_at: at(~T[12:00:00]))
      {:ok, appointment} = move(ctx, appointment, starts_at: at(~T[14:00:00]))

      assert appointment.starts_at == at(~T[14:00:00])

      for allocation <- active_allocations(ctx, appointment) do
        assert allocation.starts_at == at(~T[13:55:00])
        assert allocation.ends_at == at(~T[15:10:00])
      end

      assert error_code(book(ctx, ctx.service, params(ctx, ~T[14:00:00]))) == :taken
      assert {:ok, _} = book(ctx, ctx.service, params(ctx, ~T[12:00:00]))
    end

    test "after a colleague took over stays with the colleague", ctx do
      colleague = staff(ctx, "Dr. Rossi")
      service = service(ctx, [ctx.staff, colleague])
      appointment = book!(ctx, service, params(ctx, ~T[10:00:00]))

      {:ok, appointment} =
        move(ctx, appointment, starts_at: at(~T[10:00:00]), schedule: colleague)

      {:ok, appointment} = move(ctx, appointment, starts_at: at(~T[12:00:00]))
      assert [%{schedule_id: id}] = active_allocations(ctx, appointment)
      assert id == colleague.id
    end

    test "works after the only room was deleted, but keeps needing one that remains", ctx do
      appointment = book!(ctx, ctx.service, params(ctx, ~T[10:00:00]))
      Ash.destroy!(ctx.room, opts(ctx))
      {:ok, appointment} = move(ctx, appointment, starts_at: at(~T[12:00:00]))
      assert [%{schedule: %{kind: :staff}}] = active_allocations(ctx, appointment)

      other = room(ctx, "Room 2")
      service = service(ctx, [ctx.staff, other])
      with_room = book!(ctx, service, params(ctx, ~T[15:00:00]))
      close(ctx, at(~T[09:00:00], 8), at(~T[17:00:00], 8), other)
      assert error_code(move(ctx, with_room, starts_at: at(~T[10:00:00], 8))) == :closed
    end

    test "expects a client marked as a no-show again", ctx do
      appointment = book!(ctx, ctx.service, params(ctx, ~T[10:00:00]))
      [attendee] = attendees(ctx, appointment)
      {:ok, _} = mark(ctx, attendee, :no_show)
      {:ok, appointment} = move(ctx, appointment, starts_at: at(~T[12:00:00]))
      assert [%{status: :booked, version: 3}] = attendees(ctx, appointment)
    end

    test "never changes the practitioner on its own", ctx do
      colleague = staff(ctx, "Dr. Rossi")
      service = service(ctx, [ctx.staff, colleague])
      appointment = book!(ctx, service, params(ctx, ~T[10:00:00]))
      book!(ctx, service, params(ctx, ~T[14:00:00]))

      assert error_code(move(ctx, appointment, starts_at: at(~T[14:00:00]))) == :taken
    end
  end

  describe "cancelling" do
    test "frees the time and keeps the record", ctx do
      appointment = book!(ctx, ctx.service, params(ctx, ~T[10:00:00]))
      assert {:ok, %{status: :cancelled}} = cancel(ctx, appointment)

      assert active_allocations(ctx, appointment) == []
      assert [%{status: :cancelled}] = attendees(ctx, appointment)
      assert {:ok, _} = book(ctx, ctx.service, params(ctx, ~T[10:00:00]))
    end

    test "a cancelled appointment can't be moved, cancelled again or marked", ctx do
      appointment = book!(ctx, ctx.service, params(ctx, ~T[10:00:00]))
      {:ok, cancelled} = cancel(ctx, appointment)

      assert error_code(cancel(ctx, cancelled)) == :not_open
      assert error_code(move(ctx, cancelled, starts_at: at(~T[12:00:00]))) == :not_open
      [attendee] = attendees(ctx, appointment)
      assert error_code(mark(ctx, attendee, :arrived)) == :not_open

      request = %{appointment_id: appointment.id, from: day(), to: day()}
      input = Ash.ActionInput.for_action(Appointment, :free_times, request, opts(ctx))
      assert error_code(Ash.run_action(input)) == :not_open
    end
  end

  test "a no-show is kept until staff undo it: the appointment can't be cancelled", ctx do
    appointment = book!(ctx, ctx.service, params(ctx, ~T[10:00:00]))
    [attendee] = attendees(ctx, appointment)
    {:ok, no_show} = mark(ctx, attendee, :no_show)

    assert error_code(cancel(ctx, appointment)) == :no_show
    assert [%{status: :no_show}] = attendees(ctx, appointment)
    assert length(active_allocations(ctx, appointment)) == 2

    {:ok, _} = mark(ctx, no_show, :booked)
    assert {:ok, _} = cancel(ctx, appointment)
  end

  describe "simultaneous edits" do
    test "the second staff member gets a warning instead of overwriting the first", ctx do
      seen_by_both = book!(ctx, ctx.service, params(ctx, ~T[10:00:00]))
      {:ok, _} = move(ctx, seen_by_both, starts_at: at(~T[14:00:00]))

      assert error_code(move(ctx, seen_by_both, starts_at: at(~T[12:00:00]))) == :changed
      assert error_code(cancel(ctx, seen_by_both)) == :changed
      assert reload(ctx, seen_by_both).starts_at == at(~T[14:00:00])
    end

    test "applies to arrivals too", ctx do
      appointment = book!(ctx, ctx.service, params(ctx, ~T[10:00:00]))
      [seen_by_both] = attendees(ctx, appointment)
      {:ok, _} = mark(ctx, seen_by_both, :arrived)

      assert error_code(mark(ctx, seen_by_both, :no_show)) == :changed
      assert [%{status: :arrived}] = attendees(ctx, appointment)
    end
  end

  describe "arrivals" do
    test "an appointment is fulfilled once its client arrived, and undoing that reopens it",
         ctx do
      appointment = book!(ctx, ctx.service, params(ctx, ~T[10:00:00]))
      [attendee] = attendees(ctx, appointment)

      {:ok, arrived} = mark(ctx, attendee, :arrived)
      assert reload(ctx, appointment).status == :fulfilled

      {:ok, no_show} = mark(ctx, arrived, :no_show)
      assert no_show.status == :no_show
      assert reload(ctx, appointment).status == :booked
      assert {:ok, %{status: :booked}} = mark(ctx, no_show, :booked)
    end

    test "cancelling is not a way to mark", ctx do
      appointment = book!(ctx, ctx.service, params(ctx, ~T[10:00:00]))
      [attendee] = attendees(ctx, appointment)
      assert {:error, _} = mark(ctx, attendee, :cancelled)
    end
  end

  describe "archived practitioners" do
    test "offer no times to move to, while a colleague's are offered", ctx do
      colleague = staff(ctx, "Dr. Rossi")
      service = service(ctx, [ctx.staff, colleague])
      appointment = book!(ctx, service, params(ctx, ~T[10:00:00]))
      Ash.destroy!(Ash.get!(Practitioner, ctx.staff.practitioner_id, opts(ctx)), opts(ctx))

      offered =
        &free_times(ctx, Map.merge(%{appointment_id: appointment.id, from: day(), to: day()}, &1))

      assert offered.(%{}) == []
      assert [time | _] = offered.(%{schedule_id: colleague.id})
      assert {:ok, _} = move(ctx, appointment, starts_at: time.starts_at, schedule: colleague)
    end

    test "are hidden from booking, and their future appointments are flagged", ctx do
      appointment = book!(ctx, ctx.service, params(ctx, ~T[10:00:00]))
      practitioner = Ash.get!(Chironium.Health.Practitioner, ctx.staff.practitioner_id, opts(ctx))
      assert flagged(ctx) == []

      Ash.destroy!(practitioner, opts(ctx))

      assert free_starts(ctx, ctx.service, day()) == []
      assert error_code(book(ctx, ctx.service, params(ctx, ~T[12:00:00]))) == :not_bookable
      assert [%{appointment_id: id, schedule: schedule}] = flagged(ctx)
      assert id == appointment.id
      assert %{name: [%{text: "Dr. Meier"}]} = schedule.practitioner
    end

    test "inactive ones too, until a colleague takes over", ctx do
      colleague = staff(ctx, "Dr. Rossi")

      update!(ctx, ctx.service, :update, %{
        schedule_ids: [ctx.staff.id, colleague.id, ctx.room.id]
      })

      appointment = book!(ctx, ctx.service, params(ctx, ~T[10:00:00]))
      practitioner = Ash.get!(Chironium.Health.Practitioner, ctx.staff.practitioner_id, opts(ctx))
      update!(ctx, practitioner, :retire, %{})

      assert [_] = flagged(ctx)
      assert error_code(move(ctx, appointment, starts_at: at(~T[12:00:00]))) == :not_bookable
      assert {:ok, _} = move(ctx, appointment, starts_at: at(~T[10:00:00]), schedule: colleague)
      assert flagged(ctx) == []
    end

    defp flagged(ctx) do
      Allocation
      |> Ash.Query.for_read(:orphaned, %{}, opts(ctx))
      |> Ash.Query.load(schedule: :practitioner)
      |> Ash.read!()
    end
  end
end

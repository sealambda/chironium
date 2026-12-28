defmodule Chironium.Scheduling.SeriesTest do
  use Chironium.DataCase, async: false

  import Chironium.SchedulingFixtures

  alias Chironium.Scheduling.Appointment
  alias Chironium.Scheduling.Series

  setup do
    ctx = scheduling_context()
    staff = staff(ctx)

    Map.merge(ctx, %{staff: staff, patient: patient(ctx), service: service(ctx, [staff])})
  end

  defp weekly(count, time \\ ~T[12:00:00]),
    do: for(week <- 0..(count - 1), do: at(time, 7 + week * 7))

  defp preview(ctx, params) do
    params =
      Map.merge(
        %{
          service_id: ctx.service.id,
          schedule_id: ctx.staff.id,
          starts_at: at(~T[12:00:00]),
          interval_weeks: 1,
          occurrences: 3
        },
        Map.new(params)
      )

    Appointment
    |> Ash.ActionInput.for_action(:preview_series, params, opts(ctx))
    |> Ash.run_action!()
  end

  defp book_weekly!(ctx, count) do
    {:ok, series} =
      book_series(ctx, ctx.service,
        schedule: ctx.staff,
        client: ctx.patient,
        starts_at: weekly(count)
      )

    Ash.load!(series, :appointments, opts(ctx)).appointments
  end

  describe "the preview" do
    test "keeps the local time all year, every few weeks", ctx do
      occurrences = preview(ctx, occurrences: 26, interval_weeks: 2)

      assert length(occurrences) == 26
      assert Enum.uniq(Enum.map(occurrences, &clock(&1.starts_at))) == ["12:00"]
      # A year has both summer and winter time, so the instants in UTC differ.
      assert occurrences |> Enum.map(& &1.starts_at.hour) |> Enum.uniq() |> length() == 2

      [first, second | _] = Enum.map(occurrences, & &1.date)
      assert Date.diff(second, first) == 14
    end

    test "says which dates are not free and why", ctx do
      book!(ctx, ctx.service,
        schedule: ctx.staff,
        client: ctx.patient,
        starts_at: at(~T[12:30:00], 14)
      )

      close(ctx, at(~T[00:00:00], 21), at(~T[00:00:00], 22))
      assert ctx |> preview([]) |> Enum.map(& &1.status) == [:free, :taken, :closed]
    end

    test "reserves nothing", ctx do
      preview(ctx, [])
      assert count(ctx, Appointment) == 0
    end

    test "reports a date on which the clocks jump over the time", ctx do
      night = staff(ctx, "Night", all_week(~T[01:00:00], ~T[05:00:00]))
      service = service(ctx, [night], %{duration_minutes: 30})
      last = Date.end_of_month(Date.new!(Date.utc_today().year + 1, 3, 1))
      sunday = Date.add(last, -rem(Date.day_of_week(last), 7))

      occurrences =
        preview(ctx,
          service_id: service.id,
          schedule_id: night.id,
          starts_at: on(Date.add(sunday, -7), ~T[02:30:00])
        )

      assert Enum.map(occurrences, & &1.status) == [:free, :skipped, :free]
      assert Enum.at(occurrences, 1).starts_at == nil
    end
  end

  describe "booking" do
    test "creates normal appointments linked to a series", ctx do
      appointments = book_weekly!(ctx, 3)
      assert Enum.map(appointments, & &1.starts_at) == weekly(3)
      assert Enum.all?(appointments, &(length(attendees(ctx, &1)) == 1))
      assert appointments |> Enum.map(& &1.series_id) |> Enum.uniq() |> length() == 1
    end

    test "is all at once or not at all", ctx do
      book!(ctx, ctx.service,
        schedule: ctx.staff,
        client: ctx.patient,
        starts_at: at(~T[12:00:00], 14)
      )

      params = [schedule: ctx.staff, client: ctx.patient, starts_at: weekly(3)]
      result = book_series(ctx, ctx.service, params)

      assert error_code(result) == :taken
      assert count(ctx, Appointment) == 1
      assert count(ctx, Series) == 0

      # Skipping the taken date, or picking another time that day, books the rest.
      [first, _taken, third] = weekly(3)
      starts = [first, at(~T[15:00:00], 14), third]
      assert {:ok, _} = book_series(ctx, ctx.service, Keyword.put(params, :starts_at, starts))
    end

    test "refuses the same start twice instead of dropping one", ctx do
      [first, second] = weekly(2)
      params = [schedule: ctx.staff, client: ctx.patient, starts_at: [first, second, second]]
      assert error_code(book_series(ctx, ctx.service, params)) == :taken
      assert count(ctx, Appointment) == 0
    end

    test "repeats a group session", ctx do
      yoga = service(ctx, [ctx.staff], %{places: 12})
      {:ok, series} = book_series(ctx, yoga, schedule: ctx.staff, starts_at: weekly(4))
      sessions = Ash.load!(series, :appointments, opts(ctx)).appointments
      assert Enum.map(sessions, & &1.places) == [12, 12, 12, 12]
    end

    test "sending the same request twice creates one series", ctx do
      params = [
        schedule: ctx.staff,
        client: ctx.patient,
        starts_at: weekly(2),
        request_id: Ash.UUID.generate()
      ]

      {:ok, first} = book_series(ctx, ctx.service, params)
      assert {:ok, %{id: id}} = book_series(ctx, ctx.service, params)
      assert id == first.id
      assert count(ctx, Appointment) == 2
    end
  end

  describe "without choosing a practitioner" do
    setup ctx do
      colleague = staff(ctx, "Dr. Rossi")
      room = room(ctx)
      service = service(ctx, [ctx.staff, colleague, room])
      Map.merge(ctx, %{colleague: colleague, room: room, service: service})
    end

    defp taken(ctx, schedule, time, days),
      do:
        book!(ctx, service(ctx, [schedule]),
          schedule: schedule,
          client: ctx.patient,
          starts_at: at(time, days)
        )

    defp staff_of(ctx, series) do
      for appointment <- Ash.load!(series, :appointments, opts(ctx)).appointments,
          %{schedule: %{kind: :staff} = schedule} <- active_allocations(ctx, appointment),
          uniq: true,
          do: schedule.id
    end

    test "every date is with the same one, who has the fewest appointments", ctx do
      # Picking per date would switch between them.
      taken(ctx, ctx.staff, ~T[15:00:00], 7)
      taken(ctx, ctx.staff, ~T[15:00:00], 14)
      taken(ctx, ctx.colleague, ~T[15:00:00], 21)

      {:ok, series} =
        book_series(ctx, ctx.service, client: ctx.patient, starts_at: weekly(3))

      assert staff_of(ctx, series) == [ctx.colleague.id]
    end

    test "whoever is free on every date gets it, however busy", ctx do
      taken(ctx, ctx.staff, ~T[15:00:00], 7)
      taken(ctx, ctx.staff, ~T[15:00:00], 14)
      taken(ctx, ctx.colleague, ~T[12:00:00], 21)

      assert [_, _, _] = occurrences = preview(ctx, schedule_id: nil)
      assert Enum.all?(occurrences, &(&1.status == :free and &1.staff_id == ctx.staff.id))
    end

    test "the dates the picked one can't do are shown, and book as shown, also in a room", ctx do
      taken(ctx, ctx.colleague, ~T[12:00:00], 7)
      taken(ctx, ctx.colleague, ~T[12:00:00], 14)
      taken(ctx, ctx.staff, ~T[12:00:00], 21)

      for schedule_id <- [nil, ctx.room.id] do
        occurrences = preview(ctx, schedule_id: schedule_id)
        assert Enum.map(occurrences, & &1.status) == [:free, :free, :taken]
        assert Enum.uniq(Enum.map(occurrences, & &1.staff_id)) == [ctx.staff.id]
      end

      params = [schedule: ctx.room, staff_id: ctx.staff.id, client: ctx.patient]

      assert error_code(book_series(ctx, ctx.service, params ++ [starts_at: weekly(3)])) ==
               :taken

      [other | _] =
        free_times(ctx, %{
          service_id: ctx.service.id,
          schedule_id: ctx.room.id,
          staff_id: ctx.staff.id,
          from: day(21),
          to: day(21)
        })

      starts = Enum.take(weekly(3), 2) ++ [other.starts_at]
      {:ok, series} = book_series(ctx, ctx.service, params ++ [starts_at: starts])
      assert staff_of(ctx, series) == [ctx.staff.id]
    end
  end

  describe "changing" do
    test "a later edit invalidates both move and cancellation previews", ctx do
      [first, second, third] = appointments = book_weekly!(ctx, 3)
      preview = %{scope: :later, expected_series: preview_versions(appointments)}
      {:ok, moved} = move(ctx, second, starts_at: at(~T[15:00:00], 15))

      assert error_code(cancel(ctx, first, preview)) == :changed

      assert error_code(move(ctx, first, Map.put(preview, :starts_at, at(~T[11:00:00])))) ==
               :changed

      assert error_code(cancel(ctx, first, %{scope: :later})) == :changed
      assert reload(ctx, first).status == :booked
      assert reload(ctx, second).starts_at == moved.starts_at
      assert reload(ctx, third).starts_at == third.starts_at

      {:ok, _} = cancel(ctx, moved)
      assert error_code(cancel(ctx, first, preview)) == :changed
    end

    test "one appointment leaves the others", ctx do
      [first, second, third] = book_weekly!(ctx, 3)
      {:ok, _} = move(ctx, second, starts_at: at(~T[15:00:00], 15))
      {:ok, _} = cancel(ctx, first)

      assert reload(ctx, third).starts_at == third.starts_at
      assert reload(ctx, third).status == :booked
    end

    test "this and all later ones shift by the same days and hours", ctx do
      [first, second, third] = book_weekly!(ctx, 3)

      {:ok, _} =
        move(ctx, second,
          starts_at: at(~T[15:00:00], 15),
          scope: :later,
          expected_series: preview_versions([second, third])
        )

      assert reload(ctx, first).starts_at == at(~T[12:00:00], 7)
      assert reload(ctx, second).starts_at == at(~T[15:00:00], 15)
      assert reload(ctx, third).starts_at == at(~T[15:00:00], 22)
      assert length(active_allocations(ctx, third)) == 1
    end

    test "a series can shift onto its own old times", ctx do
      [first | _] = appointments = book_weekly!(ctx, 3)

      {:ok, _} =
        move(ctx, first,
          starts_at: at(~T[12:00:00], 14),
          scope: :later,
          expected_series: preview_versions(appointments)
        )

      assert Enum.map(appointments, &reload(ctx, &1).starts_at) ==
               for(days <- [14, 21, 28], do: at(~T[12:00:00], days))
    end

    test "if one later date is not free, nothing moves", ctx do
      [first, second, third] = book_weekly!(ctx, 3)

      book!(ctx, ctx.service,
        schedule: ctx.staff,
        client: ctx.patient,
        starts_at: at(~T[15:00:00], 21)
      )

      result =
        move(ctx, first,
          starts_at: at(~T[15:00:00], 7),
          scope: :later,
          expected_series: preview_versions([first, second, third])
        )

      assert error_code(result) == :taken

      for appointment <- [first, second, third] do
        assert reload(ctx, appointment).starts_at == appointment.starts_at
        assert [%{starts_at: starts_at}] = active_allocations(ctx, appointment)
        assert starts_at == appointment.starts_at
      end
    end

    test "cancelling this and all later ones keeps the earlier ones", ctx do
      [first, second, third] = book_weekly!(ctx, 3)

      {:ok, _} =
        cancel(ctx, second, %{scope: :later, expected_series: preview_versions([second, third])})

      assert Enum.map([first, second, third], &reload(ctx, &1).status) ==
               [:booked, :cancelled, :cancelled]

      assert active_allocations(ctx, third) == []
      assert [%{status: :cancelled}] = attendees(ctx, third)
    end
  end
end

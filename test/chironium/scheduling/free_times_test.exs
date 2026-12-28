defmodule Chironium.Scheduling.FreeTimesTest do
  use Chironium.DataCase, async: false

  import Chironium.SchedulingFixtures

  setup do
    ctx = scheduling_context()
    Map.merge(ctx, %{staff: staff(ctx), patient: patient(ctx)})
  end

  test "times start every 15 minutes by default, and the last one ends at closing time", ctx do
    service = service(ctx, [ctx.staff])
    starts = free_starts(ctx, service, day())

    assert Enum.take(starts, 3) == ["09:00", "09:15", "09:30"]
    assert List.last(starts) == "16:00"
  end

  test "calendar times match individual queries including resources outside the view", ctx do
    room = room(ctx)
    other = staff(ctx, "Dr. Rossi")
    long = service(ctx, [ctx.staff, other, room], %{setup_minutes: 15})
    short = service(ctx, [ctx.staff, room], %{duration_minutes: 30, interval_minutes: 30})
    close(ctx, at(~T[11:00:00]), at(~T[12:00:00]), room)
    book!(ctx, long, schedule: other, client: ctx.patient, starts_at: at(~T[14:00:00]))
    ids = [ctx.staff.id, room.id]

    rows =
      Chironium.Scheduling.Appointment
      |> Ash.ActionInput.for_action(
        :calendar_times,
        %{schedule_ids: ids, from: day()},
        opts(ctx, ctx.owner)
      )
      |> Ash.run_action!()

    assert length(rows) == 4

    for service <- [long, short], id <- ids do
      params = %{schedule_id: id, service_id: service.id, from: day(), to: day(13)}
      starts = Enum.map(free_times(ctx, params), & &1.starts_at)
      assert starts != []
      assert %{service_id: service.id, schedule_id: id, times: starts} in rows
    end
  end

  test "each service can change the interval", ctx do
    service = service(ctx, [ctx.staff], %{interval_minutes: 45})
    assert ctx |> free_starts(service, day()) |> Enum.take(3) == ["09:00", "09:45", "10:30"]
  end

  test "setup and cleanup also need free working time", ctx do
    service = service(ctx, [ctx.staff], %{setup_minutes: 10, cleanup_minutes: 20})
    starts = free_starts(ctx, service, day())

    assert hd(starts) == "09:15"
    assert List.last(starts) == "15:30"

    book!(ctx, service, schedule: ctx.staff, client: ctx.patient, starts_at: at(~T[12:00:00]))
    starts = free_starts(ctx, service, day())

    # Taken from 11:50 to 13:20, so the next one must be set up after 13:20.
    assert "10:30" in starts
    refute "10:45" in starts
    refute "13:15" in starts
    assert "13:30" in starts
  end

  test "a time is offered only when everything the service needs is free", ctx do
    room = room(ctx)
    colleague = staff(ctx, "Dr. Rossi")
    service = service(ctx, [ctx.staff, colleague, room])
    assert "10:00" in free_starts(ctx, service, day())

    book!(ctx, service, schedule: colleague, client: ctx.patient, starts_at: at(~T[10:00:00]))

    # Dr. Meier is free, but the only room is not.
    refute "10:00" in free_starts(ctx, service, day(), %{schedule_id: ctx.staff.id})

    second_room = room(ctx, "Room 2")

    update!(ctx, service, :update, %{
      schedule_ids: [ctx.staff.id, colleague.id, room.id, second_room.id]
    })

    assert "10:00" in free_starts(ctx, service, day(), %{schedule_id: ctx.staff.id})
  end

  test "equipment is needed like a room", ctx do
    laser = room(ctx, "Laser", :equipment)
    service = service(ctx, [ctx.staff, laser])
    close(ctx, at(~T[09:00:00]), at(~T[12:00:00]), laser)
    assert ctx |> free_starts(service, day()) |> hd() == "12:00"
  end

  test "a room with weekly hours is only offered during them", ctx do
    room = ctx |> room() |> set_hours(ctx, all_week(~T[14:00:00], ~T[16:00:00]))
    service = service(ctx, [ctx.staff, room])
    starts = free_starts(ctx, service, day())
    assert {hd(starts), List.last(starts)} == {"14:00", "15:00"}
  end

  test "staff without weekly hours, and services without staff, are never offered", ctx do
    assert free_starts(ctx, service(ctx, [staff(ctx, "New", [])]), day()) == []
    assert free_starts(ctx, service(ctx, []), day()) == []
  end

  test "only the weekdays with hours are offered", ctx do
    weekday = Date.day_of_week(day())
    hours = [%{weekday: weekday, starts_at: ~T[09:00:00], ends_at: ~T[11:00:00]}]
    service = service(ctx, [staff(ctx, "Part-time", hours)])

    assert free_starts(ctx, service, day()) != []
    assert free_starts(ctx, service, Date.add(day(), 1)) == []
  end

  test "time off closes one schedule, and a closure without one closes everyone", ctx do
    colleague = staff(ctx, "Dr. Rossi")
    service = service(ctx, [ctx.staff, colleague])
    close(ctx, at(~T[09:00:00]), at(~T[12:00:00]), ctx.staff)

    refute "09:00" in free_starts(ctx, service, day(), %{schedule_id: ctx.staff.id})
    assert "09:00" in free_starts(ctx, service, day(), %{schedule_id: colleague.id})
    assert "12:00" in free_starts(ctx, service, day(), %{schedule_id: ctx.staff.id})

    close(ctx, at(~T[00:00:00]), at(~T[00:00:00], 8))
    assert free_starts(ctx, service, day()) == []
  end

  test "an appointment can span two windows that touch, but not a break", ctx do
    weekday = Date.day_of_week(day())
    morning = %{weekday: weekday, starts_at: ~T[09:00:00], ends_at: ~T[12:00:00]}
    afternoon = %{weekday: weekday, starts_at: ~T[12:00:00], ends_at: ~T[14:00:00]}
    service = service(ctx, [ctx.staff])

    set_hours(ctx.staff, ctx, [morning, afternoon])
    assert "11:30" in free_starts(ctx, service, day())

    set_hours(ctx.staff, ctx, [morning, %{afternoon | starts_at: ~T[12:30:00]}])
    refute "11:30" in free_starts(ctx, service, day())
  end

  test "weekly hours on the same day can't overlap or end before they start", ctx do
    hours = fn from, to -> %{weekday: 1, starts_at: from, ends_at: to} end
    set = &change(ctx, ctx.staff, :set_working_hours, %{working_hours: &1})

    assert {:error, _} =
             set.([hours.(~T[09:00:00], ~T[12:00:00]), hours.(~T[11:00:00], ~T[13:00:00])])

    assert {:error, _} = set.([hours.(~T[12:00:00], ~T[09:00:00])])

    assert {:ok, _} =
             set.([hours.(~T[09:00:00], ~T[12:00:00]), hours.(~T[12:00:00], ~T[13:00:00])])
  end

  describe "when the clocks change" do
    setup ctx do
      night = staff(ctx, "Night shift", all_week(~T[01:00:00], ~T[05:00:00]))
      %{service: service(ctx, [night], %{duration_minutes: 30, interval_minutes: 30})}
    end

    test "a time that is skipped is not offered", ctx do
      starts = free_starts(ctx, ctx.service, last_sunday(3))
      assert starts == ["01:00", "01:30", "03:00", "03:30", "04:00", "04:30"]
    end

    test "a time that occurs twice is offered once, at its first occurrence", ctx do
      date = last_sunday(10)
      times = free_times(ctx, service_id: ctx.service.id, from: date, to: date)

      assert Enum.map(times, &clock(&1.starts_at)) ==
               ["01:00", "01:30", "02:00", "02:30", "03:00", "03:30", "04:00", "04:30"]

      # 02:00 in summer time is midnight in UTC; an hour later it is 02:00 again.
      assert Enum.at(times, 2).starts_at == DateTime.new!(date, ~T[00:00:00])
    end

    defp last_sunday(month) do
      last = Date.end_of_month(Date.new!(Date.utc_today().year + 1, month, 1))
      Date.add(last, -rem(Date.day_of_week(last), 7))
    end
  end

  describe "online" do
    test "clients see times up to 60 days ahead by default, and each service can change it",
         ctx do
      service = service(ctx, [ctx.staff])
      assert offered_online(ctx, service, day(60)) != []
      assert offered_online(ctx, service, day(61)) == []

      update!(ctx, service, :update, %{horizon_days: 10})
      assert offered_online(ctx, service, day(10)) != []
      assert offered_online(ctx, service, day(11)) == []
    end

    test "clients need the minimum notice, while staff don't", ctx do
      service = service(ctx, [ctx.staff], %{minimum_notice_minutes: 8 * 24 * 60})

      assert offered_online(ctx, service, day(7)) == []
      assert offered_online(ctx, service, day(9)) != []
      assert free_starts(ctx, service, day(7)) != []
    end

    test "a new service asks for 2 hours of notice and 24 hours to cancel", ctx do
      service = service(ctx, [ctx.staff])
      assert service.minimum_notice_minutes == 120
      assert service.cancellation_notice_minutes == 1440
    end

    test "times that have passed are never offered, not even to staff", ctx do
      service = service(ctx, [staff(ctx, "Always", all_week(~T[00:00:00], ~T[23:59:00]))])
      yesterday = day(-1)
      assert free_starts(ctx, service, yesterday) == []
      assert offered_online(ctx, service, yesterday) == []
    end

    defp offered_online(ctx, service, date) do
      {:ok, times} = visit(ctx, :free_times, %{service_id: service.id, from: date, to: date})
      times
    end
  end
end

defmodule Chironium.Scheduling.AccessTest do
  use Chironium.DataCase, async: false

  import Chironium.SchedulingFixtures

  require Ash.Query

  alias Chironium.Health.Patient
  alias Chironium.Scheduling.Allocation
  alias Chironium.Scheduling.Appointment
  alias Chironium.Scheduling.Attendee
  alias Chironium.Scheduling.Closure
  alias Chironium.Scheduling.Schedule
  alias Chironium.Scheduling.SeriesWithColleague
  alias Chironium.Scheduling.Service
  alias Chironium.Scheduling.Switch

  setup do
    ctx = scheduling_context()
    mine = staff(ctx, "Dr. Meier")
    theirs = staff(ctx, "Dr. Rossi")

    Map.merge(ctx, %{
      mine: mine,
      theirs: theirs,
      me: actor_for(ctx, mine),
      patient: patient(ctx),
      service: service(ctx, [mine, theirs])
    })
  end

  defp calendar(ctx, actor) do
    Allocation
    |> Ash.Query.for_read(
      :calendar,
      %{from: at(~T[00:00:00]), to: at(~T[00:00:00], 8)},
      opts(ctx, actor)
    )
    |> Ash.Query.load(appointment: [:service, :places_taken, attendees: :patient])
    |> Ash.read!()
  end

  defp visible(ctx, actor),
    do:
      Patient
      |> Ash.read!([page: [limit: 50]] ++ opts(ctx, actor))
      |> Map.fetch!(:results)
      |> Enum.map(& &1.id)

  defp forbidden?({:error, %Ash.Error.Forbidden{}}), do: true
  defp forbidden?(_result), do: false

  describe "the calendar" do
    test "shows a colleague's appointment as busy, without the patient or service", ctx do
      book!(ctx, ctx.service,
        schedule: ctx.theirs,
        client: ctx.patient,
        starts_at: at(~T[10:00:00])
      )

      assert [%{appointment: nil} = busy] = calendar(ctx, ctx.me)
      assert busy.schedule_id == ctx.theirs.id
      assert [%{appointment: %{service: %{name: "Consultation"}}}] = calendar(ctx, ctx.owner)
    end

    test "shows a colleague's appointment with a patient I already see", ctx do
      book!(ctx, ctx.service,
        schedule: ctx.mine,
        client: ctx.patient,
        starts_at: at(~T[09:00:00])
      )

      book!(ctx, ctx.service,
        schedule: ctx.theirs,
        client: ctx.patient,
        starts_at: at(~T[10:00:00])
      )

      assert [%{appointment: %{}}, %{appointment: %{attendees: [%{patient: %{}}]}}] =
               calendar(ctx, ctx.me)
    end

    test "in a colleague's session, only my patients are listed, but every place counts", ctx do
      yoga = service(ctx, [ctx.theirs], %{places: 12})
      session = book!(ctx, yoga, schedule: ctx.theirs, starts_at: at(~T[12:00:00]))

      book!(ctx, ctx.service,
        schedule: ctx.mine,
        client: ctx.patient,
        starts_at: at(~T[09:00:00])
      )

      {:ok, _} = add_client(ctx, session, ctx.patient)
      {:ok, _} = add_client(ctx, session, patient(ctx, "tom@example.com", "Tom", "Berg"))

      seen = ctx |> calendar(ctx.me) |> Enum.find(&(&1.appointment_id == session.id))
      assert seen.appointment.places_taken == 2
      assert [%{patient_id: id}] = seen.appointment.attendees
      assert id == ctx.patient.id
    end
  end

  describe "the care team" do
    test "booking opens the patient to the booked practitioner, once", ctx do
      visible = fn -> visible(ctx, ctx.me) end
      assert visible.() == []

      for time <- [~T[09:00:00], ~T[11:00:00]] do
        book!(ctx, ctx.service, schedule: ctx.mine, client: ctx.patient, starts_at: at(time))
      end

      assert visible.() == [ctx.patient.id]
      assert count(ctx, Chironium.Health.CareTeam) == 1
      assert count(ctx, Chironium.Health.CareTeamParticipant) == 1
    end

    test "joins the patient's existing team, and reactivates a former member", ctx do
      book!(ctx, ctx.service,
        schedule: ctx.theirs,
        client: ctx.patient,
        starts_at: at(~T[09:00:00])
      )

      book!(ctx, ctx.service,
        schedule: ctx.mine,
        client: ctx.patient,
        starts_at: at(~T[10:00:00])
      )

      assert count(ctx, Chironium.Health.CareTeam) == 1

      [participant] =
        Chironium.Health.CareTeamParticipant
        |> Ash.Query.filter(practitioner_id == ^ctx.mine.practitioner_id)
        |> Ash.read!(opts(ctx))

      update!(ctx, participant, :update, %{active: false})

      book!(ctx, ctx.service,
        schedule: ctx.mine,
        client: ctx.patient,
        starts_at: at(~T[12:00:00])
      )

      assert reload(ctx, participant).active
    end

    test "moving to a colleague, or joining a session, opens the patient to them too", ctx do
      them = actor_for(ctx, ctx.theirs)

      appointment =
        book!(ctx, ctx.service,
          schedule: ctx.mine,
          client: ctx.patient,
          starts_at: at(~T[09:00:00])
        )

      assert visible(ctx, them) == []

      {:ok, _} = move(ctx, appointment, starts_at: at(~T[09:00:00]), schedule: ctx.theirs)
      assert [_] = visible(ctx, them)

      session =
        book!(ctx, service(ctx, [ctx.theirs], %{places: 5}),
          schedule: ctx.theirs,
          starts_at: at(~T[12:00:00])
        )

      {:ok, _} = add_client(ctx, session, patient(ctx, "tom@example.com", "Tom", "Berg"))
      assert [_, _] = visible(ctx, them)
    end
  end

  describe "a practitioner" do
    setup ctx do
      # Being booked once puts the patient on the practitioner's care team.
      mine =
        book!(ctx, ctx.service,
          schedule: ctx.mine,
          client: ctx.patient,
          starts_at: at(~T[09:00:00])
        )

      theirs =
        book!(ctx, ctx.service,
          schedule: ctx.theirs,
          client: ctx.patient,
          starts_at: at(~T[09:00:00])
        )

      %{my_appointment: mine, their_appointment: theirs}
    end

    test "books, moves, marks and cancels on their own schedule", ctx do
      params = [schedule: ctx.mine, client: ctx.patient, starts_at: at(~T[10:00:00])]
      assert {:ok, appointment} = book(ctx, ctx.service, params, ctx.me)
      assert {:ok, moved} = move(ctx, appointment, [starts_at: at(~T[14:00:00])], ctx.me)
      [attendee] = attendees(ctx, moved)
      assert {:ok, arrived} = mark(ctx, attendee, :arrived, ctx.me)
      assert {:ok, _} = mark(ctx, arrived, :booked, ctx.me)
      assert {:ok, _} = cancel(ctx, reload(ctx, moved), %{}, ctx.me)

      series = Keyword.put(params, :starts_at, [at(~T[15:00:00]), at(~T[15:00:00], 14)])
      assert {:ok, _} = book_series(ctx, ctx.service, series, ctx.me)
    end

    test "can't touch a colleague's schedule, even with a patient they see", ctx do
      params = [schedule: ctx.theirs, client: ctx.patient, starts_at: at(~T[10:00:00])]
      assert forbidden?(book(ctx, ctx.service, params, ctx.me))
      assert forbidden?(book(ctx, ctx.service, Keyword.delete(params, :schedule), ctx.me))
      series = Keyword.put(params, :starts_at, [at(~T[10:00:00])])
      assert forbidden?(book_series(ctx, ctx.service, series, ctx.me))

      theirs = ctx.their_appointment
      assert {:error, _} = move(ctx, theirs, [starts_at: at(~T[14:00:00])], ctx.me)
      assert {:error, _} = cancel(ctx, theirs, %{}, ctx.me)
      [attendee] = attendees(ctx, theirs)
      assert {:error, _} = mark(ctx, attendee, :arrived, ctx.me)
      assert reload(ctx, theirs).version == 1
      assert [%{status: :booked}] = attendees(ctx, theirs)

      # Nor hand over their own appointment to a colleague.
      hand_over = [starts_at: at(~T[14:00:00]), schedule: ctx.theirs]
      assert forbidden?(move(ctx, ctx.my_appointment, hand_over, ctx.me))
    end

    test "can't change a series with a colleague from one of their own on", ctx do
      {:ok, series} =
        book_series(ctx, ctx.service,
          schedule: ctx.mine,
          client: ctx.patient,
          starts_at: for(days <- [7, 14, 21], do: at(~T[10:00:00], days))
        )

      [first, second, third] = Ash.load!(series, :appointments, opts(ctx)).appointments
      {:ok, second} = move(ctx, second, starts_at: second.starts_at, schedule: ctx.theirs)

      preview = %{scope: :later, expected_series: preview_versions([first, second, third])}

      for result <- [
            cancel(ctx, first, preview, ctx.me),
            move(ctx, first, Map.put(preview, :starts_at, at(~T[11:00:00])), ctx.me)
          ] do
        assert {:error, %{errors: [%SeriesWithColleague{}]}} = result
      end

      assert Enum.map([first, second, third], &reload(ctx, &1).starts_at) ==
               Enum.map([first, second, third], & &1.starts_at)

      assert reload(ctx, second).status == :booked

      # Their own remain theirs, and so does the end of a series without colleagues.
      assert {:ok, _} = move(ctx, first, [starts_at: at(~T[11:00:00])], ctx.me)

      assert {:ok, _} =
               cancel(
                 ctx,
                 third,
                 %{scope: :later, expected_series: preview_versions([third])},
                 ctx.me
               )

      # An owner can change everyone's.
      first = reload(ctx, first)

      assert {:ok, _} =
               cancel(
                 ctx,
                 first,
                 %{scope: :later, expected_series: preview_versions([first, second])},
                 ctx.owner
               )

      assert reload(ctx, second).status == :cancelled
    end

    test "can't book a series for a colleague by naming them next to their own schedule", ctx do
      params = [client: ctx.patient, starts_at: [at(~T[10:00:00])], staff_id: ctx.theirs.id]
      mine = Keyword.put(params, :schedule, ctx.mine)

      book!(ctx, ctx.service,
        schedule: ctx.mine,
        client: ctx.patient,
        starts_at: at(~T[15:00:00])
      )

      assert error_code(book_series(ctx, ctx.service, mine, ctx.me)) == :not_bookable
      assert forbidden?(book_series(ctx, ctx.service, params, ctx.me))
    end

    test "can't add anyone to a colleague's session", ctx do
      yoga = service(ctx, [ctx.mine, ctx.theirs], %{places: 5})
      theirs = book!(ctx, yoga, schedule: ctx.theirs, starts_at: at(~T[12:00:00]))
      mine = book!(ctx, yoga, schedule: ctx.mine, starts_at: at(~T[12:00:00]))

      assert forbidden?(add_client(ctx, theirs, ctx.patient, %{}, ctx.me))
      assert {:ok, _} = add_client(ctx, mine, ctx.patient, %{}, ctx.me)
    end

    test "can't gain access to a hidden patient by booking them", ctx do
      hidden = patient(ctx, "tom@example.com", "Tom", "Berg")
      params = [schedule: ctx.mine, client: hidden, starts_at: at(~T[10:00:00])]

      assert {:error, _} = book(ctx, ctx.service, params, ctx.me)

      assert {:error, _} =
               book_series(
                 ctx,
                 ctx.service,
                 Keyword.put(params, :starts_at, [at(~T[10:00:00])]),
                 ctx.me
               )

      assert visible(ctx, ctx.me) == [ctx.patient.id]
    end

    test "can't change settings, while an owner can", ctx do
      create = &(&1 |> Ash.Changeset.for_create(:create, &2, opts(ctx, &3)) |> Ash.create())
      room = %{name: "Room", kind: :room}

      closure = %{
        starts_at: at(~T[09:00:00]),
        ends_at: at(~T[10:00:00]),
        schedule_id: ctx.mine.id
      }

      service = %{name: "Massage", duration_minutes: 30, schedule_ids: [ctx.mine.id]}

      for {resource, params} <- [{Schedule, room}, {Closure, closure}, {Service, service}] do
        assert forbidden?(create.(resource, params, ctx.me))
        assert {:ok, _} = create.(resource, params, ctx.owner)
      end

      hours = %{working_hours: all_week()}
      assert {:error, _} = change(ctx, ctx.mine, :set_working_hours, hours, ctx.me)
      assert {:ok, _} = change(ctx, ctx.mine, :set_working_hours, hours, ctx.owner)
      assert {:error, _} = change(ctx, ctx.service, :update, %{name: "Changed"}, ctx.me)
    end

    test "knows which schedules they manage", ctx do
      manageable = fn actor ->
        Schedule
        |> Ash.Query.load(:manageable)
        |> Ash.read!(opts(ctx, actor))
        |> Enum.filter(& &1.manageable)
      end

      assert Enum.map(manageable.(ctx.me), & &1.id) == [ctx.mine.id]
      assert length(manageable.(ctx.owner)) == 2
    end
  end

  test "a practitioner's schedule can't be deleted or added by hand", ctx do
    assert {:error, _} = Ash.destroy(ctx.mine, opts(ctx, ctx.owner))

    assert {:error, _} =
             Schedule
             |> Ash.Changeset.for_create(
               :create,
               %{name: "X", kind: :staff},
               opts(ctx, ctx.owner)
             )
             |> Ash.create()
  end

  test "deleted services and rooms keep their name on existing appointments", ctx do
    room = room(ctx, "Room 1")
    service = service(ctx, [ctx.mine, room], %{name: "Massage"})
    book!(ctx, service, schedule: ctx.mine, client: ctx.patient, starts_at: at(~T[10:00:00]))
    Ash.destroy!(service, opts(ctx, ctx.owner))
    Ash.destroy!(room, opts(ctx, ctx.owner))

    allocations = ctx |> calendar(ctx.owner) |> Ash.load!(:schedule, opts(ctx))
    assert Enum.all?(allocations, &(&1.appointment.service.name == "Massage"))
    assert "Room 1" in Enum.map(allocations, & &1.schedule.name)
  end

  describe "the switch" do
    test "is off for a new organization, whose practitioners still get a schedule", _ctx do
      owner = Chironium.Generator.generate(Chironium.Generator.user())
      organization = Chironium.Generator.generate(Chironium.Generator.organization(actor: owner))
      refute organization.scheduling_enabled
      refute Switch.enabled?("org_#{organization.id}")
    end

    test "the server refuses every request while it is off, and the data stays", ctx do
      appointment =
        book!(ctx, ctx.service,
          schedule: ctx.mine,
          client: ctx.patient,
          starts_at: at(~T[10:00:00])
        )

      {:ok, _} = Switch.set(ctx.organization.slug, false)

      for resource <- [Appointment, Attendee, Allocation, Schedule, Service, Closure],
          actor <- [ctx.owner, ctx.me] do
        assert {:error, %Ash.Error.Forbidden{}} = Ash.read(resource, opts(ctx, actor))
      end

      params = [schedule: ctx.mine, client: ctx.patient, starts_at: at(~T[12:00:00])]
      assert forbidden?(book(ctx, ctx.service, params, ctx.owner))
      assert {:error, _} = cancel(ctx, appointment, %{}, ctx.owner)

      for {action, input} <- [
            free_times: %{service_id: ctx.service.id, from: day(), to: day()},
            calendar_times: %{schedule_ids: [ctx.mine.id], from: day()}
          ] do
        assert {:error, %Ash.Error.Forbidden{}} =
                 Appointment
                 |> Ash.ActionInput.for_action(action, input, opts(ctx, ctx.owner))
                 |> Ash.run_action()
      end

      {:ok, _} = Switch.set(ctx.organization.slug, true)
      assert [%{id: id}] = Ash.read!(Appointment, opts(ctx, ctx.owner))
      assert id == appointment.id
    end

    test "an owner sees the setting but can't change it", ctx do
      organization =
        Ash.get!(Chironium.Accounts.Organization, ctx.organization.id, actor: ctx.owner)

      assert organization.scheduling_enabled

      assert {:error, _} =
               organization
               |> Ash.Changeset.for_update(:update, %{scheduling_enabled: false},
                 actor: ctx.owner
               )
               |> Ash.update()

      assert {:error, %Ash.Error.Forbidden{}} =
               organization
               |> Ash.Changeset.for_update(:switch_scheduling, %{scheduling_enabled: false},
                 actor: ctx.owner
               )
               |> Ash.update()
    end

    test "switching on adds schedules for practitioners from before, once", ctx do
      Chironium.Repo.query!(~s(DELETE FROM "#{ctx.tenant}".working_hours))
      Chironium.Repo.query!(~s(DELETE FROM "#{ctx.tenant}".service_schedules))
      Chironium.Repo.query!(~s(DELETE FROM "#{ctx.tenant}".schedules_versions))
      Chironium.Repo.query!(~s(DELETE FROM "#{ctx.tenant}".schedules))

      for _ <- 1..2, do: {:ok, _} = Switch.set(ctx.organization.slug, true)
      assert count(ctx, Schedule) == 2
    end

    test "the server command reports an unknown organization", _ctx do
      assert_raise RuntimeError, ~r/No organization has the slug "nope"/, fn ->
        Chironium.Release.switch_scheduling("nope", true)
      end
    end
  end
end

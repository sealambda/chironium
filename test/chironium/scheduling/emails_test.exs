defmodule Chironium.Scheduling.EmailsTest do
  use Chironium.DataCase, async: false
  use Oban.Testing, repo: Chironium.Repo

  import Chironium.SchedulingFixtures
  import Swoosh.TestAssertions

  alias Chironium.Repo
  alias Chironium.Scheduling.Switch
  alias Chironium.Workers.NotificationEmailWorker

  setup do
    ctx = scheduling_context()
    staff = staff(ctx)

    Map.merge(ctx, %{
      staff: staff,
      patient: patient(ctx),
      service: service(ctx, [staff], %{name: "Fertility consultation"})
    })
  end

  defp book_at(ctx, starts_at, params \\ []),
    do:
      book!(
        ctx,
        ctx.service,
        Keyword.merge([schedule: ctx.staff, client: ctx.patient, starts_at: starts_at], params)
      )

  defp jobs(type) do
    [worker: NotificationEmailWorker]
    |> all_enqueued()
    |> Enum.filter(&(&1.args["type"] == "appointment_#{type}"))
  end

  defp deliver([job]), do: perform_job(NotificationEmailWorker, job.args)

  defp forget_jobs, do: Repo.delete_all(Oban.Job)

  test "a confirmation goes out right away, without the service", ctx do
    book_at(ctx, at(~T[10:00:00]))
    assert :ok = deliver(jobs(:booked))

    assert_email_sent(fn email ->
      assert email.to == [{"", "ana@example.com"}]
      assert email.subject == "Your appointment at #{ctx.organization.name}"

      for body <- [email.html_body, email.text_body] do
        assert body =~ "10:00 (Europe/Madrid)"
        assert body =~ to_string(day().year)
        assert body =~ "/booking/cancel?token="
        refute body =~ "Fertility"
        refute body =~ "Meier"
        refute body =~ "Ana"
      end

      true
    end)
  end

  test "a reminder goes out 24 hours before", ctx do
    book_at(ctx, at(~T[10:00:00]))
    assert [job] = jobs(:reminder)
    assert DateTime.compare(job.scheduled_at, at(~T[10:00:00], 6)) == :eq

    assert :ok = deliver([job])
    assert_email_sent(subject: "Reminder: your appointment at #{ctx.organization.name}")
  end

  test "an appointment less than 24 hours away has no reminder", ctx do
    set_hours(ctx.staff, ctx, all_week(~T[00:00:00], ~T[23:59:00]))
    soon = DateTime.utc_now() |> DateTime.add(3, :hour) |> DateTime.truncate(:second)
    # Late in the evening the appointment could cross midnight, outside these hours.
    soon = if clock(soon) > "22:30", do: DateTime.add(soon, 3, :hour), else: soon
    book_at(ctx, soon)

    assert [_] = jobs(:booked)
    assert jobs(:reminder) == []
  end

  test "moving emails the new time, and drops the old reminder", ctx do
    appointment = book_at(ctx, at(~T[10:00:00]))
    [old_reminder] = jobs(:reminder)
    forget_jobs()

    {:ok, _} = move(ctx, appointment, starts_at: at(~T[15:00:00], 9))
    assert :ok = deliver(jobs(:moved))
    assert_email_sent(fn email -> assert email.text_body =~ "15:00 (Europe/Madrid)" end)

    assert {:cancel, _} = deliver([old_reminder])
    assert [new_reminder] = jobs(:reminder)
    assert DateTime.compare(new_reminder.scheduled_at, at(~T[15:00:00], 8)) == :eq
    assert :ok = deliver([new_reminder])
  end

  test "changing only the practitioner, or moving back, keeps one reminder", ctx do
    colleague = staff(ctx, "Dr. Rossi")
    service = service(ctx, [ctx.staff, colleague])
    starts_at = at(~T[10:00:00])
    booking = [schedule: ctx.staff, client: ctx.patient, starts_at: starts_at]
    appointment = book!(ctx, service, booking)

    {:ok, appointment} = move(ctx, appointment, starts_at: starts_at, schedule: colleague)
    assert [_] = jobs(:reminder)
    assert jobs(:moved) == []
    assert :ok = deliver(jobs(:practitioner_changed))

    assert_email_sent(fn email ->
      assert email.subject == "New practitioner for your appointment at #{ctx.organization.name}"
      assert email.text_body =~ "The time stays the same."
      assert email.text_body =~ "10:00 (Europe/Madrid)"
      refute email.text_body =~ "Rossi"
      true
    end)

    {:ok, appointment} = move(ctx, appointment, starts_at: at(~T[12:00:00]))
    assert [_] = jobs(:moved)
    {:ok, _} = move(ctx, appointment, starts_at: starts_at)
    current = DateTime.to_iso8601(starts_at)
    assert [_] = Enum.filter(jobs(:reminder), &(&1.args["params"]["starts_at"] == current))
  end

  test "one email tells about a new time and practitioner together", ctx do
    colleague = staff(ctx, "Dr. Rossi")
    service = service(ctx, [ctx.staff, colleague])
    booking = [schedule: ctx.staff, client: ctx.patient, starts_at: at(~T[10:00:00])]
    appointment = book!(ctx, service, booking)

    {:ok, appointment} =
      move(ctx, appointment, starts_at: at(~T[12:00:00]), schedule: colleague)

    assert jobs(:practitioner_changed) == []
    assert :ok = deliver(jobs(:moved))
    assert_email_sent(&(&1.text_body =~ "You will see a different practitioner."))

    forget_jobs()
    {:ok, _} = move(ctx, appointment, starts_at: at(~T[10:00:00]))
    assert :ok = deliver(jobs(:moved))
    assert_email_sent(&(not (&1.text_body =~ "practitioner")))
  end

  test "changing only the room sends no email", ctx do
    [blue, green] = [room(ctx, "Blue"), room(ctx, "Green")]
    service = service(ctx, [ctx.staff, blue, green])
    starts_at = at(~T[10:00:00])
    booking = [schedule: ctx.staff, client: ctx.patient, starts_at: starts_at]
    appointment = book!(ctx, service, booking)
    forget_jobs()

    used = ctx |> active_allocations(appointment) |> Enum.map(& &1.schedule_id)
    other = if blue.id in used, do: green, else: blue
    {:ok, _} = move(ctx, appointment, starts_at: starts_at, schedule: other)
    assert other.id in (ctx |> active_allocations(appointment) |> Enum.map(& &1.schedule_id))
    assert jobs(:moved) ++ jobs(:practitioner_changed) == []
  end

  test "a moved no-show hears about the new time", ctx do
    appointment = book_at(ctx, at(~T[10:00:00]))
    [attendee] = attendees(ctx, appointment)
    {:ok, _} = mark(ctx, attendee, :no_show)
    {:ok, _} = move(ctx, appointment, starts_at: at(~T[15:00:00]))
    assert :ok = deliver(jobs(:moved))
  end

  test "emails go to the address the client booked with, while they still have it", ctx do
    emails = &for(value <- &1, do: %{system: :email, value: value, use: :home})

    patient =
      create!(ctx, Chironium.Health.Patient, :create_patient_with_person, %{
        person: %{
          name: [%{given: ["Nora"], family: "Vidal"}],
          telecom: emails.(["old@example.com", "Nora@example.com"])
        }
      })

    {:ok, _} =
      visit(ctx, :book, %{
        service_id: ctx.service.id,
        starts_at: at(~T[10:00:00]),
        request_id: Ash.UUID.generate(),
        given_name: "Nora",
        family_name: "Vidal",
        email: " nora@example.com"
      })

    assert :ok = deliver(jobs(:booked))
    assert_email_sent(to: "Nora@example.com")

    Chironium.CRM.Person
    |> Ash.get!(patient.person_id, opts(ctx))
    |> Ash.Changeset.for_update(:update, %{telecom: emails.(["old@example.com"])}, opts(ctx))
    |> Ash.update!()

    assert :ok = deliver(jobs(:reminder))
    assert_email_sent(to: "old@example.com")
  end

  test "a corrected address gets its own confirmation", ctx do
    wrong = %{
      service_id: ctx.service.id,
      starts_at: at(~T[10:00:00]),
      request_id: Ash.UUID.generate(),
      given_name: "Nora",
      family_name: "Vidal",
      email: "noar@example.com"
    }

    {:ok, _} = visit(ctx, :book, wrong)
    forget_jobs()
    {:ok, _} = visit(ctx, :book, %{wrong | email: "nora@example.com"})

    assert :ok = deliver(jobs(:booked))
    assert_email_sent(to: "nora@example.com")
  end

  test "cancelling emails the client, and drops the reminder and a late confirmation", ctx do
    appointment = book_at(ctx, at(~T[10:00:00]))
    [reminder] = jobs(:reminder)
    [confirmation] = jobs(:booked)

    {:ok, _} = cancel(ctx, appointment)
    assert :ok = deliver(jobs(:cancelled))

    assert_email_sent(fn email ->
      assert email.subject == "Your appointment at #{ctx.organization.name} is cancelled"
      refute email.html_body =~ "/booking/cancel"
      refute email.html_body =~ "Fertility"
      true
    end)

    assert {:cancel, _} = deliver([reminder])
    assert {:cancel, _} = deliver([confirmation])
    assert_no_email_sent()
  end

  test "a series sends one confirmation with every date, and a reminder for each", ctx do
    {:ok, _} =
      book_series(ctx, ctx.service,
        schedule: ctx.staff,
        client: ctx.patient,
        starts_at: for(days <- [7, 14, 21], do: at(~T[10:00:00], days))
      )

    assert length(jobs(:reminder)) == 3
    assert :ok = deliver(jobs(:booked))

    assert_email_sent(fn email ->
      assert email.subject == "Your 3 appointments at #{ctx.organization.name}"
      assert length(Regex.scan(~r/10:00 \(Europe/, email.text_body)) == 3
    end)
  end

  test "each client of a cancelled session gets their own email", ctx do
    yoga = service(ctx, [ctx.staff], %{places: 5})
    session = book!(ctx, yoga, schedule: ctx.staff, starts_at: at(~T[12:00:00]))
    {:ok, _} = add_client(ctx, session, ctx.patient)
    {:ok, place} = add_client(ctx, session, patient(ctx, "tom@example.com", "Tom", "Berg"))
    forget_jobs()

    # Tom left before, so only Ana is told.
    {:ok, _} = cancel(ctx, place)
    assert [_] = jobs(:cancelled)
    forget_jobs()
    {:ok, _} = cancel(ctx, session)
    assert :ok = deliver(jobs(:cancelled))
    assert_email_sent(to: "ana@example.com")
  end

  test "uses the organization's language", ctx do
    ctx.organization
    |> Ash.Changeset.for_update(:update, %{preferred_locale: "es"}, authorize?: false)
    |> Ash.update!()

    book_at(ctx, at(~T[10:00:00]))
    assert :ok = deliver(jobs(:booked))

    assert_email_sent(fn email ->
      assert email.subject == "Tu cita en #{ctx.organization.name}"
      assert email.text_body =~ "Cancelar esta cita"
    end)
  end

  test "a client without an email address is still booked", ctx do
    book_at(ctx, at(~T[10:00:00]), client: patient(ctx, nil, "Tom", "Berg"))
    assert {:cancel, _} = deliver(jobs(:booked))
  end

  test "nothing is sent once scheduling is off, not even queued emails", ctx do
    book_at(ctx, at(~T[10:00:00]))
    {:ok, _} = Switch.set(ctx.organization.slug, false)

    assert {:cancel, _} = deliver(jobs(:booked))
    assert {:cancel, _} = deliver(jobs(:reminder))
    assert_no_email_sent()
  end

  test "sample data sends nothing", ctx do
    Chironium.Seed.Appointments.seed(ctx.tenant, [ctx.patient])
    assert count(ctx, Chironium.Scheduling.Appointment) > 0
    assert all_enqueued(worker: NotificationEmailWorker) == []
  end
end

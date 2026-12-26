defmodule ChironiumWeb.OnlineAppointmentTest do
  use ChironiumWeb.ConnCase, async: false
  use Oban.Testing, repo: Chironium.Repo

  import Chironium.SchedulingFixtures
  import Swoosh.TestAssertions

  alias Chironium.Scheduling.Appointment
  alias Chironium.Scheduling.CancelLink
  alias Chironium.Scheduling.JoinLink
  alias Chironium.Scheduling.Service
  alias Chironium.Scheduling.Switch
  alias Chironium.Workers.NotificationEmailWorker

  @meier "https://zoom.example.com/j/123?pwd=abc"
  @rossi "https://meet.example.com/rossi"

  setup do
    ctx = scheduling_context()
    staff = staff(ctx)
    colleague = staff(ctx, "Dr. Rossi")
    service = online_service(ctx, [{staff, @meier}, {colleague, @rossi}])

    appointment =
      book!(ctx, service, schedule: staff, client: patient(ctx), starts_at: at(~T[10:00:00]))

    [attendee] = attendees(ctx, appointment)

    Map.merge(ctx, %{
      staff: staff,
      colleague: colleague,
      service: service,
      appointment: appointment,
      attendee: attendee
    })
  end

  defp token(url), do: URI.decode_query(URI.parse(url).query)["token"]
  defp join(ctx), do: join(ctx, token(JoinLink.url(ctx.attendee.id, ctx.tenant)))
  defp join(ctx, token), do: get(ctx.conn, ~p"/booking/join?#{[token: token]}")

  defp video_url(ctx, actor \\ nil) do
    access = if actor, do: [actor: actor], else: [authorize?: false]
    options = [tenant: ctx.tenant, load: :video_url] ++ access
    Ash.get!(Appointment, ctx.appointment.id, options).video_url
  end

  defp emailed(type) do
    [job] =
      [worker: NotificationEmailWorker]
      |> all_enqueued()
      |> Enum.filter(&(&1.args["type"] == "appointment_#{type}"))

    :ok = perform_job(NotificationEmailWorker, job.args)
    assert_received {:email, email}
    email.text_body
  end

  describe "the join link" do
    test "opens the practitioner's video room, without passing on the private link", ctx do
      conn = join(ctx)
      assert redirected_to(conn) == @meier
      assert get_resp_header(conn, "referrer-policy") == ["no-referrer"]
    end

    test "follows the appointment to another practitioner, and a changed address", ctx do
      {:ok, _} =
        move(ctx, ctx.appointment, starts_at: at(~T[10:00:00]), schedule: ctx.colleague)

      assert redirected_to(join(ctx)) == @rossi

      new = "https://meet.example.com/new"

      links = [
        %{schedule_id: ctx.staff.id, url: @meier},
        %{schedule_id: ctx.colleague.id, url: new}
      ]

      update!(ctx, ctx.service, :update, %{video_links: links})
      assert redirected_to(join(ctx)) == new
    end

    test "still works when the practitioner no longer provides the service", ctx do
      update!(ctx, ctx.service, :update, %{schedule_ids: [ctx.colleague.id]})
      assert redirected_to(join(ctx)) == @meier
    end

    test "still works after the service was deleted", ctx do
      Ash.destroy!(ctx.service, opts(ctx))
      assert redirected_to(join(ctx)) == @meier
    end

    test "opens nothing for a cancelled appointment", ctx do
      {:ok, _} = cancel(ctx, ctx.appointment)
      assert ctx |> join() |> html_response(200) =~ "This appointment was cancelled"
    end

    test "opens nothing without a video room", ctx do
      update!(ctx, ctx.service, :update, %{online: false, video_links: []})
      assert ctx |> join() |> html_response(200) =~ "This appointment has no video call"
    end

    test "works until an hour after the end", ctx do
      ended = fn minutes_ago ->
        ends_at = DateTime.add(DateTime.utc_now(), -minutes_ago, :minute)

        JoinLink.state(%{
          status: :booked,
          appointment: %{status: :booked, ends_at: ends_at, video_url: @meier}
        })
      end

      assert ended.(59) == {:open, @meier}
      assert ended.(61) == :past
    end

    test "can't be forged, used to cancel, or used while scheduling is off", ctx do
      assert ctx |> join("nonsense") |> html_response(404)
      assert ctx |> join(token(CancelLink.url(ctx.attendee.id, ctx.tenant))) |> html_response(404)

      joining = token(JoinLink.url(ctx.attendee.id, ctx.tenant))
      assert ctx.conn |> get(~p"/booking/cancel?#{[token: joining]}") |> html_response(404)

      {:ok, _} = Switch.set(ctx.organization.slug, false)
      assert ctx |> join() |> html_response(404)
    end
  end

  test "emails carry the join link, never the video room", ctx do
    for body <- [emailed(:booked), emailed(:reminder)] do
      assert body =~ "/booking/join?token="
      refute body =~ "zoom"
    end

    {:ok, _} = cancel(ctx, ctx.appointment)
    refute emailed(:cancelled) =~ "/booking/join"
  end

  test "emails about an appointment in person have no join link", ctx do
    Chironium.Repo.delete_all(Oban.Job)
    service = service(ctx, [ctx.staff])
    client = patient(ctx, "tom@example.com", "Tom")
    book!(ctx, service, schedule: ctx.staff, client: client, starts_at: at(~T[12:00:00]))
    refute emailed(:booked) =~ "/booking/join"
  end

  test "someone who leaves a session gets no join link, though it goes ahead", ctx do
    yoga = online_service(ctx, [{ctx.staff, @meier}], %{name: "Yoga", places: 2})
    session = book!(ctx, yoga, schedule: ctx.staff, starts_at: at(~T[12:00:00]))
    {:ok, place} = add_client(ctx, session, patient(ctx, "tom@example.com", "Tom"))
    Chironium.Repo.delete_all(Oban.Job)

    {:ok, _} = CancelLink.cancel(place)
    refute emailed(:cancelled) =~ "/booking/join"
  end

  describe "after the service changes" do
    test "to in person, booked appointments stay online and new ones don't", ctx do
      update!(ctx, ctx.service, :update, %{online: false})
      assert redirected_to(join(ctx)) == @meier

      {:ok, moved} = move(ctx, ctx.appointment, starts_at: at(~T[14:00:00]))
      assert moved.online
      assert redirected_to(join(ctx)) == @meier

      booking = [schedule: ctx.staff, client: patient(ctx, "tom@example.com", "Tom")]
      refute book!(ctx, ctx.service, [starts_at: at(~T[10:00:00])] ++ booking).online
    end

    test "to online, booked appointments and sessions stay in person", ctx do
      visit = service(ctx, [ctx.staff], %{name: "Visit"})
      yoga = service(ctx, [ctx.staff], %{name: "Yoga", places: 2})
      client = patient(ctx, "tom@example.com", "Tom")
      booking = [schedule: ctx.staff, client: client, starts_at: at(~T[12:00:00])]
      appointment = book!(ctx, visit, booking)
      session = book!(ctx, yoga, schedule: ctx.staff, starts_at: at(~T[14:00:00]))

      links = [%{schedule_id: ctx.staff.id, url: @meier}]

      for service <- [visit, yoga],
          do: update!(ctx, service, :update, %{online: true, video_links: links})

      assert video_url(%{ctx | appointment: appointment}) == nil
      assert video_url(%{ctx | appointment: session}) == nil

      page = %{organization: to_string(ctx.organization.slug), service_id: yoga.id}
      assert {:ok, [%{online: false}]} = visit(ctx, :sessions, page)
    end
  end

  test "a series booked online is online on every date", ctx do
    starts_at = [at(~T[12:00:00]), at(~T[12:00:00], 14)]
    booking = [schedule: ctx.staff, client: patient(ctx, "tom@example.com", "Tom")]
    assert {:ok, series} = book_series(ctx, ctx.service, [starts_at: starts_at] ++ booking)
    appointments = Ash.load!(series, :appointments, opts(ctx)).appointments
    assert Enum.map(appointments, & &1.online) == [true, true]
  end

  test "staff see where to join, until the appointment is cancelled", ctx do
    assert video_url(ctx, actor_for(ctx, ctx.staff)) == @meier
    {:ok, _} = cancel(ctx, ctx.appointment)
    assert video_url(ctx) == nil
  end

  test "the booking page says which services are online, but not where", ctx do
    service(ctx, [ctx.staff], %{name: "In person"})
    assert {:ok, page} = visit(ctx, :page, %{organization: to_string(ctx.organization.slug)})

    assert Enum.map(page.services, &{&1.name, &1.online}) == [
             {"Consultation", true},
             {"In person", false}
           ]

    refute inspect(page) =~ "zoom"
  end

  describe "settings" do
    defp create(ctx, params) do
      params = Map.merge(%{name: "Video", duration_minutes: 30, online: true}, params)
      Service |> Ash.Changeset.for_create(:create, params, opts(ctx)) |> Ash.create()
    end

    test "every practitioner of an online service needs a link, but rooms don't", ctx do
      room = room(ctx)
      links = [%{schedule_id: ctx.staff.id, url: @meier}]
      both = [ctx.staff.id, ctx.colleague.id]

      assert {:error, error} = create(ctx, %{schedule_ids: both, video_links: links})
      assert Exception.message(error) =~ "Every practitioner needs a video link."
      assert {:ok, _} = create(ctx, %{schedule_ids: [ctx.staff.id, room.id], video_links: links})
      assert {:ok, _} = create(ctx, %{schedule_ids: both, online: false})

      in_person = service(ctx, [ctx.staff])
      changeset = Ash.Changeset.for_update(in_person, :update, %{online: true}, opts(ctx))
      assert {:error, _} = Ash.update(changeset)
    end

    test "only secure web addresses are accepted", ctx do
      for url <- [
            "http://zoom.example.com/j/1",
            "javascript:alert(1)//a.b",
            "https://zoom.example.com@evil.example",
            "https://zoom",
            "https://zoom.example.com/j/1 2",
            "zoom.example.com/j/1"
          ] do
        links = [%{schedule_id: ctx.staff.id, url: url}]
        assert {:error, _} = create(ctx, %{schedule_ids: [ctx.staff.id], video_links: links}), url
      end
    end
  end
end

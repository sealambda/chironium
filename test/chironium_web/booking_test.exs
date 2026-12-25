defmodule ChironiumWeb.BookingTest do
  use ChironiumWeb.ConnCase, async: false

  import Chironium.SchedulingFixtures

  alias Chironium.Health.Patient
  alias Chironium.CRM.Person
  alias Chironium.Scheduling.Appointment
  alias Chironium.Scheduling.CancelLink
  alias Chironium.Scheduling.Switch
  alias ChironiumWeb.Plugs.PortalRateLimit

  @page_query "query BookingPage($organization: String!) { bookingPage(organization: $organization) { organizationName } }"

  setup do
    stub_vite_manifest()
    ctx = scheduling_context()
    staff = staff(ctx)

    Map.merge(ctx, %{
      staff: staff,
      service: service(ctx, [staff], %{name: "Consultation"}),
      slug: to_string(ctx.organization.slug)
    })
  end

  defp visitor(ctx, params \\ %{}) do
    Map.merge(
      %{
        service_id: ctx.service.id,
        starts_at: at(~T[10:00:00]),
        request_id: Ash.UUID.generate(),
        given_name: "Nora",
        family_name: "Vidal",
        email: "nora@example.com",
        phone: "+34 600 000 000"
      },
      params
    )
  end

  defp portal_documents,
    do:
      :chironium
      |> Application.app_dir("priv/graphql/portal-documents.json")
      |> File.read!()
      |> Jason.decode!()

  defp people(ctx), do: Ash.read!(Person, opts(ctx) ++ [page: [limit: 50]]).results

  describe "the page" do
    test "opens at the organization's address, and only while scheduling is on", ctx do
      conn = get(ctx.conn, ~p"/book/#{ctx.slug}")
      assert html_response(conn, 200) =~ ~s(id="root")
      assert get_resp_header(conn, "referrer-policy") == ["no-referrer"]
      refute conn.resp_body =~ "posthog"

      {:ok, _} = Switch.set(ctx.slug, false)
      assert ctx.conn |> get(~p"/book/#{ctx.slug}") |> html_response(404) =~ "Page not found"
      assert ctx.conn |> get(~p"/book/unknown") |> html_response(404) =~ "Page not found"
    end

    test "every request is refused while scheduling is off", ctx do
      {:ok, _} = Switch.set(ctx.slug, false)
      range = %{service_id: ctx.service.id, from: day(), to: day()}

      assert {:error, _} = visit(ctx, :page, %{})
      assert {:error, _} = visit(ctx, :free_times, range)
      assert {:error, _} = visit(ctx, :sessions, %{service_id: ctx.service.id})
      assert {:error, _} = visit(ctx, :book, visitor(ctx))
      assert people(ctx) == []
    end

    test "lists only services clients can book, with their practitioners", ctx do
      service(ctx, [ctx.staff], %{name: "Internal", staff_only: true})
      service(ctx, [], %{name: "Nobody provides this"})
      service(ctx, [ctx.staff], %{name: "Yoga", places: 12})

      assert {:ok, page} = visit(ctx, :page, %{})
      assert page.organization_name == ctx.organization.name

      assert Enum.map(page.services, &{&1.name, &1.group}) == [
               {"Consultation", false},
               {"Yoga", true}
             ]

      assert [%{name: "Dr. Meier"}] = hd(page.services).practitioners
    end

    test "hides archived practitioners", ctx do
      practitioner = Ash.get!(Chironium.Health.Practitioner, ctx.staff.practitioner_id, opts(ctx))
      Ash.destroy!(practitioner, opts(ctx))
      assert {:ok, %{services: []}} = visit(ctx, :page, %{})
    end
  end

  describe "the endpoint" do
    test "runs only persisted documents, and refuses other queries", ctx do
      conn =
        ctx.conn |> init_test_session(%{}) |> put_req_header("content-type", "application/json")

      body = Jason.encode!(%{query: @page_query, variables: %{organization: ctx.slug}})
      assert conn |> post("/book/gql", body) |> Map.fetch!(:status) == 400
    end

    test "is the only way to the booking queries, because it limits requests", ctx do
      conn =
        ctx.conn |> init_test_session(%{}) |> put_req_header("content-type", "application/json")

      ask = fn conn, path, body ->
        conn |> post(path, Jason.encode!(body)) |> json_response(200)
      end

      variables = %{organization: ctx.slug}

      {id, _query} =
        Enum.find(portal_documents(), fn {_id, query} -> query =~ "query BookingPage" end)

      assert %{"data" => %{"bookingPage" => %{"organizationName" => _}}} =
               ask.(conn, "/book/gql", %{id: id, variables: variables})

      assert %{"errors" => [%{"code" => "forbidden"}]} =
               ask.(conn, "/gql", %{query: @page_query, variables: variables})
    end

    test "gives visitors nothing but the booking actions", ctx do
      book!(ctx, ctx.service,
        schedule: ctx.staff,
        client: patient(ctx),
        starts_at: at(~T[10:00:00])
      )

      for resource <- [
            Appointment,
            Patient,
            Chironium.Scheduling.Schedule,
            Chironium.Scheduling.Service
          ] do
        result =
          resource
          |> Ash.Query.for_read(:read, %{}, tenant: ctx.tenant, actor: nil, authorize?: true)
          |> Ash.read(page: if(resource == Patient, do: [limit: 5], else: false))

        assert match?({:error, %Ash.Error.Forbidden{}}, result) or
                 result == {:ok, []} or match?({:ok, %{results: []}}, result),
               "#{inspect(resource)}: #{inspect(result, limit: 5, printable_limit: 300)}"
      end

      assert {:error, %Ash.Error.Forbidden{}} =
               Appointment
               |> Ash.Changeset.for_create(
                 :book_online,
                 %{
                   service_id: ctx.service.id,
                   starts_at: at(~T[12:00:00]),
                   client_id: Ash.UUID.generate()
                 },
                 tenant: ctx.tenant,
                 actor: nil,
                 authorize?: true
               )
               |> Ash.create()
    end

    test "limits bookings per client and per email address", ctx do
      previous = Application.get_env(:chironium, PortalRateLimit)
      on_exit(fn -> Application.put_env(:chironium, PortalRateLimit, previous) end)
      Application.put_env(:chironium, PortalRateLimit, booking_limit: 2, booking_email_limit: 1)

      ip = "203.0.113.#{rem(System.unique_integer([:positive]), 250)}-#{System.unique_integer()}"
      email = fn -> "limit#{System.unique_integer([:positive])}@example.com" end

      assert PortalRateLimit.booking_allowed?(ip, email.())
      assert PortalRateLimit.booking_allowed?(ip, email.())
      refute PortalRateLimit.booking_allowed?(ip, email.())

      address = email.()
      assert PortalRateLimit.booking_allowed?("#{ip}a", address)
      refute PortalRateLimit.booking_allowed?("#{ip}b", String.upcase(address))

      assert {:error, error} = visit(ctx, :book, visitor(ctx, %{email: address}))
      assert Exception.message(error) =~ "Too many bookings."
      assert count(ctx, Appointment) == 0
    end
  end

  describe "booking" do
    test "creates the patient, books, and says with whom", ctx do
      assert {:ok, confirmation} = visit(ctx, :book, visitor(ctx))
      assert confirmation.starts_at == at(~T[10:00:00])
      assert confirmation.practitioner_name == "Dr. Meier"

      assert [%{name: [%{given: ["Nora"], family: "Vidal"}], telecom: telecom}] = people(ctx)

      assert Enum.map(telecom, &{&1.system, &1.value}) ==
               [email: "nora@example.com", phone: "+34 600 000 000"]
    end

    test "uses the existing patient only when name and email both match", ctx do
      patient(ctx, "Nora@Example.com", "Nora", "Vidal")

      assert {:ok, _} =
               visit(
                 ctx,
                 :book,
                 visitor(ctx, %{given_name: " nora ", email: "NORA@example.com "})
               )

      assert length(people(ctx)) == 1

      # A relative with the same address is someone else.
      relative = %{given_name: "Pau", starts_at: at(~T[12:00:00])}
      assert {:ok, _} = visit(ctx, :book, visitor(ctx, relative))
      assert length(people(ctx)) == 2

      other_email = %{email: "other@example.com", starts_at: at(~T[14:00:00])}
      assert {:ok, _} = visit(ctx, :book, visitor(ctx, other_email))
      assert length(people(ctx)) == 3
    end

    test "makes a patient of a contact with the same name and email", ctx do
      contact =
        create!(ctx, Person, :create, %{
          name: [%{given: ["Nora"], family: "Vidal"}],
          telecom: [%{system: :email, value: "nora@example.com", use: :home}]
        })

      for time <- [~T[10:00:00], ~T[12:00:00]],
          do: assert({:ok, _} = visit(ctx, :book, visitor(ctx, %{starts_at: at(time)})))

      assert [%{id: id}] = people(ctx)
      assert id == contact.id
      assert [%{person_id: ^id}] = all_patients(ctx)
    end

    test "details corrected after a lost response take over the same appointment", ctx do
      wrong = visitor(ctx, %{email: "noar@example.com"})
      assert {:ok, first} = visit(ctx, :book, wrong)
      right = %{wrong | email: "nora@example.com"}
      assert {:ok, ^first} = visit(ctx, :book, right)
      assert {:ok, ^first} = visit(ctx, :book, right)

      assert [appointment] = Ash.read!(Appointment, opts(ctx))
      assert [attendee] = attendees(ctx, appointment)
      assert attendee.contact_email == "nora@example.com"
      patient = Ash.get!(Patient, attendee.patient_id, opts(ctx) ++ [load: :person])
      assert [%{value: "nora@example.com"} | _] = patient.person.telecom
    end

    test "a retry after the appointment was cancelled is never confirmed", ctx do
      visitor = visitor(ctx)
      {:ok, _} = visit(ctx, :book, visitor)
      [appointment] = Ash.read!(Appointment, opts(ctx))
      {:ok, _} = cancel(ctx, appointment)

      assert error_code(visit(ctx, :book, visitor)) == :not_open
      corrected = %{visitor | email: "corrected@example.com"}
      assert error_code(visit(ctx, :book, corrected)) == :not_open
      assert length(people(ctx)) == 1

      # Choosing a time again is a new request, and works.
      assert {:ok, _} = visit(ctx, :book, %{visitor | request_id: Ash.UUID.generate()})
    end

    test "a service with only a room is not offered, and can't be booked", ctx do
      massage = service(ctx, [room(ctx)], %{name: "Massage"})
      assert {:ok, %{services: [%{name: "Consultation"}]}} = visit(ctx, :page, %{})

      night = visitor(ctx, %{service_id: massage.id, starts_at: at(~T[03:00:00])})
      assert {:error, _} = visit(ctx, :book, night)
      assert count(ctx, Appointment) == 0
    end

    test "never changes an existing patient, nor tells that they exist", ctx do
      patient(ctx, "nora@example.com", "Nora", "Vidal")
      [before] = people(ctx)

      {:ok, known} = visit(ctx, :book, visitor(ctx, %{phone: "+34 999 999 999"}))
      assert [%{telecom: telecom, updated_at: updated_at}] = people(ctx)
      assert {telecom, updated_at} == {before.telecom, before.updated_at}

      unknown_visitor = %{
        email: "new@example.com",
        given_name: "New",
        starts_at: at(~T[12:00:00])
      }

      {:ok, unknown} = visit(ctx, :book, visitor(ctx, unknown_visitor))
      assert Map.keys(known) == Map.keys(unknown)

      assert Map.delete(known, :starts_at) |> Map.delete(:ends_at) ==
               Map.delete(unknown, :starts_at) |> Map.delete(:ends_at)
    end

    test "a taken time leaves no new patient behind", ctx do
      {:ok, _} = visit(ctx, :book, visitor(ctx))
      late = visitor(ctx, %{given_name: "Late", email: "late@example.com"})
      assert error_code(visit(ctx, :book, late)) == :taken
      assert length(people(ctx)) == 1
    end

    test "only offered times can be booked", ctx do
      refused = fn params -> error_code(visit(ctx, :book, visitor(ctx, params))) end

      assert refused.(%{starts_at: at(~T[10:07:00])}) == :not_offered
      assert refused.(%{starts_at: at(~T[10:00:00], 61)}) == :not_offered
      soon = DateTime.utc_now() |> DateTime.add(1, :hour) |> DateTime.truncate(:second)
      assert refused.(%{starts_at: soon}) == :not_offered

      staff_only = service(ctx, [ctx.staff], %{staff_only: true})
      assert refused.(%{service_id: staff_only.id}) in [:staff_only, :not_bookable]
    end

    test "details are checked on the server", ctx do
      assert {:error, _} = visit(ctx, :book, visitor(ctx, %{email: "not-an-email"}))
      assert {:error, _} = visit(ctx, :book, visitor(ctx, %{given_name: ""}))

      assert {:error, _} =
               visit(ctx, :book, visitor(ctx, %{family_name: String.duplicate("a", 200)}))

      assert people(ctx) == []
    end
  end

  describe "group sessions" do
    setup ctx do
      yoga = service(ctx, [ctx.staff], %{name: "Yoga", places: 2})
      session = book!(ctx, yoga, schedule: ctx.staff, starts_at: at(~T[12:00:00]))
      %{yoga: yoga, session: session}
    end

    defp place(ctx, params),
      do:
        visitor(
          ctx,
          Map.merge(%{service_id: nil, starts_at: nil, session_id: ctx.session.id}, params)
        )

    test "show the places left, and can be joined until full", ctx do
      assert {:ok, [%{places_left: 2, practitioner_name: "Dr. Meier"}]} =
               visit(ctx, :sessions, %{service_id: ctx.yoga.id})

      assert {:ok, _} = visit(ctx, :book, place(ctx, %{}))
      assert {:ok, [%{places_left: 1}]} = visit(ctx, :sessions, %{service_id: ctx.yoga.id})
      assert {:ok, _} = visit(ctx, :book, place(ctx, %{given_name: "Pau"}))
      assert error_code(visit(ctx, :book, place(ctx, %{given_name: "Iris"}))) == :session_full
    end

    test "corrected details take over the same place", ctx do
      wrong = place(ctx, %{email: "noar@example.com"})
      assert {:ok, _} = visit(ctx, :book, wrong)
      assert {:ok, _} = visit(ctx, :book, %{wrong | email: "nora@example.com"})
      assert [%{contact_email: "nora@example.com"}] = attendees(ctx, ctx.session)
    end

    test "a retry after the place was cancelled is never confirmed", ctx do
      place = place(ctx, %{})
      {:ok, _} = visit(ctx, :book, place)
      {:ok, _} = cancel(ctx, ctx.session)
      assert error_code(visit(ctx, :book, place)) == :not_open
    end

    test "correcting details never reveals that this person has a place", ctx do
      assert {:ok, expected} = visit(ctx, :book, place(ctx, %{}))
      wrong = place(ctx, %{email: "noar@example.com"})
      assert {:ok, _} = visit(ctx, :book, wrong)

      right = %{wrong | email: "nora@example.com"}
      assert {:ok, ^expected} = visit(ctx, :book, right)
      assert {:ok, ^expected} = visit(ctx, :book, right)

      assert [%{contact_email: "nora@example.com"}] =
               attendees(ctx, ctx.session) |> Enum.reject(&(&1.status == :cancelled))
    end

    test "can't be joined when a closure was added, but can once it no longer overlaps", ctx do
      close(ctx, at(~T[13:00:00]), at(~T[17:00:00]))
      assert {:ok, [_]} = visit(ctx, :sessions, %{service_id: ctx.yoga.id})

      close(ctx, at(~T[12:30:00]), at(~T[17:00:00]), ctx.staff)
      assert {:ok, []} = visit(ctx, :sessions, %{service_id: ctx.yoga.id})
      assert error_code(visit(ctx, :book, place(ctx, %{}))) == :not_offered
      # Staff can still add someone.
      assert {:ok, _} = add_client(ctx, ctx.session, patient(ctx))
    end

    test "can't be joined when the practitioner is gone, while a colleague's can", ctx do
      colleague = staff(ctx, "Dr. Rossi")
      yoga = service(ctx, [ctx.staff, colleague], %{name: "Yoga 2", places: 2})
      gone = book!(ctx, yoga, schedule: ctx.staff, starts_at: at(~T[15:00:00]))
      kept = book!(ctx, yoga, schedule: colleague, starts_at: at(~T[15:00:00]))
      practitioner = Ash.get!(Chironium.Health.Practitioner, ctx.staff.practitioner_id, opts(ctx))
      Ash.destroy!(practitioner, opts(ctx))

      assert {:ok, [%{id: id}]} = visit(ctx, :sessions, %{service_id: yoga.id})
      assert id == kept.id
      assert error_code(visit(ctx, :book, place(ctx, %{session_id: gone.id}))) == :not_offered
    end

    test "joining twice never reveals that this person has a place", ctx do
      {:ok, first} = visit(ctx, :book, place(ctx, %{}))
      assert {:ok, second} = visit(ctx, :book, place(ctx, %{}))
      assert first == second
      assert {:ok, [%{places_left: 1}]} = visit(ctx, :sessions, %{service_id: ctx.yoga.id})
    end
  end

  describe "the cancel link" do
    setup ctx do
      appointment =
        book!(ctx, ctx.service,
          schedule: ctx.staff,
          client: patient(ctx),
          starts_at: at(~T[10:00:00])
        )

      [attendee] = attendees(ctx, appointment)
      %{query: token} = URI.parse(CancelLink.url(attendee.id, ctx.tenant))
      Map.merge(ctx, %{appointment: appointment, token: URI.decode_query(token)["token"]})
    end

    defp press(ctx, params \\ %{}),
      do: post(ctx.conn, ~p"/booking/cancel", Map.merge(%{"token" => ctx.token}, params))

    test "changes nothing when opened, and cancels with the button", ctx do
      opened = get(ctx.conn, ~p"/booking/cancel?#{[token: ctx.token]}")
      html = html_response(opened, 200)
      assert html =~ "Cancel your appointment?"
      assert html =~ "10:00 (Europe/Madrid)"
      refute html =~ "Consultation"
      refute html =~ "Ana"
      assert get_resp_header(opened, "referrer-policy") == ["no-referrer"]
      assert reload(ctx, ctx.appointment).status == :booked

      assert ctx |> press() |> html_response(200) =~ "Your appointment is cancelled"
      assert reload(ctx, ctx.appointment).status == :cancelled
      assert ctx |> press() |> html_response(200) =~ "This appointment can&#39;t be cancelled"
    end

    test "works until 24 hours before by default", ctx do
      set_hours(ctx.staff, ctx, all_week(~T[00:00:00], ~T[23:59:00]))
      soon = DateTime.utc_now() |> DateTime.add(20, :hour) |> DateTime.truncate(:second)
      soon = if clock(soon) > "22:30", do: DateTime.add(soon, 2, :hour), else: soon
      {:ok, _} = move(ctx, ctx.appointment, starts_at: soon)

      assert ctx |> press() |> html_response(200) =~ "too late to cancel online"
      assert reload(ctx, ctx.appointment).status == :booked

      # Staff can still cancel.
      assert {:ok, _} = cancel(ctx, reload(ctx, ctx.appointment))
    end

    test "each service can change the deadline", ctx do
      update!(ctx, ctx.service, :update, %{cancellation_notice_minutes: 10 * 24 * 60})
      assert ctx |> press() |> html_response(200) =~ "too late to cancel online"
    end

    test "is refused when invalid, for another organization, or while scheduling is off", ctx do
      assert ctx |> press(%{"token" => ctx.token <> "x"}) |> html_response(404)
      assert ctx.conn |> get(~p"/booking/cancel") |> html_response(404)

      {:ok, _} = Switch.set(ctx.slug, false)
      assert ctx |> press() |> html_response(404)
      assert reload(ctx, ctx.appointment).status == :booked
    end

    test "in a group session it frees only that client's place", ctx do
      yoga = service(ctx, [ctx.staff], %{places: 5})
      session = book!(ctx, yoga, schedule: ctx.staff, starts_at: at(~T[12:00:00]))
      {:ok, _} = add_client(ctx, session, patient(ctx, "tom@example.com", "Tom", "Berg"))
      {:ok, place} = add_client(ctx, session, patient(ctx, "eva@example.com", "Eva", "Ruiz"))
      %{query: query} = URI.parse(CancelLink.url(place.id, ctx.tenant))

      assert ctx |> press(URI.decode_query(query)) |> html_response(200) =~ "is cancelled"
      assert reload(ctx, session).status == :booked
      assert ctx |> attendees(session) |> Enum.map(& &1.status) == [:booked, :cancelled]
    end
  end
end

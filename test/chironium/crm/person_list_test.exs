defmodule Chironium.CRM.PersonListTest do
  use Chironium.DataCase, async: false

  import Chironium.Generator

  alias Chironium.Accounts.OrganizationCalendar
  alias Chironium.Subscriptions.Subscription

  setup do
    owner = generate(user())
    organization = generate(organization(actor: owner))
    tenant = "org_#{organization.id}"

    plan = generate(plan(tenant: tenant, authorize?: false))

    %{owner: owner, organization: organization, tenant: tenant, plan: plan}
  end

  describe "search" do
    test "matches given and family names, ignoring case", ctx do
      ada = create_person(ctx, %{given: ["Ada", "María"], family: "Lovelace"})
      _alan = create_person(ctx, %{given: ["Alan"], family: "Turing"})

      assert list_ids(ctx, %{search: "LOVE"}) == [ada.id]
      assert list_ids(ctx, %{search: "maría love"}) == [ada.id]
    end

    test "prefers the name's text over its parts", ctx do
      grace = create_person(ctx, %{text: "Rear Admiral Hopper", given: ["Grace"], family: "X"})

      assert list_ids(ctx, %{search: "admiral"}) == [grace.id]
      assert list_ids(ctx, %{search: "grace"}) == []
    end

    test "treats LIKE wildcards literally", ctx do
      _person = create_person(ctx, %{given: ["Ada"], family: "Lovelace"})

      assert list_ids(ctx, %{search: "%"}) == []
    end

    test "patients_only leaves out contacts, so they never crowd out patients", ctx do
      _contact = create_person(ctx, %{given: ["Ada"], family: "Lovelace"})
      patient = create_patient(ctx)

      assert length(list_ids(ctx, %{})) == 2
      assert list_ids(ctx, %{patients_only: true}) == [patient.person_id]
    end
  end

  describe "practitioner_ids" do
    test "returns only persons on the practitioner's active care teams", ctx do
      practitioner = create_practitioner(ctx)
      other = create_practitioner(ctx)

      assigned = create_patient(ctx)
      inactive_team = create_patient(ctx)
      other_assigned = create_patient(ctx)
      _unassigned = create_patient(ctx)

      ctx |> create_care_team(assigned, :active) |> add_participant(ctx, practitioner)
      ctx |> create_care_team(inactive_team, :inactive) |> add_participant(ctx, practitioner)
      ctx |> create_care_team(other_assigned, :active) |> add_participant(ctx, other)

      assert list_ids(ctx, %{practitioner_ids: [practitioner.id]}) == [assigned.person_id]
    end

    test "returns a person assigned to several of the practitioners once", ctx do
      practitioner = create_practitioner(ctx)
      colleague = create_practitioner(ctx)
      shared = create_patient(ctx)

      care_team = create_care_team(ctx, shared, :active)
      add_participant(care_team, ctx, practitioner)
      add_participant(care_team, ctx, colleague)

      assert list_ids(ctx, %{practitioner_ids: [practitioner.id, colleague.id]}) ==
               [shared.person_id]
    end
  end

  describe "hide_finished_plans" do
    test "excludes persons whose most recent plan has finished", ctx do
      today = Date.utc_today()

      no_plan = create_patient(ctx)
      running = create_patient(ctx)
      past_end = create_patient(ctx)
      expired = create_patient(ctx)
      canceled = create_patient(ctx)
      suspended = create_patient(ctx)
      renewed = create_patient(ctx)

      create_subscription(ctx, running, today)
      create_subscription(ctx, past_end, Date.add(today, -60))
      ctx |> create_subscription(expired, today) |> transition(ctx, :expire)
      ctx |> create_subscription(canceled, today) |> transition(ctx, :cancel)
      ctx |> create_subscription(suspended, Date.add(today, -60)) |> transition(ctx, :suspend)
      ctx |> create_subscription(renewed, Date.add(today, -90)) |> transition(ctx, :expire)
      create_subscription(ctx, renewed, today)

      visible = MapSet.new(list_ids(ctx, %{hide_finished_plans: true}))

      assert visible ==
               MapSet.new(Enum.map([no_plan, running, suspended, renewed], & &1.person_id))

      assert length(list_ids(ctx, %{})) == 7
    end

    test "ignores archived subscriptions", ctx do
      patient = create_patient(ctx)
      create_subscription(ctx, patient, Date.utc_today())

      ctx
      |> create_subscription(patient, Date.add(Date.utc_today(), 1))
      |> transition(ctx, :expire)
      |> Ash.destroy!(tenant: ctx.tenant, authorize?: false)

      assert list_ids(ctx, %{hide_finished_plans: true}) == [patient.person_id]
    end
  end

  describe "organization time zone" do
    setup ctx do
      # A zone whose date differs from UTC right now: ahead in the UTC afternoon, behind
      # in the morning.
      time_zone = if DateTime.utc_now().hour >= 12, do: "Pacific/Kiritimati", else: "Etc/GMT+12"

      ctx.organization
      |> Ash.Changeset.for_update(:update, %{timezone: time_zone}, authorize?: false)
      |> Ash.update!()

      today = OrganizationCalendar.today(ctx.tenant)
      refute today == Date.utc_today()

      plan =
        generate(plan(duration: %{value: 30, code: :d}, tenant: ctx.tenant, authorize?: false))

      %{today: today, plan: plan}
    end

    test "a plan finishes on its last day in the organization's time zone", ctx do
      ends_today = create_patient(ctx)
      ends_tomorrow = create_patient(ctx)

      create_subscription(ctx, ends_today, Date.add(ctx.today, -30))
      create_subscription(ctx, ends_tomorrow, Date.add(ctx.today, -29))

      assert list_ids(ctx, %{hide_finished_plans: true}) == [ends_tomorrow.person_id]
    end

    test "an open pause counts days up to today in the organization's time zone", ctx do
      start_date = Date.add(ctx.today, -10)
      patient = create_patient(ctx)

      subscription =
        ctx
        |> create_subscription(patient, start_date)
        |> Ash.Changeset.for_update(:suspend, %{suspended_at: Date.add(ctx.today, -5)},
          tenant: ctx.tenant,
          authorize?: false
        )
        |> Ash.update!()
        |> Ash.load!(:effective_end_date, tenant: ctx.tenant, authorize?: false)

      assert subscription.effective_end_date == Date.add(start_date, 30 + 5)
    end

    test "dates left empty default to today in the organization's time zone", ctx do
      new_plan = create_subscription(ctx, create_patient(ctx), nil)
      assert new_plan.start_date == ctx.today

      # Today is accepted even where it is already tomorrow in UTC.
      [pause] = new_plan |> transition(ctx, :suspend) |> load_pauses(ctx)
      assert pause.start_date == ctx.today

      [pause] =
        ctx
        |> create_subscription(create_patient(ctx), Date.add(ctx.today, -5))
        |> Ash.Changeset.for_update(:suspend, %{suspended_at: Date.add(ctx.today, -1)},
          tenant: ctx.tenant,
          authorize?: false
        )
        |> Ash.update!()
        |> transition(ctx, :cancel)
        |> load_pauses(ctx)

      assert pause.end_date == ctx.today
    end
  end

  describe "latest_subscription" do
    test "loads the subscription with the most recent start date", ctx do
      patient = create_patient(ctx)
      create_subscription(ctx, patient, Date.add(Date.utc_today(), -90))
      latest = create_subscription(ctx, patient, Date.utc_today())

      [person] = list(ctx, %{}, load: [:latest_subscription]).results

      assert person.latest_subscription.id == latest.id
    end
  end

  describe "pagination" do
    test "counts every match and pages through all of them", ctx do
      for _ <- 1..5, do: create_patient(ctx)

      first_page = list(ctx, %{}, page: [limit: 2, count: true])
      assert first_page.count == 5

      ids = collect_ids(ctx, first_page)
      assert length(Enum.uniq(ids)) == 5
    end
  end

  defp collect_ids(ctx, page) do
    ids = Enum.map(page.results, & &1.id)

    if page.more? do
      after_keyset = List.last(page.results).__metadata__.keyset
      ids ++ collect_ids(ctx, list(ctx, %{}, page: [limit: 2, after: after_keyset]))
    else
      ids
    end
  end

  defp list(ctx, args, opts) do
    Chironium.CRM.Person
    |> Ash.Query.for_read(:list, args, actor: ctx.owner, tenant: ctx.tenant)
    |> Ash.read!(Keyword.put_new(opts, :page, limit: 100))
  end

  defp list_ids(ctx, args), do: ctx |> list(args, []) |> Map.fetch!(:results) |> Enum.map(& &1.id)

  defp create_person(ctx, name) do
    Chironium.CRM.Person
    |> Ash.Changeset.for_create(:create, %{name: [Map.put(name, :use, :official)]},
      tenant: ctx.tenant,
      authorize?: false
    )
    |> Ash.create!()
  end

  defp create_patient(ctx),
    do: generate(patient_with_person(tenant: ctx.tenant, authorize?: false))

  defp create_practitioner(ctx), do: generate(practitioner(tenant: ctx.tenant, authorize?: false))

  defp create_care_team(ctx, patient, status) do
    generate(
      care_team(
        subject_patient_id: patient.id,
        status: status,
        tenant: ctx.tenant,
        authorize?: false
      )
    )
  end

  defp add_participant(care_team, ctx, practitioner) do
    generate(
      care_team_participant(
        care_team_id: care_team.id,
        practitioner_id: practitioner.id,
        tenant: ctx.tenant,
        authorize?: false
      )
    )
  end

  defp create_subscription(ctx, patient, start_date) do
    Subscription
    |> Ash.Changeset.for_create(
      :create,
      %{subscriber_id: patient.person_id, plan_id: ctx.plan.id, start_date: start_date},
      tenant: ctx.tenant,
      authorize?: false
    )
    |> Ash.create!()
  end

  defp transition(subscription, ctx, action) do
    subscription
    |> Ash.Changeset.for_update(action, %{}, tenant: ctx.tenant, authorize?: false)
    |> Ash.update!()
  end

  defp load_pauses(subscription, ctx) do
    subscription
    |> Ash.load!(:pauses, tenant: ctx.tenant, authorize?: false)
    |> Map.fetch!(:pauses)
  end
end

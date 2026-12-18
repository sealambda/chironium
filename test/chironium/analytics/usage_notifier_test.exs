defmodule Chironium.Analytics.UsageNotifierTest do
  use Chironium.DataCase, async: false

  import Chironium.Generator
  import Chironium.QuestionnaireRequestFixtures

  alias Chironium.Health.Observation

  setup do
    ctx = organization_context()

    patient =
      Chironium.Health.Patient
      |> Ash.Changeset.for_create(:create, %{}, authorize?: false, tenant: ctx.tenant)
      |> Ash.create!()

    Map.put(ctx, :patient, patient)
  end

  test "reports a logged weight with no patient data", ctx do
    log_weight!(ctx, ctx.owner)

    # Creating the patient had no actor, so it reported nothing.
    assert [event] = PostHog.Test.all_captured()
    assert event.event == "record_added"
    assert event.distinct_id == ctx.owner.id

    assert %{record_type: "body_weight", "$groups": %{organization: organization_id}} =
             event.properties

    assert organization_id == ctx.organization.id
    refute inspect(event) =~ ctx.patient.id
    refute inspect(event) =~ "72.5"
  end

  test "reports a practitioner's action as their user", ctx do
    practitioner = practitioner_actor(ctx, ctx.patient)
    log_weight!(ctx, practitioner)

    user = Ash.Resource.get_metadata(practitioner, :user)
    assert [%{event: "record_added", distinct_id: distinct_id}] = PostHog.Test.all_captured()
    assert distinct_id == user.id
  end

  test "reports invitations, which account resources tie to the organization", ctx do
    member = generate(user())

    ctx.organization
    |> Ash.Changeset.for_update(:invite_users, %{invitations: [%{email: member.email}]},
      actor: ctx.owner
    )
    |> Ash.update!()

    assert [%{event: "member_invited", properties: properties}] = PostHog.Test.all_captured()
    assert properties."$groups" == %{organization: ctx.organization.id}
  end

  test "ignores actions outside the approved list", ctx do
    Chironium.Health.Practitioner
    |> Ash.Changeset.for_create(:create, %{name: [%{text: "Dr. Vidal"}]},
      actor: ctx.owner,
      tenant: ctx.tenant
    )
    |> Ash.create!()

    assert PostHog.Test.all_captured() == []
  end

  defp log_weight!(ctx, actor) do
    Observation
    |> Ash.Changeset.for_create(:log_body_weight, %{subject_id: ctx.patient.id, weight_kg: 72.5},
      actor: actor,
      tenant: ctx.tenant
    )
    |> Ash.create!()
  end
end

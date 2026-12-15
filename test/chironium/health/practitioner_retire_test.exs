defmodule Chironium.Health.PractitionerRetireTest do
  @moduledoc """
  Retiring a practitioner marks them inactive, takes them out of every care
  team and, when a successor is named, adds the successor to those teams.
  """

  use Chironium.DataCase, async: false

  import Chironium.Generator

  require Ash.Query

  alias Chironium.Health.CareTeamParticipant
  alias Chironium.Health.Practitioner

  setup do
    owner = generate(user())
    organization = generate(organization(actor: owner))
    ctx = %{owner: owner, tenant: "org_#{organization.id}"}

    Map.merge(ctx, %{
      leaving: create_practitioner(ctx),
      successor: create_practitioner(ctx),
      colleague: create_practitioner(ctx)
    })
  end

  describe "without a successor" do
    test "marks the practitioner inactive and keeps the record", ctx do
      retired = retire!(ctx, ctx.leaving)

      refute retired.active
      assert Ash.get!(Practitioner, ctx.leaving.id, tenant: ctx.tenant, authorize?: false)
    end

    test "takes the practitioner out of every care team and leaves the others in", ctx do
      alone = create_care_team(ctx, [ctx.leaving])
      shared = create_care_team(ctx, [ctx.leaving, ctx.colleague])

      retire!(ctx, ctx.leaving)

      assert practitioner_ids(ctx, alone) == []
      assert practitioner_ids(ctx, shared) == [ctx.colleague.id]
    end
  end

  describe "with a successor" do
    test "adds the successor to every care team the practitioner leaves", ctx do
      alone = create_care_team(ctx, [ctx.leaving])
      shared = create_care_team(ctx, [ctx.leaving, ctx.colleague])

      retire!(ctx, ctx.leaving, ctx.successor.id)

      assert practitioner_ids(ctx, alone) == [ctx.successor.id]
      assert practitioner_ids(ctx, shared) == Enum.sort([ctx.colleague.id, ctx.successor.id])
    end

    test "leaves a care team the successor is already on with a single participation", ctx do
      both = create_care_team(ctx, [ctx.leaving, ctx.successor])

      retire!(ctx, ctx.leaving, ctx.successor.id)

      assert practitioner_ids(ctx, both) == [ctx.successor.id]
    end

    test "does not touch care teams the practitioner was not on", ctx do
      unrelated = create_care_team(ctx, [ctx.colleague])

      retire!(ctx, ctx.leaving, ctx.successor.id)

      assert practitioner_ids(ctx, unrelated) == [ctx.colleague.id]
    end

    test "records who made each care team change", ctx do
      care_team = create_care_team(ctx, [ctx.leaving])
      [left] = participations(ctx, care_team)

      retire!(ctx, ctx.leaving, ctx.successor.id)

      [joined] = participations(ctx, care_team)

      assert [%{version_action_type: :create, changed_by_id: changed_by_id}] =
               versions(ctx, joined)

      assert changed_by_id == ctx.owner.id

      assert %{version_action_type: :destroy, changed_by_id: ^changed_by_id} =
               ctx |> versions(left) |> List.last()
    end
  end

  describe "successor validation" do
    test "rejects the practitioner who is leaving", ctx do
      assert {:error, %Ash.Error.Invalid{} = error} = retire(ctx, ctx.leaving, ctx.leaving.id)
      assert Exception.message(error) =~ "cannot be the practitioner who is leaving"
    end

    test "rejects an inactive successor and changes nothing", ctx do
      care_team = create_care_team(ctx, [ctx.leaving])
      retire!(ctx, ctx.successor)

      assert {:error, %Ash.Error.Invalid{} = error} = retire(ctx, ctx.leaving, ctx.successor.id)
      assert Exception.message(error) =~ "must be an active practitioner"
      assert practitioner_ids(ctx, care_team) == [ctx.leaving.id]
      assert Ash.get!(Practitioner, ctx.leaving.id, tenant: ctx.tenant, authorize?: false).active
    end

    test "rejects a practitioner from another organization", ctx do
      other_owner = generate(user())
      other_organization = generate(organization(actor: other_owner))
      outsider = create_practitioner(%{tenant: "org_#{other_organization.id}"})

      assert {:error, %Ash.Error.Invalid{}} = retire(ctx, ctx.leaving, outsider.id)
    end
  end

  describe "authorization" do
    test "a manager may retire a practitioner", ctx do
      assert Ash.can?({ctx.leaving, :retire}, ctx.owner, tenant: ctx.tenant)
    end

    test "a practitioner may not retire a colleague", ctx do
      refute Ash.can?({ctx.leaving, :retire}, ctx.colleague, tenant: ctx.tenant)
    end
  end

  # -- Helpers ----------------------------------------------------------------

  defp retire!(ctx, practitioner, successor_id \\ nil) do
    {:ok, retired} = retire(ctx, practitioner, successor_id)
    retired
  end

  defp retire(ctx, practitioner, successor_id) do
    practitioner
    |> Ash.Changeset.for_update(:retire, %{successor_id: successor_id},
      actor: ctx.owner,
      tenant: ctx.tenant
    )
    |> Ash.update()
  end

  defp create_practitioner(ctx), do: generate(practitioner(tenant: ctx.tenant, authorize?: false))

  defp create_care_team(ctx, practitioners) do
    opts = [tenant: ctx.tenant, authorize?: false]
    # The generator would otherwise invent a `person_id` that points nowhere.
    patient = generate(patient([person_id: nil] ++ opts))
    care_team = generate(care_team([subject_patient_id: patient.id] ++ opts))

    for practitioner <- practitioners do
      generate(
        care_team_participant(
          [care_team_id: care_team.id, practitioner_id: practitioner.id] ++ opts
        )
      )
    end

    care_team
  end

  defp practitioner_ids(ctx, care_team) do
    ctx |> participations(care_team) |> Enum.map(& &1.practitioner_id) |> Enum.sort()
  end

  defp participations(ctx, care_team) do
    CareTeamParticipant
    |> Ash.Query.filter(care_team_id == ^care_team.id)
    |> Ash.read!(tenant: ctx.tenant, authorize?: false)
  end

  defp versions(ctx, participation) do
    CareTeamParticipant.Version
    |> Ash.Query.filter(version_source_id == ^participation.id)
    |> Ash.Query.sort(:version_inserted_at)
    |> Ash.read!(tenant: ctx.tenant, authorize?: false)
  end
end

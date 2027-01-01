defmodule Chironium.Accounts.OrganizationMemberRemovalTest do
  @moduledoc """
  Removing a member deletes their membership and principal grants, retires the
  practitioner they acted as, and hands that practitioner's patients over.
  """

  use Chironium.DataCase, async: false

  import Chironium.Generator

  require Ash.Query

  alias Chironium.Accounts.Authorization
  alias Chironium.Accounts.OrganizationUsers
  alias Chironium.Accounts.PrincipalGrant
  alias Chironium.Health.CareTeamParticipant
  alias Chironium.Health.Practitioner

  setup do
    owner = generate(user())
    organization = generate(organization(actor: owner))
    ctx = %{owner: owner, organization: organization, tenant: "org_#{organization.id}"}

    member = generate(user())
    practitioner = create_practitioner(ctx)

    Map.merge(ctx, %{
      member: member,
      membership: create_membership(ctx, member, :member),
      practitioner: practitioner,
      grant: create_grant(ctx, member, practitioner),
      successor: create_practitioner(ctx)
    })
  end

  describe "removing a member" do
    test "ends their access to the organization", ctx do
      assert Authorization.organization_accessible?(ctx.member.id, ctx.organization.id)

      remove!(ctx, ctx.membership)

      refute Authorization.organization_accessible?(ctx.member.id, ctx.organization.id)
      assert grants_of(ctx, ctx.member) == []
    end

    test "retires their practitioner and keeps the record", ctx do
      remove!(ctx, ctx.membership)

      refute get_practitioner(ctx, ctx.practitioner).active
    end

    test "leaves their patients unassigned when nobody takes over", ctx do
      care_team = create_care_team(ctx, ctx.practitioner)

      remove!(ctx, ctx.membership)

      assert practitioner_ids(ctx, care_team) == []
    end

    test "hands their patients to the chosen practitioner", ctx do
      care_team = create_care_team(ctx, ctx.practitioner)

      remove!(ctx, ctx.membership, ctx.successor.id)

      assert practitioner_ids(ctx, care_team) == [ctx.successor.id]
    end

    test "removes a member who has no practitioner", ctx do
      plain_member = generate(user())
      membership = create_membership(ctx, plain_member, :member)

      remove!(ctx, membership, ctx.successor.id)

      refute Authorization.organization_accessible?(plain_member.id, ctx.organization.id)
    end

    test "keeps the audit trail of the deleted membership and grant", ctx do
      remove!(ctx, ctx.membership)

      assert %{version_action_type: :destroy, changed_by_id: changed_by_id} =
               last_version(OrganizationUsers.Version, ctx.membership, [])

      assert changed_by_id == ctx.owner.id

      assert %{version_action_type: :destroy, changed_by_id: ^changed_by_id} =
               last_version(PrincipalGrant.Version, ctx.grant, tenant: ctx.tenant)
    end

    test "lets the same person be invited again as a new practitioner", ctx do
      remove!(ctx, ctx.membership)
      new_practitioner = create_practitioner(ctx)

      ctx.organization
      |> Ash.Changeset.for_update(
        :invite_users,
        %{
          invitations: [
            %{
              email: ctx.member.email,
              role: :member,
              principal_grants: [
                %{principal_type: :practitioner, principal_id: new_practitioner.id}
              ]
            }
          ]
        },
        actor: ctx.owner
      )
      |> Ash.update!()

      Chironium.Accounts.Invitation
      |> Ash.Query.filter(email == ^ctx.member.email)
      |> Ash.read_one!(authorize?: false)
      |> Ash.update!(%{}, action: :accept, actor: ctx.member)

      assert Authorization.organization_accessible?(ctx.member.id, ctx.organization.id)
      assert [%{principal_id: principal_id, active: true}] = grants_of(ctx, ctx.member)
      assert principal_id == new_practitioner.id
    end
  end

  describe "inviting a removed practitioner back with their old record" do
    test "makes them active only once they accept", ctx do
      remove!(ctx, ctx.membership)
      invitation = invite_back!(ctx)
      refute get_practitioner(ctx, ctx.practitioner).active

      Ash.update!(invitation, %{}, action: :accept, actor: ctx.member)
      assert get_practitioner(ctx, ctx.practitioner).active
      assert [%{principal_id: principal_id}] = grants_of(ctx, ctx.member)
      assert principal_id == ctx.practitioner.id
    end

    test "works for someone who is already a member again, right away", ctx do
      remove!(ctx, ctx.membership)
      create_membership(ctx, ctx.member, :member)
      create_grant(ctx, ctx.member, ctx.practitioner)
      assert get_practitioner(ctx, ctx.practitioner).active
    end

    test "a forgotten invitation doesn't keep them active, but still brings them back", ctx do
      invitation = invite_back!(ctx)
      remove!(ctx, ctx.membership)
      refute get_practitioner(ctx, ctx.practitioner).active

      Ash.update!(invitation, %{}, action: :accept, actor: ctx.member)
      assert get_practitioner(ctx, ctx.practitioner).active
    end

    defp invite_back!(ctx) do
      grant = %{principal_type: :practitioner, principal_id: ctx.practitioner.id}
      invitation = %{email: ctx.member.email, role: :member, principal_grants: [grant]}

      ctx.organization
      |> Ash.Changeset.for_update(:invite_users, %{invitations: [invitation]}, actor: ctx.owner)
      |> Ash.update!()

      Chironium.Accounts.Invitation
      |> Ash.Query.filter(email == ^ctx.member.email)
      |> Ash.read_one!(authorize?: false)
    end
  end

  describe "a member who acts as two practitioners" do
    test "hands a patient they share to the successor once", ctx do
      second_practitioner = create_practitioner(ctx)
      create_grant(ctx, ctx.member, second_practitioner)
      care_team = create_care_team(ctx, ctx.practitioner)
      add_participant(ctx, care_team, second_practitioner)

      remove!(ctx, ctx.membership, ctx.successor.id)

      assert practitioner_ids(ctx, care_team) == [ctx.successor.id]
      refute get_practitioner(ctx, ctx.practitioner).active
      refute get_practitioner(ctx, second_practitioner).active
    end
  end

  describe "a practitioner with many patients" do
    test "is removed with the same number of queries as one with a single patient", ctx do
      one_patient = count_queries(fn -> remove_member_with_patients(ctx, 1) end)
      many_patients = count_queries(fn -> remove_member_with_patients(ctx, 30) end)

      assert many_patients == one_patient
    end
  end

  describe "a practitioner someone else still holds" do
    test "stays active and keeps their patients", ctx do
      colleague = generate(user())
      create_membership(ctx, colleague, :member)
      create_grant(ctx, colleague, ctx.practitioner)
      care_team = create_care_team(ctx, ctx.practitioner)

      remove!(ctx, ctx.membership, ctx.successor.id)

      assert get_practitioner(ctx, ctx.practitioner).active
      assert practitioner_ids(ctx, care_team) == [ctx.practitioner.id]
      assert grants_of(ctx, ctx.member) == []
      assert [_still_granted] = grants_of(ctx, colleague)
    end
  end

  describe "an invalid successor" do
    test "fails and removes nothing", ctx do
      care_team = create_care_team(ctx, ctx.practitioner)

      assert {:error, %Ash.Error.Invalid{} = error} =
               remove(ctx, ctx.membership, ctx.practitioner.id)

      assert Exception.message(error) =~ "cannot be the practitioner who is leaving"
      assert Authorization.organization_accessible?(ctx.member.id, ctx.organization.id)
      assert [_grant] = grants_of(ctx, ctx.member)
      assert get_practitioner(ctx, ctx.practitioner).active
      assert practitioner_ids(ctx, care_team) == [ctx.practitioner.id]
    end
  end

  describe "authorization" do
    test "the owner may remove a member", ctx do
      assert can_remove?(ctx.membership, ctx.owner)
    end

    test "a manager may remove a member", ctx do
      manager = generate(user())
      create_membership(ctx, manager, :power_user)

      assert can_remove?(ctx.membership, manager)
    end

    test "a regular member may not remove anyone", ctx do
      other_member = generate(user())
      create_membership(ctx, other_member, :member)

      refute can_remove?(ctx.membership, other_member)
    end

    test "nobody removes themselves", ctx do
      manager = generate(user())
      own_membership = create_membership(ctx, manager, :power_user)

      refute can_remove?(own_membership, manager)
    end

    test "nobody removes the owner's membership", ctx do
      manager = generate(user())
      create_membership(ctx, manager, :power_user)
      owner_membership = create_membership(ctx, ctx.owner, :power_user)

      refute can_remove?(owner_membership, manager)
    end

    test "a manager of another organization may not remove a member", ctx do
      outsider = generate(user())
      generate(organization(actor: outsider))

      refute can_remove?(ctx.membership, outsider)
    end

    test "the plain destroy action follows the same rules", ctx do
      refute Ash.can?({ctx.membership, :destroy}, ctx.member)
      assert Ash.can?({ctx.membership, :destroy}, ctx.owner)
    end
  end

  # -- Helpers ----------------------------------------------------------------

  defp remove!(ctx, membership, reassign_to_practitioner_id \\ nil) do
    :ok = remove(ctx, membership, reassign_to_practitioner_id)
  end

  defp remove(ctx, membership, reassign_to_practitioner_id) do
    membership
    |> Ash.Changeset.for_destroy(
      :remove,
      %{reassign_to_practitioner_id: reassign_to_practitioner_id},
      actor: ctx.owner
    )
    |> Ash.destroy()
  end

  defp can_remove?(membership, actor), do: Ash.can?({membership, :remove}, actor)

  # Sets up a fresh practitioner member and returns the function that removes them.
  defp remove_member_with_patients(ctx, patient_count) do
    member = generate(user())
    membership = create_membership(ctx, member, :member)
    practitioner = create_practitioner(ctx)
    create_grant(ctx, member, practitioner)
    for _ <- 1..patient_count, do: create_care_team(ctx, practitioner)

    fn -> remove!(ctx, membership, ctx.successor.id) end
  end

  # Runs `setup`, then counts the database queries of the function it returns.
  defp count_queries(setup) do
    run = setup.()
    test_pid = self()
    handler_id = "count-queries-#{System.unique_integer()}"

    :telemetry.attach(
      handler_id,
      [:chironium, :repo, :query],
      fn _event, _measurements, _metadata, _config -> send(test_pid, :query) end,
      nil
    )

    run.()
    :telemetry.detach(handler_id)

    drain_queries(0)
  end

  defp drain_queries(count) do
    receive do
      :query -> drain_queries(count + 1)
    after
      0 -> count
    end
  end

  defp create_membership(ctx, user, role) do
    OrganizationUsers
    |> Ash.Changeset.for_create(
      :create,
      %{organization_id: ctx.organization.id, user_id: user.id, role: role},
      authorize?: false
    )
    |> Ash.create!()
  end

  defp create_grant(ctx, user, practitioner) do
    PrincipalGrant
    |> Ash.Changeset.for_create(
      :create,
      %{user_id: user.id, principal_type: :practitioner, principal_id: practitioner.id},
      tenant: ctx.tenant,
      authorize?: false
    )
    |> Ash.create!()
  end

  defp create_practitioner(ctx), do: generate(practitioner(tenant: ctx.tenant, authorize?: false))

  defp create_care_team(ctx, practitioner) do
    opts = [tenant: ctx.tenant, authorize?: false]
    # The generator would otherwise invent a `person_id` that points nowhere.
    patient = generate(patient([person_id: nil] ++ opts))
    care_team = generate(care_team([subject_patient_id: patient.id] ++ opts))

    add_participant(ctx, care_team, practitioner)

    care_team
  end

  defp add_participant(ctx, care_team, practitioner) do
    generate(
      care_team_participant(
        care_team_id: care_team.id,
        practitioner_id: practitioner.id,
        tenant: ctx.tenant,
        authorize?: false
      )
    )
  end

  defp get_practitioner(ctx, practitioner) do
    Ash.get!(Practitioner, practitioner.id, tenant: ctx.tenant, authorize?: false)
  end

  defp grants_of(ctx, user) do
    PrincipalGrant
    |> Ash.Query.filter(user_id == ^user.id)
    |> Ash.read!(tenant: ctx.tenant, authorize?: false)
  end

  defp practitioner_ids(ctx, care_team) do
    CareTeamParticipant
    |> Ash.Query.filter(care_team_id == ^care_team.id)
    |> Ash.read!(tenant: ctx.tenant, authorize?: false)
    |> Enum.map(& &1.practitioner_id)
  end

  defp last_version(version_resource, record, opts) do
    version_resource
    |> Ash.Query.filter(version_source_id == ^record.id)
    |> Ash.Query.sort(version_inserted_at: :desc)
    |> Ash.Query.limit(1)
    |> Ash.read_one!([authorize?: false] ++ opts)
  end
end

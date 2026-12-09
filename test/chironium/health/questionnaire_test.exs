defmodule Chironium.Health.QuestionnaireTest do
  @moduledoc """
  Covers the Questionnaire definition, response visibility, server-authoritative answer
  normalization, and SDC observation extraction (typed routing + idempotency).
  """
  use Chironium.DataCase, async: false

  import Chironium.Generator

  require Ash.Query

  alias Chironium.Health.Observation
  alias Chironium.Health.Questionnaire
  alias Chironium.Health.QuestionnaireResponse

  @loinc "http://loinc.org"
  @ucum "http://unitsofmeasure.org"

  setup do
    owner = generate(user())
    organization = generate(organization(actor: owner))
    tenant = "org_#{organization.id}"

    %{owner: owner, organization: organization, tenant: tenant}
  end

  # A questionnaire with a coded weight question, an uncoded free-text question, and a
  # nested group — exercises typed extraction, the no-code path, and nesting.
  defp weekly_checkin_items do
    [
      %{
        "linkId" => "anthro",
        "type" => "group",
        "text" => "Anthropometry",
        "item" => [
          %{
            "linkId" => "weight",
            "type" => "quantity",
            "text" => "Body weight",
            "code" => [%{"system" => @loinc, "code" => "29463-7", "display" => "Body weight"}]
          },
          %{"linkId" => "comments", "type" => "text", "text" => "General comments"}
        ]
      }
    ]
  end

  defp create_questionnaire(ctx, items, status \\ :active) do
    Questionnaire
    |> Ash.Changeset.for_create(:create, %{title: "Weekly check-in", status: status, item: items},
      authorize?: false,
      tenant: ctx.tenant
    )
    |> Ash.create!()
  end

  defp create_response(ctx, questionnaire, patient, answers, status \\ :completed, actor \\ nil) do
    Chironium.Health.QuestionnaireResponse
    |> Ash.Changeset.for_create(
      :create,
      %{
        questionnaire_id: questionnaire.id,
        subject_id: patient.id,
        status: status,
        item: answers
      },
      authorize?: false,
      tenant: ctx.tenant,
      actor: actor
    )
    |> Ash.create!()
  end

  defp weight_answers(value) do
    [
      %{
        "linkId" => "anthro",
        "item" => [
          %{
            "linkId" => "weight",
            "answer" => [
              %{
                "valueQuantity" => %{
                  "value" => value,
                  "unit" => "kg",
                  "system" => @ucum,
                  "code" => "kg"
                }
              }
            ]
          },
          %{"linkId" => "comments", "answer" => [%{"valueString" => "Feeling good"}]}
        ]
      }
    ]
  end

  defp observations_from(ctx, response) do
    Observation
    |> Ash.Query.filter(derived_from_response_id == ^response.id)
    |> Ash.read!(authorize?: false, tenant: ctx.tenant)
    |> Ash.load!([:observation_type], authorize?: false, tenant: ctx.tenant)
  end

  describe "Questionnaire definition" do
    test "accepts a valid nested item tree", ctx do
      questionnaire = create_questionnaire(ctx, weekly_checkin_items())
      assert questionnaire.status == :active
      assert [%{"linkId" => "anthro"}] = questionnaire.item
    end

    test "rejects duplicate linkIds", ctx do
      items = [
        %{"linkId" => "dup", "type" => "string", "text" => "A"},
        %{"linkId" => "dup", "type" => "string", "text" => "B"}
      ]

      assert {:error, _} =
               Questionnaire
               |> Ash.Changeset.for_create(:create, %{title: "Bad", item: items},
                 authorize?: false,
                 tenant: ctx.tenant
               )
               |> Ash.create()
    end

    test "rejects enableWhen referencing an unknown question", ctx do
      items = [
        %{
          "linkId" => "q1",
          "type" => "string",
          "text" => "A",
          "enableWhen" => [
            %{"question" => "ghost", "operator" => "exists", "answerBoolean" => true}
          ]
        }
      ]

      assert {:error, _} =
               Questionnaire
               |> Ash.Changeset.for_create(:create, %{title: "Bad", item: items},
                 authorize?: false,
                 tenant: ctx.tenant
               )
               |> Ash.create()
    end

    test "rejects enableWhen with an unknown operator or missing answer value", ctx do
      base = %{"linkId" => "q1", "type" => "boolean", "text" => "A"}

      bad_operator = [
        base,
        %{
          "linkId" => "q2",
          "type" => "string",
          "enableWhen" => [
            %{"question" => "q1", "operator" => "matches", "answerBoolean" => true}
          ]
        }
      ]

      missing_value = [
        base,
        %{
          "linkId" => "q2",
          "type" => "string",
          "enableWhen" => [%{"question" => "q1", "operator" => "="}]
        }
      ]

      for items <- [bad_operator, missing_value] do
        assert {:error, _} =
                 Questionnaire
                 |> Ash.Changeset.for_create(:create, %{title: "Bad", item: items},
                   authorize?: false,
                   tenant: ctx.tenant
                 )
                 |> Ash.create()
      end
    end

    test "accepts a comparison enableWhen and a bounded scale question", ctx do
      items = [
        %{
          "linkId" => "pain",
          "type" => "integer",
          "text" => "Pain",
          "minValue" => 1,
          "maxValue" => 10
        },
        %{
          "linkId" => "advice",
          "type" => "text",
          "text" => "Tell us more",
          "enableWhen" => [%{"question" => "pain", "operator" => ">=", "answerInteger" => 7}]
        }
      ]

      questionnaire = create_questionnaire(ctx, items)
      assert [%{"minValue" => 1, "maxValue" => 10} | _] = questionnaire.item
    end

    test "rejects inverted minValue/maxValue bounds", ctx do
      items = [
        %{
          "linkId" => "pain",
          "type" => "integer",
          "text" => "Pain",
          "minValue" => 10,
          "maxValue" => 1
        }
      ]

      assert {:error, _} =
               Questionnaire
               |> Ash.Changeset.for_create(:create, %{title: "Bad", item: items},
                 authorize?: false,
                 tenant: ctx.tenant
               )
               |> Ash.create()
    end
  end

  describe "response normalization (server authority)" do
    test "stamps question text from the definition", ctx do
      questionnaire = create_questionnaire(ctx, weekly_checkin_items())
      patient = create_patient(ctx)

      # Submit a deliberately wrong text; the server should overwrite it.
      answers = [
        %{
          "linkId" => "anthro",
          "text" => "WRONG",
          "item" => [
            %{
              "linkId" => "weight",
              "text" => "tampered",
              "answer" => [%{"valueQuantity" => %{"value" => 70}}]
            }
          ]
        }
      ]

      response = create_response(ctx, questionnaire, patient, answers)

      [group] = response.item
      assert group["text"] == "Anthropometry"
      [weight | _] = group["item"]
      assert weight["text"] == "Body weight"
    end

    test "rejects answers for unknown linkIds", ctx do
      questionnaire = create_questionnaire(ctx, weekly_checkin_items())
      patient = create_patient(ctx)

      answers = [%{"linkId" => "ghost", "answer" => [%{"valueString" => "x"}]}]

      assert {:error, _} =
               QuestionnaireResponse
               |> Ash.Changeset.for_create(
                 :create,
                 %{questionnaire_id: questionnaire.id, subject_id: patient.id, item: answers},
                 authorize?: false,
                 tenant: ctx.tenant
               )
               |> Ash.create()
    end

    test "rejects an answer whose value type does not match the question", ctx do
      questionnaire = create_questionnaire(ctx, weekly_checkin_items())
      patient = create_patient(ctx)

      # `weight` is a quantity question; a boolean answer is invalid.
      answers = [
        %{
          "linkId" => "anthro",
          "item" => [%{"linkId" => "weight", "answer" => [%{"valueBoolean" => true}]}]
        }
      ]

      assert {:error, _} =
               QuestionnaireResponse
               |> Ash.Changeset.for_create(
                 :create,
                 %{questionnaire_id: questionnaire.id, subject_id: patient.id, item: answers},
                 authorize?: false,
                 tenant: ctx.tenant
               )
               |> Ash.create()
    end
  end

  describe "observation extraction" do
    test "a coded answer routes to the typed action and lands in the anthropometry read", ctx do
      questionnaire = create_questionnaire(ctx, weekly_checkin_items())
      patient = create_patient(ctx)

      response = create_response(ctx, questionnaire, patient, weight_answers(72.5))

      observations = observations_from(ctx, response)

      weight = Enum.find(observations, &(&1.observation_type == :body_weight))
      assert weight
      assert Decimal.equal?(weight.value_quantity.value, Decimal.new("72.5"))
      assert weight.value_quantity.code == "kg"

      # The uncoded free-text comment is not extracted.
      assert length(observations) == 1
    end

    test "is idempotent across re-completion", ctx do
      questionnaire = create_questionnaire(ctx, weekly_checkin_items())
      patient = create_patient(ctx)

      response = create_response(ctx, questionnaire, patient, weight_answers(72.5))

      response
      |> Ash.Changeset.for_update(:update, %{item: weight_answers(70.0), status: :completed},
        authorize?: false,
        tenant: ctx.tenant
      )
      |> Ash.update!()

      observations = observations_from(ctx, response)
      assert length(observations) == 1
      assert Decimal.equal?(hd(observations).value_quantity.value, Decimal.new("70.0"))
    end

    test "in-progress responses do not extract", ctx do
      questionnaire = create_questionnaire(ctx, weekly_checkin_items())
      patient = create_patient(ctx)

      response = create_response(ctx, questionnaire, patient, weight_answers(72.5), :in_progress)

      assert observations_from(ctx, response) == []
    end

    # One row per `ObservationExtractionMap` entry:
    # {system, code, question type, answer, expected observation type, expected value}.
    @snomed "http://snomed.info/sct"
    @mapped_codes [
      {@loinc, "29463-7", "quantity", %{"valueQuantity" => %{"value" => 72.5}}, :body_weight,
       72.5},
      {@loinc, "8302-2", "quantity", %{"valueQuantity" => %{"value" => 171}}, :body_height, 171},
      {@loinc, "8279-2", "quantity", %{"valueQuantity" => %{"value" => 95}}, :chest_circumference,
       95},
      {@loinc, "56063-1", "quantity", %{"valueQuantity" => %{"value" => 101}}, :hip_circumference,
       101},
      {@loinc, "8280-0", "quantity", %{"valueQuantity" => %{"value" => 80}}, :waist_circumference,
       80},
      {@loinc, "56072-2", "quantity", %{"valueQuantity" => %{"value" => 31}}, :arm_circumference,
       31},
      {@loinc, "8286-7", "quantity", %{"valueQuantity" => %{"value" => 55}}, :thigh_circumference,
       55},
      {@loinc, "3144-3", "integer", %{"valueInteger" => 5}, :menstrual_period_duration, 5},
      {@loinc, "63888-2", "integer", %{"valueInteger" => 12}, :menarche_age, 12},
      {@loinc, "8665-2", "date", %{"valueDate" => "2026-10-01"}, :menstrual_period_start,
       ~D[2026-10-01]},
      {@snomed, "1163282001", "string", %{"valueString" => "Fish"}, :food_preference, "Fish"},
      {@snomed, "248135001", "string", %{"valueString" => "Cilantro"}, :food_aversion, "Cilantro"}
    ]

    for {system, code, type, answer, observation_type, expected} <- @mapped_codes do
      @tag system: system,
           code: code,
           type: type,
           answer: answer,
           observation_type: observation_type,
           expected: expected
      test "routes #{code} to #{observation_type}", ctx do
        items = [
          %{
            "linkId" => "q",
            "type" => ctx.type,
            "text" => "Question",
            "code" => [%{"system" => ctx.system, "code" => ctx.code}]
          }
        ]

        questionnaire = create_questionnaire(ctx, items)
        patient = create_patient(ctx)

        response =
          create_response(ctx, questionnaire, patient, [
            %{"linkId" => "q", "answer" => [ctx.answer]}
          ])

        observation =
          Enum.find(
            observations_from(ctx, response),
            &(&1.observation_type == ctx.observation_type)
          )

        assert observation, "expected a #{ctx.observation_type} observation"
        assert_extracted_value(observation, ctx.expected)
      end
    end
  end

  describe "date answers" do
    test "fall on the answered day in the organization's time zone", ctx do
      ctx.organization
      |> Ash.Changeset.for_update(:update, %{timezone: "America/New_York"}, authorize?: false)
      |> Ash.update!()

      items = [
        %{
          "linkId" => "q",
          "type" => "date",
          "text" => "Last period",
          "code" => [%{"system" => @loinc, "code" => "8665-2"}]
        }
      ]

      response =
        create_response(ctx, create_questionnaire(ctx, items), create_patient(ctx), [
          %{"linkId" => "q", "answer" => [%{"valueDate" => "2026-05-01"}]}
        ])

      [observation] = observations_from(ctx, response)

      assert observation.value_date_time
             |> DateTime.shift_zone!("America/New_York")
             |> DateTime.to_naive() == ~N[2026-05-01 00:00:00]
    end
  end

  describe "builder measurement list" do
    # The builder hardcodes its measurement picker in `measurements.ts`. A code missing
    # there is never offered; a code missing here is saved as a generic observation no
    # card reads.
    test "matches the extraction map" do
      source = File.read!("assets/src/features/questionnaires/model/measurements.ts")

      builder_codes =
        ~r/system: (LOINC|SNOMED),\s+code: "([^"]+)"/
        |> Regex.scan(source, capture: :all_but_first)
        |> Enum.map(fn
          ["LOINC", code] -> {@loinc, code}
          ["SNOMED", code] -> {@snomed, code}
        end)

      assert Enum.sort(builder_codes) ==
               Enum.sort(Chironium.Health.QuestionnaireResponse.ObservationExtractionMap.codes())
    end
  end

  defp assert_extracted_value(observation, %Date{} = expected),
    do: assert(DateTime.to_date(observation.value_date_time) == expected)

  defp assert_extracted_value(observation, expected) when is_binary(expected),
    do: assert(observation.value_string == expected)

  defp assert_extracted_value(observation, expected),
    do: assert(Decimal.equal?(Decimal.new(to_string(expected)), observation.value_quantity.value))

  describe "response visibility" do
    test "a care-team practitioner sees the response; an outsider does not", ctx do
      questionnaire = create_questionnaire(ctx, weekly_checkin_items())

      {actor, patient} = setup_practitioner_with_patient(ctx)
      {outsider, _other} = setup_practitioner_with_patient(ctx)

      response = create_response(ctx, questionnaire, patient, weight_answers(72.5))

      visible = QuestionnaireResponse |> Ash.read!(actor: actor, tenant: ctx.tenant)
      assert Enum.any?(visible, &(&1.id == response.id))

      hidden = QuestionnaireResponse |> Ash.read!(actor: outsider, tenant: ctx.tenant)
      refute Enum.any?(hidden, &(&1.id == response.id))
    end

    test "keeps resolving the questionnaire after it is deleted", ctx do
      # Deleting a questionnaire archives it and keeps the responses (the delete dialog says
      # so). The patient timeline loads `questionnaire` on every response, and that field is
      # non-nullable, so the relationship has to keep resolving past the archival.
      questionnaire = create_questionnaire(ctx, weekly_checkin_items())
      {actor, patient} = setup_practitioner_with_patient(ctx)
      response = create_response(ctx, questionnaire, patient, weight_answers(72.5))

      questionnaire
      |> Ash.Changeset.for_destroy(:destroy, %{}, authorize?: false, tenant: ctx.tenant)
      |> Ash.destroy!()

      refute Questionnaire
             |> Ash.read!(authorize?: false, tenant: ctx.tenant)
             |> Enum.any?(&(&1.id == questionnaire.id))

      loaded =
        QuestionnaireResponse
        |> Ash.Query.filter(id == ^response.id)
        |> Ash.Query.load(:questionnaire)
        |> Ash.read_one!(actor: actor, tenant: ctx.tenant)

      assert loaded.questionnaire.id == questionnaire.id
      assert loaded.questionnaire.title == "Weekly check-in"
    end

    test "author defaults to the acting practitioner", ctx do
      questionnaire = create_questionnaire(ctx, weekly_checkin_items())
      {actor, patient} = setup_practitioner_with_patient(ctx)

      response =
        create_response(ctx, questionnaire, patient, weight_answers(72.5), :completed, actor)

      assert response.author_id == actor.id
    end
  end

  # ---------------------------------------------------------------------------
  # Helpers (mirrors patient_sub_resource_visibility_test.exs)
  # ---------------------------------------------------------------------------

  defp setup_practitioner_with_patient(ctx) do
    prac_user = generate(user())
    create_membership(ctx.organization.id, prac_user.id, :member)

    practitioner = create_practitioner(ctx)
    grant_practitioner(ctx, prac_user.id, practitioner.id)

    patient = create_patient(ctx)
    care_team = create_care_team(ctx, patient, :active)
    add_participant(ctx, care_team, practitioner)

    actor =
      Chironium.Accounts.ActorResolver.resolve(prac_user, ctx.tenant,
        principal_types: [:practitioner]
      )

    {actor, patient}
  end

  defp create_membership(organization_id, user_id, role) do
    Chironium.Accounts.OrganizationUsers
    |> Ash.Changeset.for_create(
      :create,
      %{organization_id: organization_id, user_id: user_id, role: role},
      authorize?: false
    )
    |> Ash.create!()
  end

  defp create_practitioner(ctx) do
    Chironium.Health.Practitioner
    |> Ash.Changeset.for_create(:create, %{name: [%{text: "Dr. Test"}]},
      authorize?: false,
      tenant: ctx.tenant
    )
    |> Ash.create!()
  end

  defp create_patient(ctx) do
    Chironium.Health.Patient
    |> Ash.Changeset.for_create(:create, %{}, authorize?: false, tenant: ctx.tenant)
    |> Ash.create!()
  end

  defp create_care_team(ctx, patient, status) do
    Chironium.Health.CareTeam
    |> Ash.Changeset.for_create(
      :create,
      %{status: status, name: "Test Team", subject_patient_id: patient.id},
      authorize?: false,
      tenant: ctx.tenant
    )
    |> Ash.create!()
  end

  defp add_participant(ctx, care_team, practitioner) do
    Chironium.Health.CareTeamParticipant
    |> Ash.Changeset.for_create(
      :create,
      %{care_team_id: care_team.id, practitioner_id: practitioner.id, active: true},
      authorize?: false,
      tenant: ctx.tenant
    )
    |> Ash.create!()
  end

  defp grant_practitioner(ctx, user_id, practitioner_id) do
    Chironium.Accounts.PrincipalGrant
    |> Ash.Changeset.for_create(
      :create,
      %{
        user_id: user_id,
        principal_type: :practitioner,
        principal_id: practitioner_id,
        active: true
      },
      authorize?: false,
      tenant: ctx.tenant
    )
    |> Ash.create!()
  end
end

defmodule Chironium.Analytics.UsageNotifier do
  @moduledoc """
  Reports product usage to PostHog after an action commits.

  Every resource gets this notifier through `Chironium.BaseResources.Identifiable`,
  but only the actions `event/2` lists are reported, and only when a staff user
  takes them. Events carry fixed labels and the organization, never record IDs,
  values or free text, so patient data cannot reach PostHog. Patients, on the
  portal for instance, and background jobs are not tracked.
  """

  use Ash.Notifier

  alias Chironium.Accounts
  alias Chironium.Health
  alias Chironium.Subscriptions

  # Clinical records a practitioner adds, edits and removes on the patient page.
  @record_types %{
    Health.AllergyIntolerance => "allergy",
    Health.Condition => "condition",
    Health.Goal => "goal",
    Health.MedicationRequest => "medication_request",
    Health.MedicationStatement => "medication_statement",
    Health.NutritionPlan => "nutrition_plan",
    Health.Observation => "observation"
  }

  @observation_logs [
    :log_food_preference,
    :log_food_aversion,
    :log_body_weight,
    :log_body_height,
    :log_chest_circumference,
    :log_hip_circumference,
    :log_waist_circumference,
    :log_arm_circumference,
    :log_thigh_circumference,
    :log_menstrual_period_start,
    :log_menstrual_period_duration,
    :log_menarche_age
  ]

  @record_events %{create: "record_added", update: "record_edited", destroy: "record_removed"}

  @impl true
  def notify(%Ash.Notifier.Notification{} = notification) do
    with {name, properties} <- event(notification.resource, notification.action),
         user_id when is_binary(user_id) <- user_id(notification.actor),
         organization_id when is_binary(organization_id) <- organization_id(notification) do
      PostHog.capture(
        name,
        Map.merge(properties, %{distinct_id: user_id, "$groups": %{organization: organization_id}})
      )
    end

    :ok
  end

  defp event(Health.Patient, %{name: name}) when name in [:create, :create_patient_with_person],
    do: {"patient_created", %{}}

  defp event(Health.Observation, %{name: name}) when name in @observation_logs,
    do:
      {"record_added",
       %{record_type: name |> Atom.to_string() |> String.replace_prefix("log_", "")}}

  defp event(resource, %{type: type})
       when is_map_key(@record_types, resource) and is_map_key(@record_events, type),
       do: {@record_events[type], %{record_type: @record_types[resource]}}

  defp event(Health.Questionnaire, %{name: :create}), do: {"questionnaire_created", %{}}
  defp event(Health.Task, %{name: :request_questionnaire}), do: {"questionnaire_sent", %{}}
  defp event(Health.QuestionnaireResponse, %{name: :create}), do: {"questionnaire_completed", %{}}
  defp event(Health.Task, %{name: :create}), do: {"reminder_created", %{}}

  defp event(Subscriptions.Subscription, %{name: name})
       when name in [:create, :create_with_new_subscriber],
       do: {"subscription_created", %{}}

  defp event(Subscriptions.Subscription, %{name: :suspend}), do: {"subscription_paused", %{}}
  defp event(Subscriptions.Subscription, %{name: :resume}), do: {"subscription_resumed", %{}}
  defp event(Subscriptions.Subscription, %{name: :cancel}), do: {"subscription_cancelled", %{}}

  defp event(Accounts.Invitation, %{name: :create}), do: {"member_invited", %{}}
  defp event(Accounts.Invitation, %{name: :accept}), do: {"invitation_accepted", %{}}
  defp event(Accounts.GuestAccess, %{name: :issue}), do: {"portal_link_issued", %{}}
  defp event(Accounts.OrganizationUsers, %{name: :remove}), do: {"member_removed", %{}}

  defp event(_resource, _action), do: nil

  # Matched by struct name: a struct pattern would make every resource, User
  # included, depend on this module at compile time.
  defp user_id(%{__struct__: Accounts.User, id: id}), do: id

  # A member acting through a principal grant carries their User as metadata.
  defp user_id(%{__struct__: Health.Practitioner} = practitioner) do
    case Ash.Resource.get_metadata(practitioner, :user) do
      %{id: id} -> id
      _ -> nil
    end
  end

  defp user_id(_actor), do: nil

  # Account resources live in the public schema and name their organization.
  defp organization_id(%{data: %{organization_id: organization_id}})
       when is_binary(organization_id),
       do: organization_id

  defp organization_id(%{changeset: %{tenant: tenant}}) when is_binary(tenant) do
    case Accounts.Authorization.organization_id_from_tenant(tenant) do
      {:ok, organization_id} -> organization_id
      :error -> nil
    end
  end

  defp organization_id(_notification), do: nil
end

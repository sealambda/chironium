defmodule Chironium.Scheduling.PublicBooking.Clients do
  @moduledoc """
  Finds the patient a visitor means, or creates one. A contact who isn't a
  patient yet becomes one.

  Both the name and the email must match, because families often share an email
  address. An existing patient's details are never changed.
  """

  require Ash.Query

  alias Chironium.CRM.Person
  alias Chironium.Health.Patient

  def find_or_create(arguments, tenant) do
    given = squish(arguments.given_name)
    family = squish(arguments.family_name)
    email = arguments.email |> String.trim() |> String.downcase()
    opts = [tenant: tenant, authorize?: false]

    lock(tenant, given, family, email)

    case find(given, family, email, opts) do
      nil -> create(given, family, email, arguments[:phone], opts)
      %Patient{} = patient -> {:ok, patient}
      %Person{} = person -> create(Patient, :create, %{person_id: person.id}, opts)
    end
  end

  # Two simultaneous bookings by the same new client must not create two patients.
  defp lock(tenant, given, family, email) do
    key = Enum.join([tenant, String.downcase(given), String.downcase(family), email], "|")
    Chironium.Repo.query!("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [key])
  end

  defp find(given, family, email, opts) do
    name = String.downcase("#{given} #{family}")

    people =
      Ash.Query.filter(
        Person,
        name_search_key == ^name and
          fragment(
            "EXISTS (SELECT 1 FROM unnest(?) AS t WHERE t->>'system' = 'email' AND lower(t->>'value') = ?)",
            telecom,
            ^email
          )
      )

    # Of several with the same details, a patient comes before a mere contact.
    case first(Ash.Query.filter(people, exists(patients, true)), opts) do
      nil ->
        first(people, opts)

      person ->
        person |> Ash.load!(:patients, opts) |> Map.fetch!(:patients) |> Enum.min_by(& &1.id)
    end
  end

  defp first(query, opts),
    do: query |> Ash.Query.sort(:id) |> Ash.Query.limit(1) |> Ash.read_one!(opts)

  defp create(given, family, email, phone, opts) do
    person = %{
      name: [%{use: :official, given: [given], family: family}],
      telecom:
        [%{system: :email, value: email, use: :home}] ++
          if(phone in [nil, ""], do: [], else: [%{system: :phone, value: phone, use: :mobile}])
    }

    create(Patient, :create_patient_with_person, %{person: person}, opts)
  end

  defp create(resource, action, params, opts),
    do: resource |> Ash.Changeset.for_create(action, params, opts) |> Ash.create()

  defp squish(text), do: text |> String.split() |> Enum.join(" ")
end

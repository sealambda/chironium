defmodule Chironium.Scheduling.PublicBooking.Types do
  @moduledoc "What the public booking page receives."

  defmodule Practitioner do
    @moduledoc "Someone who can be chosen for a service."
    use Ash.Type.NewType,
      subtype_of: :map,
      constraints: [
        fields: [
          schedule_id: [type: :uuid, allow_nil?: false],
          name: [type: :string, allow_nil?: false]
        ]
      ]

    def graphql_type(_constraints), do: :booking_practitioner
  end

  defmodule Service do
    @moduledoc "A service clients can book online."
    use Ash.Type.NewType,
      subtype_of: :map,
      constraints: [
        fields: [
          id: [type: :uuid, allow_nil?: false],
          name: [type: :string, allow_nil?: false],
          duration_minutes: [type: :integer, allow_nil?: false],
          horizon_days: [type: :integer, allow_nil?: false],
          cancellation_notice_minutes: [type: :integer, allow_nil?: false],
          group: [type: :boolean, allow_nil?: false],
          online: [type: :boolean, allow_nil?: false],
          practitioners: [
            type: {:array, Practitioner},
            allow_nil?: false,
            constraints: [nil_items?: false]
          ]
        ]
      ]

    def graphql_type(_constraints), do: :booking_service
  end

  defmodule Page do
    @moduledoc "The organization's booking page."
    use Ash.Type.NewType,
      subtype_of: :map,
      constraints: [
        fields: [
          organization_name: [type: :string, allow_nil?: false],
          timezone: [type: :string, allow_nil?: false],
          services: [
            type: {:array, Service},
            allow_nil?: false,
            constraints: [nil_items?: false]
          ]
        ]
      ]

    def graphql_type(_constraints), do: :booking_page
  end

  defmodule Time do
    @moduledoc "A time that can be booked."
    use Ash.Type.NewType,
      subtype_of: :map,
      constraints: [
        fields: [
          starts_at: [type: :utc_datetime, allow_nil?: false],
          ends_at: [type: :utc_datetime, allow_nil?: false]
        ]
      ]

    def graphql_type(_constraints), do: :booking_time
  end

  defmodule Session do
    @moduledoc "A group session with the places left."
    use Ash.Type.NewType,
      subtype_of: :map,
      constraints: [
        fields: [
          id: [type: :uuid, allow_nil?: false],
          starts_at: [type: :utc_datetime, allow_nil?: false],
          ends_at: [type: :utc_datetime, allow_nil?: false],
          places_left: [type: :integer, allow_nil?: false],
          online: [type: :boolean, allow_nil?: false],
          practitioner_name: [type: :string]
        ]
      ]

    def graphql_type(_constraints), do: :booking_session
  end

  defmodule Confirmation do
    @moduledoc "What was booked."
    use Ash.Type.NewType,
      subtype_of: :map,
      constraints: [
        fields: [
          starts_at: [type: :utc_datetime, allow_nil?: false],
          ends_at: [type: :utc_datetime, allow_nil?: false],
          practitioner_name: [type: :string],
          online: [type: :boolean, allow_nil?: false],
          email_sent: [type: :boolean, allow_nil?: false]
        ]
      ]

    def graphql_type(_constraints), do: :booking_confirmation
  end
end

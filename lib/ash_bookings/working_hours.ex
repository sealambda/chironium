defmodule AshBookings.WorkingHours do
  @moduledoc """
  A period in which a schedule is open every week, such as "Mondays
  9:00–13:00", in the organization's local time.

      use AshBookings.WorkingHours, schedule: MyApp.Schedule
  """

  defmacro __using__(opts) do
    quote do
      actions do
        defaults [
          :read,
          :destroy,
          create: [:weekday, :starts_at, :ends_at],
          update: [:weekday, :starts_at, :ends_at]
        ]
      end

      validations do
        validate compare(:ends_at, greater_than: :starts_at),
          message: "Closing time must be after opening time."
      end

      attributes do
        attribute :weekday, :integer do
          description "ISO day of the week: 1 is Monday and 7 is Sunday"
          allow_nil? false
          public? true
          constraints min: 1, max: 7
        end

        attribute :starts_at, :time, allow_nil?: false, public?: true
        attribute :ends_at, :time, allow_nil?: false, public?: true
      end

      relationships do
        belongs_to :schedule, unquote(opts[:schedule]), allow_nil?: false
      end
    end
  end
end

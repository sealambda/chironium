defmodule AshBookings.Allocation do
  @moduledoc """
  The time an appointment takes from one schedule, including setup and cleanup.

  A database constraint rejects overlapping active allocations of the same
  schedule, even when two people book at the same moment.

      use AshBookings.Allocation,
        table: "allocations",
        appointment: MyApp.Appointment,
        schedule: MyApp.Schedule

  Pass `schedule_read_action` when deleted schedules should keep their name on
  existing appointments.
  """

  defmacro __using__(opts) do
    table = opts[:table]
    constraint = "#{table}_no_overlap"

    # Ends are exclusive, so appointments can be back to back.
    add = """
    execute(\"\"\"
    ALTER TABLE "\#{prefix() || "public"}".#{table}
      ADD CONSTRAINT #{constraint}
      EXCLUDE USING gist (schedule_id WITH =, tsrange(starts_at, ends_at) WITH &&)
      WHERE (active)
    \"\"\")
    """

    drop = """
    execute(~s|ALTER TABLE "\#{prefix() \|\| "public"}".#{table} DROP CONSTRAINT #{constraint}|)
    """

    quote do
      postgres do
        table unquote(table)

        exclusion_constraint_names [
          {:starts_at, unquote(constraint), "This time was just taken."}
        ]

        custom_statements do
          statement :no_overlap do
            code? true
            up unquote(add)
            down unquote(drop)
          end
        end
      end

      actions do
        create :create do
          primary? true
          accept [:appointment_id, :schedule_id, :starts_at, :ends_at]
        end

        update :release do
          description "Internal: frees the time."
          accept []
          change set_attribute(:active, false)
        end
      end

      attributes do
        attribute :starts_at, :utc_datetime, allow_nil?: false, public?: true
        attribute :ends_at, :utc_datetime, allow_nil?: false, public?: true

        attribute :active, :boolean do
          description "False once the appointment moved away or was cancelled"
          allow_nil? false
          public? true
          default true
        end
      end

      relationships do
        belongs_to :appointment, unquote(opts[:appointment]) do
          allow_nil? false
          public? true
          attribute_public? true
        end

        belongs_to :schedule, unquote(opts[:schedule]) do
          allow_nil? false
          public? true
          attribute_public? true
          read_action unquote(opts[:schedule_read_action])
        end
      end
    end
  end
end

defmodule Chironium.Subscriptions.Calculations.EffectiveEndDate do
  @moduledoc """
  The plan's end date shifted forward by every paused day, so customers never lose
  service time to pauses.

  Closed pauses add `end_date - start_date` days. The open pause adds the days up to
  today in the organization's time zone, and only while the subscription is suspended.

  Runs in SQL so persons can be filtered on it. `date + interval` clamps to the end of
  the month (Jan 31 + 1 month = Feb 28), like `Date.shift/2`.
  """

  use Ash.Resource.Calculation

  import Ash.Expr

  alias Chironium.Accounts.OrganizationCalendar

  @impl true
  def expression(_opts, context) do
    today = OrganizationCalendar.today(context.tenant)

    expr(
      fragment(
        """
        (? + CASE (?)->>'code'
               WHEN 'd' THEN interval '1 day'
               WHEN 'wk' THEN interval '1 week'
               WHEN 'mo' THEN interval '1 month'
               WHEN 'a' THEN interval '1 year'
               ELSE interval '0'
             END * trunc(((?)->>'value')::numeric))::date
        + COALESCE(?, 0)::int
        + CASE WHEN ? = 'suspended' THEN GREATEST(0, ?::date - ?) ELSE 0 END
        """,
        start_date,
        plan.duration,
        plan.duration,
        closed_paused_days,
        state,
        ^today,
        open_pause_start_date
      )
    )
  end
end

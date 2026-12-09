defmodule Chironium.CRM.Person.Calculations.PlanFinished do
  @moduledoc """
  Whether the person's most recent plan has finished: expired, canceled, or active
  past its effective end date in the organization's time zone.

  Suspended plans never count as finished: they resume and keep their remaining time.
  """

  use Ash.Resource.Calculation

  import Ash.Expr

  alias Chironium.Accounts.OrganizationCalendar

  @impl true
  def expression(_opts, context) do
    today = OrganizationCalendar.today(context.tenant)

    expr(
      not is_nil(latest_subscription.id) and
        (latest_subscription.state in [:expired, :canceled] or
           (latest_subscription.state == :active and
              not is_nil(latest_subscription.effective_end_date) and
              latest_subscription.effective_end_date <= ^today))
    )
  end
end

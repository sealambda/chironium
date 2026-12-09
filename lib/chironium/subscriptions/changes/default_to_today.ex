defmodule Chironium.Subscriptions.Changes.DefaultToToday do
  @moduledoc """
  Fills an empty date argument or attribute with today's date in the organization's
  time zone. A plain `default` cannot do this because it does not know the tenant.

      change {DefaultToToday, argument: :end_date}
      change {DefaultToToday, attribute: :start_date}
  """

  use Ash.Resource.Change

  alias Chironium.Accounts.OrganizationCalendar

  @impl true
  def init([{kind, name}] = opts) when kind in [:argument, :attribute] and is_atom(name),
    do: {:ok, opts}

  def init(opts),
    do: {:error, "expects either `argument: name` or `attribute: name`, got: #{inspect(opts)}"}

  @impl true
  def change(changeset, [argument: name], _context) do
    if is_nil(Ash.Changeset.get_argument(changeset, name)) do
      Ash.Changeset.set_argument(changeset, name, OrganizationCalendar.today(changeset.tenant))
    else
      changeset
    end
  end

  def change(changeset, [attribute: name], _context) do
    if is_nil(Ash.Changeset.get_attribute(changeset, name)) do
      Ash.Changeset.change_attribute(
        changeset,
        name,
        OrganizationCalendar.today(changeset.tenant)
      )
    else
      changeset
    end
  end
end

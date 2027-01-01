defmodule Chironium.Scheduling.Resource do
  @moduledoc """
  Base of every scheduling table: tenant-scoped, with history and a GraphQL
  type, and refused outright while the organization has scheduling off.
  """

  defmacro __using__(opts) do
    {type, opts} = Keyword.pop!(opts, :type)
    {extensions, []} = Keyword.pop(opts, :extensions, [])

    quote do
      use Chironium.BaseResources.Tenantable,
        otp_app: :chironium,
        domain: Chironium.Scheduling,
        data_layer: AshPostgres.DataLayer,
        authorizers: [Ash.Policy.Authorizer],
        extensions: [
          AshGraphql.Resource,
          AshPaperTrail.Resource,
          unquote_splicing(extensions)
        ]

      graphql do
        type unquote(type)
      end

      paper_trail do
        mixin {Chironium.BaseResources.Auditable.PaperTrailMixin, :version_resource,
               [unquote(type)]}
      end

      policies do
        policy always() do
          description "Scheduling must be on. Strict, so reads fail instead of looking empty."
          access_type :strict
          forbid_unless Chironium.Scheduling.Checks.SchedulingEnabled
          authorize_if always()
        end

        bypass Chironium.Accounts.Checks.PowerUser do
          authorize_if always()
        end
      end
    end
  end
end

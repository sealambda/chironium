import Config

if config_env() in [:dev, :test] do
  import Dotenvy

  env_dir_prefix = System.get_env("RELEASE_ROOT") || Path.expand("./envs")

  env_vars =
    source!([
      Path.absname(".env", env_dir_prefix),
      Path.absname(".#{config_env()}.env", env_dir_prefix),
      Path.absname(".#{config_env()}.overrides.env", env_dir_prefix),
      System.get_env()
    ])

  System.put_env(env_vars)
end

# config/runtime.exs is executed for all environments, including
# during releases. It is executed after compilation and before the
# system starts, so it is typically used to load production configuration
# and secrets from environment variables or elsewhere. Do not define
# any compile-time configuration in here, as it won't be applied.
# The block below contains prod specific runtime configuration.

# ## Using releases
#
# If you use `mix release`, you need to explicitly enable the server
# by passing the PHX_SERVER=true when you start it:
#
#     PHX_SERVER=true bin/chironium start
#
# Alternatively, you can use `mix phx.gen.release` to generate a `bin/server`
# script that automatically sets the env var above.
if System.get_env("PHX_SERVER") do
  config :chironium, ChironiumWeb.Endpoint, server: true
end

port = System.get_env("PORT", "4000")

default_host =
  System.get_env("PHX_HOST") ||
    if config_env() == :prod do
      "example.com"
    else
      "localhost"
    end

default_scheme =
  if config_env() == :prod do
    "https"
  else
    "http"
  end

default_url =
  if config_env() == :prod do
    "#{default_scheme}://#{default_host}"
  else
    "#{default_scheme}://#{default_host}:#{port}"
  end

config :chironium, ChironiumWeb.Endpoint, http: [port: String.to_integer(port)]

# Optional sign-in providers. Each one is on when all its variables are set. A
# partial setup fails the boot, so a typo can't silently hide a sign-in button.
sign_in_provider = fn vars ->
  {set, unset} =
    Enum.split_with(vars, fn {_key, name} -> System.get_env(name) not in [nil, ""] end)

  names = fn vars -> Enum.map_join(vars, ", ", &elem(&1, 1)) end

  cond do
    set == [] -> nil
    unset == [] -> Enum.map(set, fn {key, name} -> {key, System.get_env(name)} end)
    true -> raise "#{names.(set)} is set but #{names.(unset)} is not. Set all of them or none."
  end
end

google =
  if config =
       sign_in_provider.(client_id: "GOOGLE_CLIENT_ID", client_secret: "GOOGLE_CLIENT_SECRET") do
    redirect_uri =
      System.get_env("GOOGLE_REDIRECT_URI") || "#{default_url}/auth/user/google/callback"

    Keyword.put(config, :redirect_uri, redirect_uri)
  end

oidc =
  if config =
       sign_in_provider.(
         base_url: "OIDC_ISSUER",
         client_id: "OIDC_CLIENT_ID",
         client_secret: "OIDC_CLIENT_SECRET"
       ) do
    Keyword.merge(config,
      redirect_uri: "#{default_url}/auth/user/oidc/callback",
      display_name: System.get_env("OIDC_DISPLAY_NAME", "single sign-on")
    )
  end

config :chironium, :sign_in_providers, google: google, oidc: oidc

# Email needs a Resend key. Outside production the mailer stays on the local
# mailbox, so any value turns email on without sending anything.
email_enabled? =
  config_env() == :test or System.get_env("RESEND_API_KEY") not in [nil, ""]

config :chironium, Chironium.Notifications, email_enabled?: email_enabled?

# A public demo: visitors sign in with one click into throwaway organizations.
demo_mode? = System.get_env("DEMO_MODE") in ~w(true 1)

config :chironium, :demo_mode?, demo_mode?

# Hourly, because Oban Cron skips runs missed while the instance is down.
# AshOban appends its own schedulers to this crontab.
if demo_mode? do
  config :chironium, Oban,
    plugins: [{Oban.Plugins.Cron, crontab: [{"0 * * * *", Chironium.Workers.DemoCleanup}]}]
end

# Each of these variables is the only switch for one email or sign-in path, so
# refusing them keeps a demo from emailing anyone or signing in through a third
# party. PostHog is allowed; the browser runs it cookieless on a demo. Test always
# has email on.
if demo_mode? and config_env() != :test do
  third_party_vars =
    ~w(RESEND_API_KEY GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET OIDC_ISSUER OIDC_CLIENT_ID OIDC_CLIENT_SECRET)
    |> Enum.filter(&(System.get_env(&1) not in [nil, ""]))

  if third_party_vars != [] do
    raise "DEMO_MODE is set, so #{Enum.join(third_party_vars, ", ")} must be unset. A demo never sends email or signs in through a third party."
  end
end

if config_env() == :prod and is_nil(google) and is_nil(oidc) and not email_enabled? and
     not demo_mode? do
  raise "No sign-in method is configured. Set RESEND_API_KEY for email sign-in, or set up Google or OpenID Connect. See docs/self-hosting.md."
end

# The AGPL requires a modified version run as a network service to offer its
# source to users; point this at your fork when you deploy changes.
config :chironium,
  source_code_url: System.get_env("SOURCE_CODE_URL", "https://github.com/sealambda/chironium")

# The sign-in page links to these documents only when both are set.
config :chironium, :legal_urls,
  terms: System.get_env("TERMS_URL"),
  privacy: System.get_env("PRIVACY_URL")

if config_env() == :prod do
  maybe_ipv6 = if System.get_env("ECTO_IPV6") in ~w(true 1), do: [:inet6], else: []

  config :chironium, Chironium.Repo,
    pool_size: String.to_integer(System.get_env("POOL_SIZE") || "10"),
    socket_options: maybe_ipv6,
    types: Chironium.PostgrexTypes

  # Without DATABASE_URL, connect over the local Unix socket. DATABASE_NAME and
  # DATABASE_USERNAME let a demo share a PostgreSQL server with another instance.
  env_or_chironium = fn name ->
    case System.get_env(name) do
      value when value in [nil, ""] -> "chironium"
      value -> value
    end
  end

  case System.get_env("DATABASE_URL") do
    url when url in [nil, ""] ->
      config :chironium, Chironium.Repo,
        database: env_or_chironium.("DATABASE_NAME"),
        username: env_or_chironium.("DATABASE_USERNAME"),
        socket_dir: "/var/run/postgresql"

    url ->
      config :chironium, Chironium.Repo, url: url
  end

  # The secret key base is used to sign/encrypt cookies and other secrets.
  # A default value is used in config/dev.exs and config/test.exs but you
  # want to use a different value for prod and you most likely don't want
  # to check this value into version control, so we use an environment
  # variable instead.
  secret_key_base =
    System.get_env("SECRET_KEY_BASE") ||
      raise """
      environment variable SECRET_KEY_BASE is missing.
      You can generate one by calling: mix phx.gen.secret
      """

  host = default_host

  config :chironium, :dns_cluster_query, System.get_env("DNS_CLUSTER_QUERY")

  config :chironium, ChironiumWeb.Endpoint,
    url: [host: host, port: 443, scheme: "https"],
    http: [
      # Enable IPv6 and bind on all interfaces.
      # Set it to  {0, 0, 0, 0, 0, 0, 0, 1} for local network only access.
      # See the documentation on https://hexdocs.pm/bandit/Bandit.html#t:options/0
      # for details about using IPv6 vs IPv4 and loopback vs public addresses.
      ip: {0, 0, 0, 0, 0, 0, 0, 0}
    ],
    secret_key_base: secret_key_base,
    cache_static_manifest_latest: PhoenixVite.cache_static_manifest_latest(:chironium)

  config :chironium,
    token_signing_secret:
      System.get_env("TOKEN_SIGNING_SECRET") ||
        raise("Missing environment variable `TOKEN_SIGNING_SECRET`!"),
    # App URL for post-authentication redirects.
    # In production, this should be the full URL of the app (e.g., https://app.chironium.com).
    # Defaults to /app for same-origin deployments where the app is served from the same domain.
    app_url: "/app",
    # Allowed origins for secure post-authentication redirects.
    # Comma-separated list of origins (e.g., "https://app.chironium.com,https://staging.chironium.com").
    # Only referrers from these origins will be trusted for redirects after authentication.
    allowed_app_origins:
      (System.get_env("ALLOWED_APP_ORIGINS") || "")
      |> String.split(",", trim: true)
      |> Enum.map(&String.trim/1)

  # ## SSL Support
  #
  # To get SSL working, you will need to add the `https` key
  # to your endpoint configuration:
  #
  #     config :chironium, ChironiumWeb.Endpoint,
  #       https: [
  #         ...,
  #         port: 443,
  #         cipher_suite: :strong,
  #         keyfile: System.get_env("SOME_APP_SSL_KEY_PATH"),
  #         certfile: System.get_env("SOME_APP_SSL_CERT_PATH")
  #       ]
  #
  # The `cipher_suite` is set to `:strong` to support only the
  # latest and more secure SSL ciphers. This means old browsers
  # and clients may not be supported. You can set it to
  # `:compatible` for wider support.
  #
  # `:keyfile` and `:certfile` expect an absolute path to the key
  # and cert in disk or a relative path inside priv, for example
  # "priv/ssl/server.key". For all supported SSL configuration
  # options, see https://hexdocs.pm/plug/Plug.SSL.html#configure/1
  #
  # We also recommend setting `force_ssl` in your config/prod.exs,
  # ensuring no data is ever sent via http, always redirecting to https:
  #
  #     config :chironium, ChironiumWeb.Endpoint,
  #       force_ssl: [hsts: true]
  #
  # Check `Plug.SSL` for all available options in `force_ssl`.

  # ## Configuring the mailer
  #
  # The adapter is configured at compile-time in config/prod.exs
  # (Swoosh.ApiClient.Req). Only the API key is set at runtime.
  if api_key = System.get_env("RESEND_API_KEY") do
    config :chironium, Chironium.Mailer,
      adapter: Swoosh.Adapters.Resend,
      api_key: api_key
  end

  # PostHog product analytics and error tracking, off unless a project key is set.
  posthog_api_key = System.get_env("POSTHOG_API_KEY")
  posthog_enabled = posthog_api_key not in [nil, ""]

  config :posthog,
    enable: posthog_enabled,
    # Error reports can carry what a visitor typed, and a demo warns them not to type real data.
    enable_error_tracking: posthog_enabled and not demo_mode?,
    api_host: System.get_env("POSTHOG_HOST", "https://eu.i.posthog.com"),
    api_key: if(posthog_enabled, do: posthog_api_key, else: "disabled")

  # Resend sends only from domains verified in the same account, so there is no usable default.
  email_from_address = System.get_env("EMAIL_FROM_ADDRESS")

  if email_enabled? and email_from_address in [nil, ""] do
    raise "RESEND_API_KEY is set, so EMAIL_FROM_ADDRESS must be set too, to an address on a domain you verified with Resend. See docs/self-hosting.md."
  end

  config :chironium, :email_from,
    name: System.get_env("EMAIL_FROM_NAME", "Chironium"),
    address: email_from_address
end

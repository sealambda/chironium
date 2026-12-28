import Config
config :chironium, Oban, testing: :manual

# Tests share one client IP; the rate-limit test lowers these for its own IP.
config :chironium, ChironiumWeb.Plugs.PortalRateLimit,
  sign_in_limit: 10_000,
  api_limit: 10_000

config :chironium, Chironium.Scheduling.PublicBooking.RateLimit,
  booking_limit: 10_000,
  booking_email_limit: 10_000

config :chironium, Chironium.Demo, starts_per_network: 10_000
config :chironium, token_signing_secret: "Nfjg79CP92hf1U6EYNE6K9070SwI/ROg"
config :bcrypt_elixir, log_rounds: 1
config :ash, policies: [show_policy_breakdowns?: true], disable_async?: true

# Configure your database
#
# The MIX_TEST_PARTITION environment variable can be used
# to provide built-in test partitioning in CI environment.
# Run `mix help test` for more information.
config :chironium, Chironium.Repo,
  username: "postgres",
  password: "postgres",
  hostname: "localhost",
  port: String.to_integer(System.get_env("PGPORT", "5432")),
  database: "chironium_test#{System.get_env("MIX_TEST_PARTITION")}",
  pool: Ecto.Adapters.SQL.Sandbox,
  pool_size: System.schedulers_online() * 2,
  types: Chironium.PostgrexTypes

# We don't run a server during test. If one is required,
# you can enable the server option below.
config :chironium, ChironiumWeb.Endpoint,
  http: [ip: {127, 0, 0, 1}, port: 4002],
  secret_key_base: "TJigMy5eS7IYcnO9RZc81JTf4dyx3NzsZeJ605VGm1eHqFnlzo2oJKblnpw9MaSz",
  server: false

# In test we don't send emails
config :chironium, Chironium.Mailer, adapter: Swoosh.Adapters.Test

# Disable swoosh api client as it is only required for production adapters
config :swoosh, :api_client, false

# Test mode keeps captured events in memory for `PostHog.Test`, so nothing is sent.
config :posthog, enable: true, enable_error_tracking: false, api_key: "phc_test"

# Print only warnings and errors during test
config :logger, level: :warning

# Initialize plugs at runtime for faster test compilation
config :phoenix, :plug_init_mode, :runtime

# Enable helpful, but potentially expensive runtime checks
config :phoenix_live_view,
  enable_expensive_runtime_checks: true

# Sort query params output of verified routes for robust url comparisons
config :phoenix,
  sort_verified_routes_query_params: true

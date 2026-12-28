# Self-Hosting

Chironium ships as a single container image that serves the web app, the GraphQL API, and background jobs. It needs PostgreSQL, at least one [sign-in method](#sign-in), and a reverse proxy that terminates TLS. The [Docker Compose setup](#docker-compose) provides PostgreSQL and the proxy.

## Requirements

- **PostgreSQL 18 with the [pgvector](https://github.com/pgvector/pgvector) extension.** This is the version CI tests against; the `pgvector/pgvector:pg18` image works out of the box. Chironium stores terminology embeddings in a vector column, ready for the semantic search it plans to add.
- **A sign-in method.** Email links (through Resend), Google, an OpenID Connect provider such as Keycloak or Authentik, or any mix of them. See [Sign-in](#sign-in).
- **A TLS-terminating reverse proxy.** The app listens on plain HTTP and generates `https://` URLs on port 443 for the host in `PHX_HOST`. It cannot be served under a subpath.
- **An amd64 host.** The published image is built for amd64 only.

## Docker Compose

[`deploy/compose.yaml`](../deploy/compose.yaml) runs Chironium with PostgreSQL and, optionally, [Caddy](https://caddyserver.com), which obtains and renews an HTTPS certificate for your host. You need a server with Docker and a DNS record pointing your hostname at it.

```sh
mkdir chironium && cd chironium
curl -fsSLO https://raw.githubusercontent.com/sealambda/chironium/main/deploy/compose.yaml
curl -fsSL -o .env https://raw.githubusercontent.com/sealambda/chironium/main/deploy/.env.example
```

Fill in `.env`; its comments show how to generate each secret. Then start everything:

```sh
docker compose --profile caddy up -d
```

Open `https://<PHX_HOST>`, sign in, and choose **Create New Organization**.

If you already run a reverse proxy, leave out `--profile caddy` and point your proxy at `127.0.0.1:4000`. Set `APP_PORT` in `.env` to use another local port. A proxy that runs in a container cannot reach that address: attach it to this Compose network and point it at `app:4000`. The proxy must send the `X-Forwarded-Proto` header, which the app uses to redirect plain HTTP to HTTPS, and pass WebSocket upgrades.

To upgrade, [back up the database](#backups), raise `CHIRONIUM_VERSION` in `.env`, and run `docker compose --profile caddy up -d` again. Migrations run when the app starts. Any other variable from the [configuration reference](#configuration) can go in `.env` too. For the one-off tasks under [Operations](#operations), use `docker compose exec app` instead of `docker exec chironium`.

## Run the container yourself

Each [release](https://github.com/sealambda/chironium/releases) publishes `ghcr.io/sealambda/chironium:<version>` (for example `0.4.0`), plus `latest` and a `<major>.<minor>` tag that follows patch releases. Pin a version in production and read the [changelog](../CHANGELOG.md) before upgrading. Every push to `main` also publishes `ghcr.io/sealambda/chironium:main`, which tracks unreleased work. To build the image yourself, run `docker build -t chironium .` from the repository root.

```sh
docker run -d --name chironium -p 4000:4000 \
  -e PHX_HOST=chironium.example.com \
  -e DATABASE_URL=ecto://chironium:password@db.example.com/chironium \
  -e SECRET_KEY_BASE="$(openssl rand -base64 48)" \
  -e TOKEN_SIGNING_SECRET="$(openssl rand -base64 48)" \
  -e RESEND_API_KEY=... \
  -e EMAIL_FROM_ADDRESS=chironium@example.com \
  ghcr.io/sealambda/chironium:0.4.0
```

Generate `SECRET_KEY_BASE` and `TOKEN_SIGNING_SECRET` once and keep them stable: changing them signs everyone out.

The container's default command, `bin/server`, runs all pending migrations before it starts, so upgrading means pulling a newer image and restarting the container. If you override the command, run `bin/migrate` yourself.

After the first start, sign in and choose **Create New Organization**. Invite colleagues from the organization settings.

## Configuration

### Required

| Variable | Description |
| --- | --- |
| `PHX_HOST` | Public hostname, without scheme or port. |
| `SECRET_KEY_BASE` | Signs and encrypts session cookies. At least 64 characters. |
| `TOKEN_SIGNING_SECRET` | Signs authentication tokens. |

### Sign-in

The sign-in page offers every method you configure, and the container refuses to start with none, unless [`DEMO_MODE`](#optional) is set. A method turns on when all its variables are set; setting only some of them stops the boot with an error naming the missing ones.

Accounts are matched by email address, so a person who signs in with an email link today and Google tomorrow reaches the same account. Google and OpenID Connect sign-ins are accepted only when the provider reports the email address as verified (the `email_verified` claim). Otherwise anyone who could register someone else's address with your provider could take over that person's account.

Sign-up is open: anyone who can sign in gets an account and can create their own organization. With email links that is anyone with an email address, and with Google anyone with a Google account. They see no data of other organizations, but to keep an instance to your own staff, offer only OpenID Connect and decide who has an account in your provider.

| Method | Variables | Setup |
| --- | --- | --- |
| Email link | `RESEND_API_KEY` | On whenever [email](#email) is. Chironium emails a link that works once and expires after 10 minutes. |
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Create a web client in the [Google Cloud console](https://console.cloud.google.com/apis/credentials) with the redirect URI `https://<PHX_HOST>/auth/user/google/callback`. Set `GOOGLE_REDIRECT_URI` to override it. |
| OpenID Connect | `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | Create a confidential client with the redirect URI `https://<PHX_HOST>/auth/user/oidc/callback` and the scopes `openid profile email`. `OIDC_ISSUER` is the issuer URL, for example `https://auth.example.com/realms/clinic` on Keycloak or `https://auth.example.com/application/o/chironium/` on Authentik. `OIDC_DISPLAY_NAME` sets the button label, "Continue with …" (default `single sign-on`). |

### Database

| Variable | Default | Description |
| --- | --- | --- |
| `DATABASE_URL` | Unix socket | Connection URL, for example `ecto://USER:PASSWORD@HOST/DATABASE`. Without it, Chironium connects through `/var/run/postgresql` as `DATABASE_USERNAME` to `DATABASE_NAME`. |
| `DATABASE_NAME` | `chironium` | Database to use over the Unix socket. Ignored when `DATABASE_URL` is set. |
| `DATABASE_USERNAME` | `chironium` | PostgreSQL user for the Unix socket. Ignored when `DATABASE_URL` is set. |
| `POOL_SIZE` | `10` | Database connections per node. |
| `ECTO_IPV6` | unset | Set to `true` to connect to the database over IPv6. |

### Email

Chironium sends sign-in links, invitations, and notifications through [Resend](https://resend.com).

| Variable | Default | Description |
| --- | --- | --- |
| `RESEND_API_KEY` | unset | Resend API key. Without it, no email is delivered and email sign-in is off. |
| `EMAIL_FROM_ADDRESS` | unset | Sender address, on a domain you have verified with Resend. Required whenever `RESEND_API_KEY` is set. |
| `EMAIL_FROM_NAME` | `Chironium` | Sender display name. |

### Optional

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `4000` | HTTP port inside the container. |
| `SOURCE_CODE_URL` | This repository | Where the "Source code" links point. If you deploy a modified version, the AGPL requires this to lead to your modified source. |
| `TERMS_URL`, `PRIVACY_URL` | unset | Your terms of service and privacy policy. The sign-in page links to them only when both are set. |
| `ALLOWED_APP_ORIGINS` | unset | Comma-separated origins trusted for redirects after sign-in. Only needed when the frontend is served from a different origin. |
| `DNS_CLUSTER_QUERY` | unset | DNS name that resolves to all nodes, to cluster several instances. |
| `POSTHOG_API_KEY` | unset | Enables [PostHog](https://posthog.com) analytics and error tracking. See [Analytics](#analytics). |
| `POSTHOG_HOST` | `https://eu.i.posthog.com` | PostHog ingestion host. |
| `DEMO_MODE` | unset | Set to `true` to run a public demo. Never set it on an instance with real data. Refuses to boot with email, Google or OpenID Connect set. See [Analytics](#analytics) for PostHog on a demo. The sign-in page offers only a "Try the demo" button, which creates a private organization with generated data, and an hourly job deletes demo organizations and users older than 24 hours. |

## Analytics

Chironium has no telemetry and sends no analytics unless you set `POSTHOG_API_KEY`. The only other services it contacts are the ones you configure: Resend for email, and Google or your OpenID Connect provider for sign-in. When you set the key:

- The browser reports page views and interactions, and identifies each signed-in practitioner by user ID, email address, and name.
- Autocapture and session recordings mask all on-screen text, element attributes, and form inputs, so patient data shown in the interface is never collected.
- The server reports unhandled errors with stack traces. Error messages can include record values, so treat your PostHog project as holding health data.

Use your own PostHog project, and review your data processing agreements before enabling it.

On a demo instance (`DEMO_MODE`), the browser runs PostHog in cookieless mode: it stores nothing in the browser, PostHog tells visitors apart by a hash of their IP address and browser that changes daily, and it doesn't identify users or record sessions. The server sends no error reports. Turn on cookieless tracking in the PostHog project's settings first, or PostHog drops every event. Use a separate project from your production instance, and mention PostHog in the demo's privacy policy.

## Operations

Run one-off tasks through the release binary inside the container:

```sh
docker exec chironium bin/migrate                                               # run migrations without restarting
docker exec chironium bin/chironium eval 'Chironium.Release.import_loinc("/data/Loinc_2.82")'
```

[Clinical terminologies](terminology.md) covers the terminology imports. `bin/seed` fills an organization with generated demo data; never run it against a database with real records.

## Appointment Scheduling

Scheduling is off for every organization until you switch it on, using the organization's slug from Settings:

```sh
docker exec chironium bin/chironium eval 'Chironium.Release.switch_scheduling("my-clinic", true)'
```

Pass `false` to switch it off again. The app then hides it, the booking page shows "not found" and no scheduling emails are sent, but its data stays. The public booking page is at `/book/<slug>`.

## Backups

All application state lives in the PostgreSQL database, one schema per organization, so a full `pg_dump` is a complete backup. Keep `.env` with it: without `SECRET_KEY_BASE` and `TOKEN_SIGNING_SECRET`, everyone is signed out after a restore. With the Compose setup:

```sh
docker compose exec -T postgres pg_dump -U chironium -Fc chironium > chironium.dump
```

To restore, stop the app and load the dump into an empty database:

```sh
docker compose stop app
docker compose exec -T postgres dropdb -U chironium chironium
docker compose exec -T postgres createdb -U chironium chironium
docker compose exec -T postgres pg_restore -U chironium -d chironium < chironium.dump
docker compose start app
```

Back up before every upgrade. Migrations run automatically and releases before 1.0 can change the data model, so to go back to an older version, restore the backup taken before the upgrade.

defmodule ChironiumWeb.SignInLive do
  @moduledoc """
  Custom sign-in LiveView with branded pink/black design.

  Features:
  - Sign-in with each configured method: Google, an OpenID Connect provider, and
    an emailed link when email is on.
  - A confirm step for emailed links (`:confirm`), so link scanners can't use them up.
  - Accessible UI with ARIA attributes.
  - Responsive mobile-first design.
  - Theme toggle (light/dark).
  - Language selector (en/es).
  - Development-only sign-in without an identity provider.
  - In demo mode, only a button that starts a demo (see docs/public-demo.md).
  """
  use ChironiumWeb, :live_view

  @supported_locales [
    {"en", "English"},
    {"es", "Español"}
  ]

  @dev_sign_in? Application.compile_env(:chironium, :dev_routes, false)

  @impl true
  def mount(_params, session, socket) do
    locale = session["locale"] || Gettext.get_locale(ChironiumWeb.Gettext)
    theme = "dark"

    {:ok,
     socket
     |> assign(:page_title, gettext("Sign In"))
     |> assign(:theme, theme)
     |> assign(:locale, locale)
     |> assign(:supported_locales, @supported_locales)
     |> assign(:show_language_menu, false)
     |> assign(:demo?, Chironium.Demo.enabled?())
     |> assign(:start_demo?, false)
     |> assign(:dev_sign_in?, @dev_sign_in?)
     |> assign(:providers, Application.get_env(:chironium, :sign_in_providers, []))
     |> assign(:email_sign_in?, Chironium.Notifications.email_enabled?())
     |> assign(:legal_urls, Application.get_env(:chironium, :legal_urls, []))
     |> assign(:source_code_url, Application.get_env(:chironium, :source_code_url))}
  end

  @impl true
  def handle_event("toggle_theme", _params, socket) do
    new_theme = if socket.assigns.theme == "dark", do: "light", else: "dark"
    {:noreply, assign(socket, :theme, new_theme)}
  end

  # Submits the form over HTTP only after `phx-disable-with` has disabled the button.
  def handle_event("start_demo", _params, socket) do
    {:noreply, assign(socket, :start_demo?, true)}
  end

  def handle_event("toggle_language_menu", _params, socket) do
    {:noreply, assign(socket, :show_language_menu, !socket.assigns.show_language_menu)}
  end

  def handle_event("close_language_menu", _params, socket) do
    {:noreply, assign(socket, :show_language_menu, false)}
  end

  def handle_event("set_locale", %{"locale" => locale}, socket) do
    Gettext.put_locale(ChironiumWeb.Gettext, locale)
    params = [locale: locale, theme: socket.assigns.theme]

    # The confirm page keeps its link token, or switching language would lose the link.
    path =
      if socket.assigns.live_action == :confirm,
        do: ~p"/sign-in/link?#{[{:token, socket.assigns.token} | params]}",
        else: ~p"/sign-in?#{params}"

    # A full page load, so the SetLocale plug saves the language for the app.
    {:noreply,
     socket
     |> assign(:locale, locale)
     |> assign(:show_language_menu, false)
     |> redirect(to: path)}
  end

  @impl true
  def handle_params(params, _uri, socket) do
    locale = params["locale"] || socket.assigns.locale
    theme = params["theme"] || socket.assigns.theme

    # Validate theme.
    theme =
      if theme in ["dark", "light"] do
        theme
      else
        socket.assigns.theme
      end

    socket =
      if locale in Enum.map(@supported_locales, fn {code, _} -> code end) do
        Gettext.put_locale(ChironiumWeb.Gettext, locale)
        assign(socket, locale: locale, theme: theme)
      else
        assign(socket, :theme, theme)
      end

    {:noreply, assign(socket, :token, params["token"])}
  end

  # ============================================================================
  # Template
  # ============================================================================

  @impl true
  def render(assigns) do
    ~H"""
    <div
      class="min-h-screen bg-auth-bg text-auth-fg flex flex-col antialiased transition-colors duration-200"
      data-auth-theme={@theme}
    >
      <.auth_header
        theme={@theme}
        locale={@locale}
        supported_locales={@supported_locales}
        show_language_menu={@show_language_menu}
        source_code_url={@source_code_url}
      />

      <main class="flex-1 flex items-center justify-center px-4 py-4 sm:py-6">
        <div class="w-full max-w-sm space-y-6">
          <.brand_badge />
          <.demo_heading :if={@demo?} />
          <.welcome_heading :if={!@demo?} />
          <.flash_message flash={@flash} />
          <.demo_start :if={@demo?} start_demo?={@start_demo?} />
          <.confirm_link :if={!@demo? && @live_action == :confirm} token={@token} />
          <div :if={!@demo? && @live_action != :confirm} class="space-y-6">
            <.oauth_buttons providers={@providers} />
            <.email_sign_in :if={@email_sign_in?} />
            <.dev_sign_in :if={@dev_sign_in?} />
          </div>
        </div>
      </main>

      <.auth_footer legal_urls={@legal_urls} />
    </div>
    """
  end

  # ============================================================================
  # Function Components
  # ============================================================================

  attr :theme, :string, required: true
  attr :locale, :string, required: true
  attr :supported_locales, :list, required: true
  attr :show_language_menu, :boolean, required: true
  attr :source_code_url, :string, default: nil

  defp auth_header(assigns) do
    ~H"""
    <header class="flex items-center justify-between px-4 sm:px-6 py-4">
      <div class="flex items-center gap-2 text-auth-primary">
        <svg class="size-6" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3z" />
        </svg>
        <span class="font-semibold uppercase tracking-wide text-sm" style="font-variant: small-caps">
          CHIRONIUM
        </span>
      </div>
      <div class="flex items-center gap-1">
        <a
          :if={@source_code_url}
          href={@source_code_url}
          target="_blank"
          rel="noreferrer"
          class="size-9 rounded-md flex items-center justify-center text-auth-muted hover:text-auth-fg hover:bg-auth-surface transition-all focus:outline-none focus-visible:ring-[3px] focus-visible:ring-auth-ring/50"
          aria-label={gettext("Source code")}
          data-testid="sign-in-source-code"
        >
          <.github_icon />
        </a>
        <%!-- Language selector --%>
        <div class="relative">
          <button
            type="button"
            phx-click="toggle_language_menu"
            class="size-9 rounded-md flex items-center justify-center text-auth-muted hover:text-auth-fg hover:bg-auth-surface transition-all focus:outline-none focus-visible:ring-[3px] focus-visible:ring-auth-ring/50"
            aria-label={gettext("Change language")}
            aria-expanded={@show_language_menu}
            aria-haspopup="true"
          >
            <.icon name="hero-globe-alt" class="size-4" />
          </button>
          <div
            :if={@show_language_menu}
            class="absolute right-0 top-full mt-1 w-32 rounded-md bg-auth-card border border-auth-border shadow-lg z-50 overflow-hidden"
            role="menu"
            phx-click-away="close_language_menu"
          >
            <button
              :for={{code, name} <- @supported_locales}
              type="button"
              phx-click="set_locale"
              phx-value-locale={code}
              role="menuitem"
              class={[
                "w-full px-3 py-2 text-left text-sm transition-colors",
                "hover:bg-auth-surface focus:bg-auth-surface focus:outline-none",
                @locale == code && "text-auth-primary font-medium",
                @locale != code && "text-auth-fg"
              ]}
            >
              {name}
            </button>
          </div>
        </div>
        <%!-- Theme toggle --%>
        <button
          type="button"
          phx-click="toggle_theme"
          class="size-9 rounded-md flex items-center justify-center text-auth-muted hover:text-auth-fg hover:bg-auth-surface transition-all focus:outline-none focus-visible:ring-[3px] focus-visible:ring-auth-ring/50"
          aria-label={
            if @theme == "dark",
              do: gettext("Switch to light mode"),
              else: gettext("Switch to dark mode")
          }
        >
          <.icon :if={@theme == "dark"} name="hero-sun" class="size-4" />
          <.icon :if={@theme == "light"} name="hero-moon" class="size-4" />
        </button>
      </div>
    </header>
    """
  end

  defp brand_badge(assigns) do
    ~H"""
    <div class="flex justify-center">
      <div class="relative">
        <div
          class="absolute inset-0 bg-auth-glow blur-xl rounded-full opacity-50"
          aria-hidden="true"
        >
        </div>
        <div class="relative size-14 sm:size-20 rounded-auth-xl bg-linear-to-br from-auth-primary to-pink-700 flex items-center justify-center shadow-sm ring-1 ring-auth-border">
          <.icon name="hero-lock-closed-solid" class="size-7 sm:size-10 text-auth-primary-fg" />
        </div>
      </div>
    </div>
    """
  end

  defp welcome_heading(assigns) do
    ~H"""
    <div class="text-center space-y-1">
      <h1 class="text-lg sm:text-xl font-medium tracking-tight" data-testid="sign-in-heading">
        {gettext("Welcome Back")}
      </h1>
      <p class="text-auth-muted text-sm">
        {gettext("Sign in to continue.")}
      </p>
    </div>
    """
  end

  defp demo_heading(assigns) do
    ~H"""
    <div class="text-center space-y-1">
      <h1 class="text-lg sm:text-xl font-medium tracking-tight" data-testid="sign-in-heading">
        {gettext("Try Chironium")}
      </h1>
      <p class="text-auth-muted text-sm">
        {gettext("Explore a private demo clinic with fake data. No account needed.")}
      </p>
    </div>
    """
  end

  attr :start_demo?, :boolean, required: true

  defp demo_start(assigns) do
    ~H"""
    <.form
      for={%{}}
      action={~p"/demo"}
      method="post"
      phx-submit={JS.push("start_demo") |> JS.add_class("demo-starting")}
      phx-trigger-action={@start_demo?}
      class="group space-y-2"
    >
      <%!--
        Seeding takes seconds and the native post shows no progress, so the button stays busy.
        The class is added in the browser: the native post leaves before LiveView patches the
        button, and a JS class survives later patches.
      --%>
      <button
        type="submit"
        disabled={@start_demo?}
        aria-busy={to_string(@start_demo?)}
        class={primary_button_class()}
        data-testid="sign-in-demo-button"
      >
        <span class="group-[.demo-starting]:hidden">{gettext("Try the demo")}</span>
        <span class="hidden items-center group-[.demo-starting]:inline-flex">
          <.icon name="hero-arrow-path" class="mr-2 size-4 motion-safe:animate-spin" />
          {gettext("Starting the demo...")}
        </span>
      </button>
      <p class="text-center text-auth-muted text-xs" role="status">
        <span class="group-[.demo-starting]:hidden">
          {gettext("Your demo is deleted after 24 hours.")}
        </span>
        <span class="hidden group-[.demo-starting]:inline">
          {gettext("Creating your demo clinic. This takes about 10 seconds.")}
        </span>
      </p>
    </.form>
    """
  end

  attr :flash, :map, required: true

  defp flash_message(assigns) do
    ~H"""
    <p
      :for={{kind, role} <- [info: "status", error: "alert"]}
      :if={Phoenix.Flash.get(@flash, kind)}
      role={role}
      class="rounded-md border border-auth-border bg-auth-surface px-3 py-2 text-center text-sm"
    >
      {Phoenix.Flash.get(@flash, kind)}
    </p>
    """
  end

  attr :providers, :list, required: true

  defp oauth_buttons(assigns) do
    ~H"""
    <div :if={@providers[:google] || @providers[:oidc]} class="space-y-2">
      <a
        :if={@providers[:google]}
        href={~p"/auth/user/google"}
        data-testid="sign-in-google-link"
        class={secondary_button_class()}
      >
        <.google_icon />
        <span>{gettext("Continue with Google")}</span>
      </a>
      <a
        :if={@providers[:oidc]}
        href={~p"/auth/user/oidc"}
        data-testid="sign-in-oidc-link"
        class={secondary_button_class()}
      >
        <.icon name="hero-key" class="size-4" />
        <span>
          {gettext("Continue with %{provider}", provider: @providers[:oidc][:display_name])}
        </span>
      </a>
    </div>
    """
  end

  defp email_sign_in(assigns) do
    ~H"""
    <.form
      for={%{}}
      action={~p"/auth/user/magic_link/request"}
      method="post"
      class="space-y-2"
      data-testid="sign-in-email-form"
    >
      <input
        type="email"
        name="user[email]"
        required
        autocomplete="email"
        placeholder={gettext("you@example.com")}
        aria-label={gettext("Email")}
        class={input_class()}
      />
      <button type="submit" class={primary_button_class()}>
        {gettext("Email me a sign-in link")}
      </button>
    </.form>
    """
  end

  attr :token, :string, default: nil

  defp confirm_link(assigns) do
    ~H"""
    <.form
      for={%{}}
      action={~p"/auth/user/magic_link"}
      method="post"
      class="space-y-2"
      data-testid="sign-in-link-form"
    >
      <input type="hidden" name="token" value={@token} />
      <button type="submit" class={primary_button_class()}>
        {gettext("Sign in")}
      </button>
    </.form>
    """
  end

  defp primary_button_class do
    [
      "w-full h-9 sm:h-10 rounded-md",
      "bg-auth-primary hover:bg-auth-primary-hover",
      "text-auth-primary-fg font-medium text-sm",
      "shadow-xs transition-all",
      "focus:outline-none focus-visible:ring-[3px] focus-visible:ring-auth-ring/50"
    ]
  end

  defp secondary_button_class do
    [
      "w-full h-9 sm:h-10 rounded-md",
      "bg-auth-card hover:bg-auth-surface",
      "text-auth-fg font-medium text-sm",
      "flex items-center justify-center gap-2",
      "border border-auth-border",
      "shadow-xs transition-all",
      "focus:outline-none focus-visible:border-auth-ring focus-visible:ring-[3px] focus-visible:ring-auth-ring/50"
    ]
  end

  defp input_class do
    [
      "w-full h-9 sm:h-10 rounded-md px-3",
      "bg-auth-card text-auth-fg text-sm",
      "border border-auth-border shadow-xs",
      "focus:outline-none focus-visible:border-auth-ring focus-visible:ring-[3px] focus-visible:ring-auth-ring/50"
    ]
  end

  # Inline Google SVG for brand compliance.
  defp google_icon(assigns) do
    ~H"""
    <svg class="size-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </svg>
    """
  end

  # GitHub's mark (Octicons `mark-github`).
  defp github_icon(assigns) do
    ~H"""
    <svg class="size-4" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
    """
  end

  defp dev_sign_in(assigns) do
    ~H"""
    <.form
      for={%{}}
      action="/dev/sign-in"
      method="post"
      class="space-y-2 border-t border-auth-border pt-6"
      data-testid="dev-sign-in-form"
    >
      <p class="text-center text-auth-muted text-xs">
        {gettext("Development only: sign in without an identity provider.")}
      </p>
      <input
        type="email"
        name="email"
        value="dev@example.com"
        required
        aria-label={gettext("Email")}
        class={input_class()}
      />
      <button
        type="submit"
        class={[
          "w-full h-9 sm:h-10 rounded-md",
          "bg-auth-surface hover:bg-auth-card",
          "text-auth-fg font-medium text-sm",
          "border border-dashed border-auth-border",
          "transition-all",
          "focus:outline-none focus-visible:border-auth-ring focus-visible:ring-[3px] focus-visible:ring-auth-ring/50"
        ]}
      >
        {gettext("Sign in as developer")}
      </button>
    </.form>
    """
  end

  attr :legal_urls, :list, required: true

  defp auth_footer(assigns) do
    ~H"""
    <footer class="px-4 sm:px-6 py-3 space-y-1 text-center text-auth-muted text-xs">
      <p :if={@legal_urls[:terms] && @legal_urls[:privacy]}>
        {gettext("By continuing, you agree to our")}
        <a
          href={@legal_urls[:terms]}
          class="text-auth-primary underline-offset-4 hover:underline focus:outline-none focus-visible:ring-1 focus-visible:ring-auth-ring rounded-sm"
        >
          {gettext("Terms of Service")}
        </a>
        {gettext("and")}
        <a
          href={@legal_urls[:privacy]}
          class="text-auth-primary underline-offset-4 hover:underline focus:outline-none focus-visible:ring-1 focus-visible:ring-auth-ring rounded-sm"
        >
          {gettext("Privacy Policy")}
        </a>
      </p>
    </footer>
    """
  end
end

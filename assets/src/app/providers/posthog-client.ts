import posthog from "posthog-js";

import { runtimeConfig } from "@/shared/utils/runtime-config";

// Invite codes are credentials, and invitees land on `/app?inviteCode=…` before the
// app strips it. Also matches the URL-encoded form inside return URLs.
const INVITE_CODE_PARAM = /(inviteCode(?:=|%3D))[^&#%\s]*/gi;
// Record IDs in paths, such as `/app/patients/<id>`, tie a view to one patient. Only
// path segments match, so bare IDs PostHog relies on (distinct_id, session) stay intact.
const PATH_RECORD_ID = /(\/|%2F)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

function maskUrls<T>(value: T): T {
  if (typeof value === "string") {
    return value.replace(INVITE_CODE_PARAM, "$1<MASKED>").replace(PATH_RECORD_ID, "$1:id") as T;
  }
  if (Array.isArray(value)) {
    return value.map(maskUrls) as T;
  }
  if (value && typeof value === "object" && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, maskUrls(entry)]),
    ) as T;
  }
  return value;
}

// Analytics stay off unless the deployment configures a PostHog project key.
if (runtimeConfig.posthogKey) {
  posthog.init(runtimeConfig.posthogKey, {
    // biome-ignore lint/style/useNamingConvention: PostHog API option names use snake_case.
    api_host: runtimeConfig.posthogHost ?? "https://eu.i.posthog.com",
    // Only create person profiles for identified users to minimize noise.
    // biome-ignore lint/style/useNamingConvention: PostHog API option names use snake_case.
    person_profiles: "identified_only",
    // The app navigates client-side, so a pageview only on full loads would miss most screens.
    // biome-ignore lint/style/useNamingConvention: PostHog API option names use snake_case.
    capture_pageview: "history_change",
    // On-screen text and attributes can contain patient data, so autocapture and
    // session recordings never collect them.
    // biome-ignore lint/style/useNamingConvention: PostHog API option names use snake_case.
    mask_all_text: true,
    // biome-ignore lint/style/useNamingConvention: PostHog API option names use snake_case.
    mask_all_element_attributes: true,
    // biome-ignore lint/style/useNamingConvention: PostHog API option names use snake_case.
    session_recording: {
      maskAllInputs: true,
      maskTextSelector: "*",
    },
    // The initial person info (`$initial_current_url`) rides on /flags requests, which skip
    // before_send, so PostHog must mask the code itself when it stores that URL.
    // biome-ignore lint/style/useNamingConvention: PostHog API option names use snake_case.
    mask_personal_data_properties: true,
    // biome-ignore lint/style/useNamingConvention: PostHog API option names use snake_case.
    custom_personal_data_properties: ["inviteCode"],
    // biome-ignore lint/style/useNamingConvention: PostHog API option names use snake_case.
    before_send: (event) => event && maskUrls(event),
    // The app uses no feature flags, and /flags requests carry the unmasked first URL,
    // which can name a patient. Remote config (web vitals, recordings) loads separately.
    // biome-ignore lint/style/useNamingConvention: PostHog API option names use snake_case.
    advanced_disable_feature_flags: true,
    // A public demo shows no consent banner, so it stores nothing in the browser and
    // never records sessions. The PostHog project must enable cookieless tracking.
    ...(runtimeConfig.demo && {
      // biome-ignore lint/style/useNamingConvention: PostHog API option names use snake_case.
      cookieless_mode: "always",
      // biome-ignore lint/style/useNamingConvention: PostHog API option names use snake_case.
      disable_session_recording: true,
    }),
  });
}

export { posthog };

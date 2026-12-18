import { expect, it, vi } from "vitest";

// before_send never sees /flags requests, which carry the stored first URL unmasked,
// so a patient link opened first would reach PostHog with the patient's ID. A file of
// its own gives this test a fresh PostHog that hasn't loaded anything yet.
it("sends no feature flag requests", async () => {
  const meta = document.createElement("meta");
  meta.name = "chironium:posthog-key";
  meta.content = "phc_test";
  document.head.append(meta);
  const fetchMock = vi.fn(async (_url: RequestInfo | URL) => new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  globalThis.history.replaceState(null, "", "/app/patients/0193f5c2-7a1b-7c3d-8e4f-123456789abc");

  const { posthog } = await import("@/app/providers/posthog-client");
  posthog.persistence?.set_initial_person_info();
  posthog.identify("user-1");
  posthog.reloadFeatureFlags();
  // Gives a /flags request time to go out.
  await new Promise((resolve) => setTimeout(resolve, 1000));

  const urls = fetchMock.mock.calls.map(([url]) => String(url));
  expect(urls.some((url) => url.includes("/flags"))).toBe(false);
});

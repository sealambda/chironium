import type { CaptureResult } from "posthog-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("posthog-js", () => ({ default: { init: vi.fn() } }));

describe("posthog client", () => {
  // The client reads its project key from the root layout's meta tag.
  beforeEach(() => {
    const meta = document.createElement("meta");
    meta.name = "chironium:posthog-key";
    meta.content = "phc_test";
    document.head.append(meta);
  });

  afterEach(() => {
    document.head.querySelector("meta[name='chironium:posthog-key']")?.remove();
    document.head.querySelector("meta[name='chironium:demo']")?.remove();
    vi.unstubAllGlobals();
  });

  it("masks invite codes in every captured URL before sending", async () => {
    const posthog = (await import("posthog-js")).default;
    await import("@/app/providers/posthog-client");

    const beforeSend = vi.mocked(posthog.init).mock.calls[0]?.[1]?.before_send;
    if (typeof beforeSend !== "function") {
      throw new Error("Expected a before_send hook.");
    }

    const code = "ABCDEFGH";
    const host = "https://chironium.test";
    const timestamp = new Date();
    // biome-ignore-start lint/style/useNamingConvention: PostHog property names.
    const event = {
      event: "$pageview",
      timestamp,
      properties: {
        $current_url: `${host}/app/patients?inviteCode=${code}&tab=1`,
        $referrer: `${host}/auth?returnTo=%2Fapp%3FinviteCode%3D${code}`,
      },
      $set_once: { $initial_current_url: `${host}/app?inviteCode=${code}` },
    } as unknown as CaptureResult;
    // biome-ignore-end lint/style/useNamingConvention: PostHog property names.

    const sent = beforeSend(event);

    expect(JSON.stringify(sent)).not.toContain(code);
    expect(sent?.properties.$current_url).toBe(`${host}/app/patients?inviteCode=<MASKED>&tab=1`);
    expect(sent?.timestamp).toBe(timestamp);
  });

  it("masks record IDs in URL paths but keeps PostHog's own IDs", async () => {
    vi.resetModules();
    const posthog = (await import("posthog-js")).default;
    await import("@/app/providers/posthog-client");

    const options = vi.mocked(posthog.init).mock.calls[0]?.[1];
    const beforeSend = options?.before_send;
    if (typeof beforeSend !== "function") {
      throw new Error("Expected a before_send hook.");
    }

    const patientId = "0193f5c2-7a1b-7c3d-8e4f-123456789abc";
    const sessionId = "0193f5c2-0000-7000-8000-000000000001";
    const host = "https://chironium.test";
    // biome-ignore-start lint/style/useNamingConvention: PostHog property names.
    const event = {
      event: "$pageview",
      properties: {
        $current_url: `${host}/app/patients/${patientId}?tab=history`,
        $pathname: `/app/patients/${patientId}`,
        $referrer: `${host}/auth?returnTo=%2Fapp%2Fpatients%2F${patientId}`,
        $session_id: sessionId,
      },
    } as unknown as CaptureResult;
    // biome-ignore-end lint/style/useNamingConvention: PostHog property names.

    const sent = beforeSend(event);

    expect(JSON.stringify(sent)).not.toContain(patientId);
    expect(sent?.properties.$pathname).toBe("/app/patients/:id");
    expect(sent?.properties.$session_id).toBe(sessionId);
    // biome-ignore lint/style/useNamingConvention: PostHog option name.
    expect(options).toMatchObject({ capture_pageview: "history_change" });
  });

  it("runs cookieless and without session recordings on a demo", async () => {
    vi.resetModules();
    const meta = document.createElement("meta");
    meta.name = "chironium:demo";
    meta.content = "true";
    document.head.append(meta);

    const posthog = (await import("posthog-js")).default;
    await import("@/app/providers/posthog-client");

    // biome-ignore-start lint/style/useNamingConvention: PostHog option names.
    expect(vi.mocked(posthog.init).mock.calls[0]?.[1]).toMatchObject({
      cookieless_mode: "always",
      disable_session_recording: true,
    });
    // biome-ignore-end lint/style/useNamingConvention: PostHog option names.
  });

  // posthog-js sends the stored initial URL as `person_properties` on every /flags
  // request, which skips before_send, so the real client must mask it when storing.
  it("keeps invite codes out of the stored initial person info", async () => {
    vi.resetModules();
    vi.doUnmock("posthog-js");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 200 })),
    );
    const code = "ABCDEFGH";
    globalThis.history.replaceState(null, "", `/app?inviteCode=${code}`);

    const { posthog } = await import("@/app/providers/posthog-client");
    // capture() calls this on the first $pageview.
    posthog.persistence?.set_initial_person_info();

    const initialProps = posthog.persistence?.get_initial_props() ?? {};
    expect(initialProps.$initial_current_url).toBeDefined();
    expect(JSON.stringify(initialProps)).not.toContain(code);
  });
});

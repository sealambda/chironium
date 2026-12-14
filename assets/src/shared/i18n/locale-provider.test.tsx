import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { LocaleProvider, useLocale } from "./locale-provider";

function SwitchToSpanish() {
  const { setLocale } = useLocale();
  return (
    <button type="button" onClick={() => setLocale("es")}>
      es
    </button>
  );
}

describe("LocaleProvider", () => {
  afterEach(cleanup);

  it("keeps the page's language tag in step with the locale", () => {
    render(
      <LocaleProvider>
        <SwitchToSpanish />
      </LocaleProvider>,
    );
    expect(document.documentElement.lang).toBe("en");

    fireEvent.click(screen.getByRole("button"));
    expect(document.documentElement.lang).toBe("es");
  });
});

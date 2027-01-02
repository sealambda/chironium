import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ContactButtonGroup } from "./contact-button-group";

function renderInstagramButton(instagram: string) {
  render(<ContactButtonGroup personName="Example" instagram={instagram} />);
  return screen.getByRole("button", { name: "Instagram Example" });
}

describe("Instagram contact button", () => {
  afterEach(cleanup);

  it.each([
    "demo.user_1",
    " @demo.user_1 ",
    "https://instagram.com/demo.user_1",
    "https://www.instagram.com/demo.user_1/?ref=share#profile",
  ])("opens the displayed profile on Instagram for %s", (value) => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const button = renderInstagramButton(value);

    expect(button).toHaveAttribute("title", "@demo.user_1");
    fireEvent.click(button);
    expect(open).toHaveBeenCalledExactlyOnceWith("https://www.instagram.com/demo.user_1", "_blank");
  });

  it.each([
    "https://notinstagram.com/demo",
    "https://instagram.com.example.org/demo",
    "https://instagram.com@example.org/demo",
    "https://user@instagram.com/demo",
    "https://[invalid/demo",
    "http://instagram.com/demo",
    "https://www.instagram.com:8443/demo",
    "https://www.instagram.com/p/demo",
    "https://www.instagram.com/",
    "demo?ref=share",
    "..",
    "a".repeat(31),
  ])("disables the button and hides the tooltip for %s", (value) => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const button = renderInstagramButton(value);

    expect(button).toBeDisabled();
    expect(button).not.toHaveAttribute("title");
    fireEvent.click(button);
    expect(open).not.toHaveBeenCalled();
  });
});

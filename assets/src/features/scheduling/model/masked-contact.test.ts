import { expect, it } from "vitest";

import { maskedContact } from "./masked-contact";

it("prefers the last four phone digits and falls back to a masked email", () => {
  const email = { system: "EMAIL", value: "alex@example.com" };
  expect(maskedContact([email, { system: "PHONE", value: "+34 123 45-67" }])).toBe("••• 4567");
  expect(maskedContact([email, { system: "PHONE", value: "1234" }])).toBe("a•••@example.com");
  expect(maskedContact(null)).toBeUndefined();
});

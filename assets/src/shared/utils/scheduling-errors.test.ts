import { expect, it } from "vitest";

import * as m from "@/paraglide/messages";
import { MutationError } from "@/shared/api/error-utils";

import { schedulingErrorMessage } from "./scheduling-errors";

it("explains known codes and never shows the server's own words", () => {
  expect(schedulingErrorMessage(new MutationError("raw", [], "taken"))).toBe(
    m.scheduling_error_taken(),
  );
  expect(schedulingErrorMessage(new MutationError("raw", [], "unheard_of"))).toBe(
    m.scheduling_error_generic(),
  );
  expect(schedulingErrorMessage(new Error("raw"))).toBe(m.scheduling_error_generic());
});

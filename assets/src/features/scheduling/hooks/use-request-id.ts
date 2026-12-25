import { useRef } from "react";

/**
 * The same choice always gets the same ID, so a retry or double click books only once.
 * A different choice gets a new one.
 */
export function useRequestId() {
  const last = useRef({ choice: "", id: "" });
  return (input: unknown): string => {
    const choice = JSON.stringify(input);
    if (last.current.choice !== choice) {
      last.current = { choice, id: crypto.randomUUID() };
    }
    return last.current.id;
  };
}

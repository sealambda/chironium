import { createFileRoute } from "@tanstack/react-router";
import { lazy } from "react";

// Lazy load the patients page for code splitting.
const PatientsPage = lazy(() =>
  import("@/features/patients/pages/persons-page").then((m) => ({
    default: m.PatientsPage,
  })),
);

/**
 * Patients route showing the list of patient cards.
 * Uses lazy loading for optimal bundle splitting.
 */
export const Route = createFileRoute("/_app/patients")({
  component: PatientsPage,
});

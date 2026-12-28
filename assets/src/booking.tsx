// Polyfill for modulepreload in older browsers, required for Vite backend integration.
import "vite/modulepreload-polyfill";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { BookingApp } from "@/booking/booking-app";
import { applyDocumentLocale } from "@/portal/portal-locale";
import { ThemeProvider } from "@/shared/theme/theme-provider";

import "@/styles/index.css";

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error('Root element with id "root" not found.');
}

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

// The page is served at `/book/<organization slug>`.
const organization = decodeURIComponent(window.location.pathname.split("/")[2] ?? "");

applyDocumentLocale();
// Like the patient portal: no analytics, no stores, no devtools.
createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider defaultTheme="system">
        <BookingApp
          organization={organization}
          address={rootElement.dataset.address}
          contact={rootElement.dataset.contact}
        />
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>,
);

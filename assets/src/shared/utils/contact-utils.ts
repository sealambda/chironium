/**
 * Shared utilities for building contact URLs (email, WhatsApp, Instagram).
 */

interface ContactPoint {
  system?: string | null;
  value?: string | null;
}

function sanitizePhoneDigits(value: string): string {
  return value.replaceAll(/\D/g, "");
}

export function getInstagramProfile(value: string) {
  let handle = value.trim().replace(/^@/, "");

  // Stored contacts can contain full URLs. Only reuse the handle when building the link.
  if (handle.includes("://")) {
    try {
      const url = new URL(handle);
      if (
        !["https://instagram.com", "https://www.instagram.com"].includes(url.origin) ||
        url.username ||
        url.password
      ) {
        return undefined;
      }
      handle = url.pathname;
    } catch {
      return undefined;
    }
  }

  // Match the form's handle restrictions and exclude dot-only path segments.
  handle = handle.replace(/^\/|\/$/g, "");
  if (!/^[a-zA-Z0-9._]{1,30}$/.test(handle) || /^\.+$/.test(handle)) {
    return undefined;
  }

  return { display: `@${handle}`, url: `https://www.instagram.com/${handle}` };
}

/**
 * Build mailto: URL for email.
 */
export function getEmailUrl(email: string): string {
  return `mailto:${encodeURIComponent(email)}`;
}

/**
 * Build WhatsApp deep link URL.
 */
export function getWhatsAppUrl(phone: string): string {
  const cleanPhone = sanitizePhoneDigits(phone);
  return `https://wa.me/${cleanPhone}`;
}

/**
 * The patient form uses the URL contact for Instagram.
 */
export function extractContactInfo(telecom: ContactPoint[] | undefined | null): {
  email?: string;
  phone?: string;
  instagram?: string;
} {
  if (!telecom) {
    return {};
  }

  const findBySystem = (system: string) =>
    telecom.find((t) => t.system === system)?.value ?? undefined;

  return {
    email: findBySystem("EMAIL"),
    phone: findBySystem("PHONE"),
    instagram: findBySystem("URL"),
  };
}

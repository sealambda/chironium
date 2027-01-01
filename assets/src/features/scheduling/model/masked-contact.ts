interface Contact {
  system?: string | null;
  value?: string | null;
}

/** Reveal only enough of a contact to distinguish patients with the same name. */
export function maskedContact(contacts?: readonly Contact[] | null): string | undefined {
  const phone = contacts?.find((item) => item.system === "PHONE")?.value?.replace(/\D/g, "");
  if (phone && phone.length > 4) {
    return `••• ${phone.slice(-4)}`;
  }
  const email = contacts?.find((item) => item.system === "EMAIL")?.value;
  const at = email?.lastIndexOf("@") ?? -1;
  return email && at > 0 ? `${email.slice(0, 1)}•••${email.slice(at)}` : undefined;
}

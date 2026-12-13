// lib/fhir/remote/pinnedCertWords.ts
// "Trust this server's certificate" (Kyle, Q35): the label, the warning period and the plain
// reasons a pinned certificate is refused. Its own module with no imports, so the admin panel and
// the server (http.ts, the routes) share one set of strings.

export const PIN_LABEL = "Trust this server's certificate";

/** The connection status warns this many days before the trusted certificate expires. */
export const PIN_EXPIRY_WARNING_DAYS = 14;

export const PIN_MESSAGES = {
  changed: "The server's certificate changed. Check it again.",
  wrongName: (address: string) =>
    `The server's certificate isn't made out to ${address}. Use the address the certificate was made for, or have a new certificate made for this one.`,
  expired: (day: string) => `The server's certificate expired on ${day}. Renew it on the OpenEMR server, then check it again.`,
  notYetValid: (day: string) => `The server's certificate is only valid from ${day}. Check the server's clock and certificate.`,
  /** The admin confirmed one certificate and the server now shows another. */
  changedSinceCheck: "The server's certificate changed since you checked it. Check it again.",
  bothChoices: "Use either your own certificate authority or a trusted server certificate, not both. Turn the other one off first.",
  httpsOnly: "Only an https address has a certificate to check.",
  badFingerprint: "Check the certificate first, then confirm it.",
} as const;

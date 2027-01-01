// packages/shared/src/org/index.ts
export * from "./types";
export * from "./privacySettings";
export * from "./placeholders";
export * from "./colors";
export * from "./legal";
export * from "./appLinks";
export * from "./workStyle";
export * from "./missionPhrases";

// The specialties an organization offers (org-modules Phase 4, D7; specialties plan T2 shape).
export * from "./specialtyFields";

/**
 * Put the organization name into a translated string: "Welcome to {org}".
 * Translations keep {org} standing alone, so no grammar depends on the name.
 */
export function withOrg(template: string, orgName: string): string {
  return template.split("{org}").join(orgName);
}

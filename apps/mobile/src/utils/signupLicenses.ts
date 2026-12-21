// apps/mobile/src/utils/signupLicenses.ts
//
// Doctor signup: licences are uploaded one by one after the account is made. A failed upload
// used to be dropped without a word, so the admin reviewed the account without it (edge
// audit API-15). This says which ones didn't arrive. Pure; tested in
// __tests__/signupLicenses.test.ts.

/** Alert title and text for the licences that didn't upload, or null when all did. */
export function licenseUploadFailureAlert(
  failedSpecialties: readonly string[],
): [title: string, message: string] | null {
  if (failedSpecialties.length === 0) return null;
  const list = failedSpecialties.join(', ');
  const which = failedSpecialties.length === 1 ? 'This medical license' : 'These medical licenses';
  return [
    "Some licenses didn't upload",
    `Your account was created. ${which} didn't upload: ${list}. ` +
      'Add it from Profile → Medical License once you can sign in, so the admin who reviews ' +
      'your account can see it.',
  ];
}

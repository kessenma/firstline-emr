// apps/mobile/src/utils/admin/accountCreated.ts
//
// What Create user says once the server has made the account (admin parity follow-up): the
// title and sentence, and the two answers. Both "Create Another" and "Done" start the form
// over, so the next visit to the section never opens on the last person's details. Pure.

export interface AccountCreatedInput {
  emailSent: boolean;
  /** "First Last" of the account just made. */
  name: string;
  email: string;
}

export interface AccountCreatedNotice {
  title: string;
  message: string;
  buttons: { text: string; onPress: () => void }[];
}

export function accountCreatedNotice(input: AccountCreatedInput, startOver: () => void): AccountCreatedNotice {
  const { emailSent, name, email } = input;
  return {
    title: emailSent ? 'Account created' : 'Account created, email not sent',
    message: emailSent
      ? `${name} has been created and a setup email was sent to ${email}.`
      : `${name} has been created, but the setup email to ${email} could not be sent. ` +
        'Send it again from Pending accounts below.',
    buttons: [
      { text: 'Create Another', onPress: startOver },
      { text: 'Done', onPress: startOver },
    ],
  };
}

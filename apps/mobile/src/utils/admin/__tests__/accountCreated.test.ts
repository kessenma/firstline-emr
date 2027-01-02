// Create user's notice after an account is made (admin parity follow-up): both answers start
// the form over, so Done no longer leaves the last person's details in the form.
import { accountCreatedNotice } from '../accountCreated';

describe('accountCreatedNotice', () => {
  it('says the setup email went out, and both answers clear the form', () => {
    const startOver = jest.fn();
    const notice = accountCreatedNotice({ emailSent: true, name: 'Noor Test', email: 'noor@example.test' }, startOver);
    expect(notice.title).toBe('Account created');
    expect(notice.message).toBe('Noor Test has been created and a setup email was sent to noor@example.test.');
    expect(notice.buttons.map(b => b.text)).toEqual(['Create Another', 'Done']);
    notice.buttons.find(b => b.text === 'Done')!.onPress();
    expect(startOver).toHaveBeenCalledTimes(1);
    notice.buttons.find(b => b.text === 'Create Another')!.onPress();
    expect(startOver).toHaveBeenCalledTimes(2);
  });

  it('points to Pending accounts when the email could not be sent', () => {
    const notice = accountCreatedNotice({ emailSent: false, name: 'Noor Test', email: 'noor@example.test' }, jest.fn());
    expect(notice.title).toBe('Account created, email not sent');
    expect(notice.message).toContain('Send it again from Pending accounts below.');
  });

  it('is what Create user shows after a create', () => {
    // Read as text: rendering the whole form needs every picker and the pending list.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const fs = require('fs');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const path = require('path');
    const view = fs.readFileSync(
      path.join(__dirname, '../../../components/admin/sections/createUser/CreateUserView.tsx'),
      'utf8',
    );
    expect(view).toContain('Alert.alert(notice.title, notice.message, notice.buttons);');
    expect(view).not.toContain("{ text: 'Done' }");
  });
});

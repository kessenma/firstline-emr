// utils/emails/forgot-password.ts
import { sendEmail } from './resend-config';
import { emailHtml } from './escape';
import { EMAIL_COLORS as C, emailBodyStyle, emailStyle, font } from './emailStyle';

const getEnvironmentLabel = () => {
    const env = process.env.NODE_ENV || 'production';
    switch (env) {
        case 'development':
            return 'Development Environment';
        case 'test':
            return 'Staging / Test Environment';
        case 'production':
        default:
            return '';
    }
};

/**
 * @param telegramAccount The Telegram account connected for notices, if any
 *   (e.g. "@amira"). Resetting a password doesn't disconnect it, so the email
 *   says which one it is, in case it isn't theirs.
 */
export const sendVerificationEmail = async (
    email: string | undefined,
    verificationCode: string,
    telegramAccount?: string | null,
) => {
    if (!email) {
        throw new Error('Email is required to send the verification email.');
    }

    try {
        const environmentLabel = getEnvironmentLabel();

        const subject = environmentLabel
            ? `[${environmentLabel}] Password Reset Verification Code`
            : 'Password Reset Verification Code';

        await sendEmail({
            to: email,
            subject,
            html: emailHtml`
        <div style="${emailBodyStyle()}">
          <h3 style="${emailStyle(font('heading'), 'margin: 0 0 12px')}">Password Reset Request</h3>
          <p style="${emailStyle('margin: 0 0 12px')}">You have requested to reset your password. Please use the following verification code:</p>
          <h2 style="${emailStyle(font('code'), `color: ${C.accent}`, 'margin: 16px 0')}">${verificationCode}</h2>
          <p style="${emailStyle('margin: 0 0 12px')}">This code will expire in 30 minutes. If you did not request this, please ignore this email.</p>
          ${telegramAccount ? emailHtml`<p style="${emailStyle('margin: 0 0 12px')}">Notices for this account are also sent to the Telegram account <strong>${telegramAccount}</strong>. If that isn't yours, disconnect it in your notification settings after signing in, or ask an admin.</p>` : ''}
          ${environmentLabel ? emailHtml`<p style="${emailStyle(font('fine'), `color: ${C.muted}`, 'margin: 0')}">This email was sent from the ${environmentLabel}.</p>` : ''}
        </div>
      `,
        });
        console.log("Verification email sent");
    } catch (error) {
        if (error instanceof Error) {
            console.error('Error sending verification email:', error.message);
        } else {
            console.error('Unexpected error:', error);
        }
        throw error;
    }
};


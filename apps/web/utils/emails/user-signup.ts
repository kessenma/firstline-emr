// utils/emails/user-signup.ts
import { sendEmail } from './resend-config';
import { BRAND_NAME } from '@firstline/shared/constants';
import { getOrgDisplayName } from '@/lib/org/profile';
import { emailHtml } from './escape';
import { EMAIL_COLORS as C, emailBodyStyle, emailStyle, font } from './emailStyle';

import { getServerBaseUrl, serverHostLabel } from '@/lib/org/serverUrl';
import { appInviteLink } from '@firstline/shared/org';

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

export const sendWelcomeEmail = async (email: string, firstName: string, lastName: string, accountType: string) => {
    try {
        const environmentLabel = getEnvironmentLabel();

        let greeting;
        if (accountType === 'Doctor-Pending') {
            greeting = `Hello Dr. ${lastName},`;
        } else {
            greeting = `Hello ${firstName},`;
        }

        // The organization's name (Organization Profile); the app stays BRAND_NAME.
        const orgName = await getOrgDisplayName();
        const base = getServerBaseUrl();
        // Opens the app connected to this server, or the download page (app invite links plan).
        const appPage = appInviteLink(base);
        const host = serverHostLabel(base);
        const subject = environmentLabel ? `[${environmentLabel}] Welcome to ${orgName}` : `Welcome to ${orgName}`;

        await sendEmail({
            to: email,
            subject,
            html: emailHtml`
        <div style="${emailBodyStyle(C.darkPage, C.textOnDark)}">
          <h3 style="${emailStyle(font('heading'), `color: ${C.accent}`, 'background-color: #ffffff', 'padding: 10px 20px', 'border-radius: 5px', 'margin: 0 0 16px')}">
            ${greeting}
          </h3>
          <p style="${emailStyle(`color: ${C.textOnDark}`)}">
            Thank you for signing up for ${orgName}!<br><br>
            We're excited to have you on board. Your account has been created successfully.<br><br>
            Your account is pending administrator approval. You will receive a notification once you've been authorized.
          </p>

          <div style="${emailStyle(`background-color: ${C.dark}`, 'padding: 15px', 'border-radius: 8px', 'margin: 20px 0', 'border: 1px solid #333')}">
            <h4 style="${emailStyle(font('subheading'), `color: ${C.accentOnDark}`, 'margin: 0 0 8px')}">Download the Mobile App:</h4>
            <p style="${emailStyle(font('small'), `color: ${C.mutedOnDark}`, 'margin: 0 0 8px')}">
              <strong>To get started:</strong>
            </p>
            <ol style="${emailStyle(font('small'), `color: ${C.mutedOnDark}`, 'margin: 0', 'padding-left: 20px')}">
              <li>On your phone, open <a href="${appPage}" style="${emailStyle(`color: ${C.accentOnDark}`)}">this link</a>. It opens the ${BRAND_NAME} app connected to ${orgName}, or shows how to get the app.</li>
              <li>Or type <strong>${host}</strong> in the app</li>
              <li>For Android, please reach out to an admin for the latest apk file</li>
            </ol>
          </div>

          <p style="${emailStyle(`color: ${C.textOnDark}`)}">
            <strong>Best regards,</strong><br>
            <strong>The ${orgName} Team</strong>
          </p>
          ${environmentLabel ? emailHtml`<p style="${emailStyle(font('fine'), `color: ${C.mutedOnDark}`)}">This email was sent from the ${environmentLabel}.</p>` : ''}
        </div>
      `,
        });
        console.log("Welcome email sent");
    } catch (error) {
        console.error('Error sending welcome email:', error);
        throw error;
    }
};

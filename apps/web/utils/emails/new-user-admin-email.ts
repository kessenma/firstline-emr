// utils/emails/new-user-admin-email.ts
import { accountTypeWord } from "@firstline/shared/patient";
import { sendEmail } from './resend-config';
import { BRAND_NAME } from '@firstline/shared/constants';
import { getServerBaseUrl, serverHostLabel } from '@/lib/org/serverUrl';
import { appInviteLink } from '@firstline/shared/org';
import { getOrgDisplayName } from '@/lib/org/profile';
import { emailHtml } from './escape';
import { EMAIL_COLORS as C, emailBodyStyle, emailStyle, font } from './emailStyle';
import { isClinician } from "@firstline/shared/user";

// This server's own address (not the product site): links must come back here.
const SITE_URL = getServerBaseUrl();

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

interface NewUserEmailData {
    email: string;
    firstName: string;
    lastName: string;
    confirmationToken: string;
    accountType: string;
    verificationCode: string;
    adminSender?: {
        firstName: string;
        lastName: string;
        email: string;
    };
}

export const sendNewUserEmail = async ({
    email,
    firstName,
    lastName,
    confirmationToken,
    accountType,
    verificationCode,
    adminSender
}: NewUserEmailData) => {
    try {
        const environmentLabel = getEnvironmentLabel();

        let greeting;
        if (isClinician(accountType)) {
            greeting = `Hello Dr. ${lastName},`;
        } else {
            greeting = `Hello ${firstName},`;
        }

        const senderInfo = adminSender
            ? `This account was created by ${adminSender.firstName} ${adminSender.lastName} (${adminSender.email}) from the admin dashboard.`
            : 'This account was created by an administrator.';

        // The organization's name (Organization Profile); the app stays BRAND_NAME.
        const orgName = await getOrgDisplayName();
        const subject = environmentLabel ? `[${environmentLabel}] Welcome to ${orgName} - Complete Your Account Setup` : `Welcome to ${orgName} - Complete Your Account Setup`;
        const verifyUrl = process.env.NODE_ENV === 'production'
            ? `${SITE_URL}/admin-signup/verify?email=${encodeURIComponent(email)}`
            : `http://localhost:3000/admin-signup/verify?email=${encodeURIComponent(email)}`;

        await sendEmail({
            to: email,
            subject,
            html: emailHtml`
        <div style="${emailBodyStyle()}">
          <h3 style="${emailStyle(font('heading'), `color: ${C.accent}`, 'margin: 0 0 16px')}">
            ${greeting}
          </h3>
          <p style="${emailStyle('margin: 0 0 12px')}">
            Welcome to ${orgName}! Your ${accountTypeWord(accountType)} account has been created.
          </p>
          <p style="${emailStyle(font('small'), 'margin: 0 0 12px')}">
            ${senderInfo}
          </p>
          <div style="${emailStyle(`background-color: ${C.dark}`, 'padding: 15px', 'border-radius: 5px', 'margin: 20px 0')}">
            <h4 style="${emailStyle(font('subheading'), `color: ${C.accentOnDark}`, 'margin: 0 0 8px')}">Your Account Details:</h4>
            <p style="${emailStyle(`color: ${C.textOnDark}`, 'margin: 0 0 4px')}"><strong style="${emailStyle(`color: ${C.accentOnDark}`)}">Email:</strong> ${email}</p>
            <p style="${emailStyle(`color: ${C.textOnDark}`, 'margin: 0')}"><strong style="${emailStyle(`color: ${C.accentOnDark}`)}">Account Type:</strong> ${accountTypeWord(accountType)}</p>
          </div>
          <div style="${emailStyle(`background-color: ${C.accentTint}`, 'padding: 15px', 'border-radius: 5px', 'margin: 20px 0', `border: 2px solid ${C.accent}`)}">
            <h4 style="${emailStyle(font('subheading'), `color: ${C.accent}`, 'margin: 0 0 8px')}">Security Verification Code:</h4>
            <p style="${emailStyle(font('code'), `color: ${C.accent}`, 'text-align: center', 'margin: 10px 0', `border: 2px dashed ${C.accent}`, 'padding: 10px', 'border-radius: 5px')}">${verificationCode}</p>
            <p style="${emailStyle(font('small'), 'margin: 0')}">
                <strong style="${emailStyle(`color: ${C.accent}`)}">This verification code expires in 24 hours.</strong>
            </p>
          </div>
          <p style="${emailStyle('margin: 0 0 12px')}">
            <strong>Next Steps:</strong> Click the button below and enter your verification code to complete your account setup.
          </p>
          <div style="${emailStyle('text-align: center', 'margin: 30px 0')}">
            <a href="${verifyUrl}" style="${emailStyle(font('body'), `background-color: ${C.accent}`, `color: ${C.onAccent}`, 'padding: 12px 30px', 'text-decoration: none', 'border-radius: 5px', 'font-weight: 600', 'display: inline-block', 'border: none', 'cursor: pointer')}" target="_blank" rel="noopener noreferrer">
              Verify & Complete Setup
            </a>
          </div>
          <p style="${emailStyle(font('small'), `color: ${C.muted}`, 'text-align: center', 'margin: 0 0 12px')}">
            If the button above doesn't work, copy and paste this link into your browser:<br>
            <a href="${verifyUrl}" style="${emailStyle(`color: ${C.accent}`, 'word-break: break-all')}">${verifyUrl}</a>
          </p>

          <div style="${emailStyle(`background-color: ${C.dark}`, 'padding: 15px', 'border-radius: 8px', 'margin: 20px 0', 'border: 1px solid #333')}">
            <h4 style="${emailStyle(font('subheading'), `color: ${C.accentOnDark}`, 'margin: 0 0 8px')}">Download the Mobile App (Beta)</h4>
            <p style="${emailStyle(font('small'), `color: ${C.mutedOnDark}`, 'margin: 0 0 8px')}">
              The ${BRAND_NAME} mobile app is currently in beta testing via Apple TestFlight.
            </p>
            <ol style="${emailStyle(font('small'), `color: ${C.mutedOnDark}`, 'margin: 0 0 8px', 'padding-left: 20px')}">
              <li>Install <a href="https://apps.apple.com/us/app/testflight/id899247664" style="${emailStyle(`color: ${C.accentOnDark}`)}">TestFlight</a> from the App Store</li>
              <li>Open <a href="https://testflight.apple.com/join/Arz6Fn8F" style="${emailStyle(`color: ${C.accentOnDark}`)}">this TestFlight invite link</a> to join the beta</li>
              <li>Install the ${BRAND_NAME} app from TestFlight</li>
              <li>On your phone, open <a href="${appInviteLink(SITE_URL)}" style="${emailStyle(`color: ${C.accentOnDark}`)}">this link</a> to connect the app, or type <strong>${serverHostLabel(SITE_URL)}</strong> in the app</li>
            </ol>
            <p style="${emailStyle(font('fine'), `color: ${C.mutedOnDark}`, 'margin: 0')}">
              Android version coming soon. iOS only for now.
            </p>
          </div>

          <p style="${emailStyle(font('small'), `color: ${C.warning}`, 'margin: 0 0 12px')}">
            If you have any questions or need assistance, please contact your administrator or our support team.
          </p>
          <hr style="${emailStyle('border: none', 'border-top: 1px solid #333', 'margin: 20px 0')}">
          <p style="${emailStyle(font('fine'), `color: ${C.muted}`, 'margin: 0')}">
            This email was sent from ${BRAND_NAME}. Please do not reply to this email.
          </p>
        </div>
      `
        });

        console.log("New user welcome email sent");
    } catch (error) {
        console.error('Error sending new user email:', error);
        throw error;
    }
};

// utils/emails/resend-config.ts
import { Resend } from 'resend';
import { randomUUID } from 'crypto';
import { BRAND_NAME, BRAND_DOMAIN } from '@firstline/shared/constants';
import { isDemo } from '@/lib/demo/config';
import type { EmailHtml } from './escape';

let _resend: Resend | null = null;
const getResend = () => {
    if (!_resend) {
        _resend = new Resend(process.env.RESEND_API_KEY);
    }
    return _resend;
};

// The sending domain must have SPF/DKIM configured in Resend before this is
// switched, or outbound mail silently fails rather than erroring.
const FROM_ADDRESS =
    process.env.EMAIL_FROM_ADDRESS ?? `${BRAND_NAME} <noreply@alert.${BRAND_DOMAIN}>`;

export interface EmailParams {
    to: string;
    subject: string;
    /** The body. Build it with `emailHtml` (./escape), which escapes every value placed in it. */
    html: EmailHtml | string;
}

export const sendEmail = async ({ to, subject, html }: EmailParams) => {
    // A demo server sends no email (docs/features/demo-mode-plan.md, D5). It
    // reports success, so the action that asked for the email carries on.
    if (await isDemo()) {
        console.log('[demo] Email not sent: this server is a demo.');
        return { id: `demo-${randomUUID()}` };
    }

    const { data, error } = await getResend().emails.send({
        from: FROM_ADDRESS,
        to: [to],
        subject,
        html: String(html),
    });

    if (error) {
        console.error(`Error sending email to ${to}:`, error);
        throw new Error(`Failed to send email: ${error.message}`);
    }

    console.log(`Email sent successfully to ${to}`, data);
    return data;
};

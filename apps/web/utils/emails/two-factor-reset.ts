// utils/emails/two-factor-reset.ts
// Tells a person that an administrator reset their two-factor sign-in, so a
// reset they didn't ask for doesn't go unnoticed. The temporary code is never
// in the email: the administrator gives it to the person directly.
import { sendEmail } from "./resend-config";
import { emailHtml } from "./escape";
import { emailBodyStyle, emailStyle, font } from "./emailStyle";
import { getOrgDisplayName } from "@/lib/org/profile";

export async function sendTwoFactorResetEmail(email: string): Promise<void> {
  // No mail service on this server: nothing to send.
  if (!process.env.RESEND_API_KEY) return;
  const org = await getOrgDisplayName();
  await sendEmail({
    to: email,
    subject: "Your two-factor sign-in was reset",
    html: emailHtml`
      <div style="${emailBodyStyle()}">
        <h3 style="${emailStyle(font("heading"), "margin: 0 0 12px")}">Your two-factor sign-in was reset</h3>
        <p style="${emailStyle("margin: 0 0 12px")}">An administrator at ${org} reset the two-factor sign-in on your account. Your old authenticator app and passkeys no longer work, and you were signed out everywhere.</p>
        <p style="${emailStyle("margin: 0 0 12px")}">The administrator gives you a temporary code. Sign in with your password and that code, then set up your authenticator again.</p>
        <p style="${emailStyle("margin: 0")}">If you didn't ask for this, tell your administrator straight away.</p>
      </div>
    `,
  });
}

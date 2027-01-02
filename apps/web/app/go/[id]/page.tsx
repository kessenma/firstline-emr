// apps/web/app/go/[id]/page.tsx
// Where the button under a Telegram notice leads. The id is an outbox row, so
// no patient or record id ever appears in a Telegram message. After sign-in
// (proxy.ts sends signed-out visitors to the login page and back), this marks
// the notification read and redirects to where it points.
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { notificationDeliveries } from "@/db/schema";
import { verifySession } from "@/lib/dal";
import { markNotificationAsRead } from "@/lib/notification-helpers";
import { publicBaseUrl } from "@/lib/delivery/staffBot";
import { appLink, isPhone } from "@/lib/staff-bot/openInApp";
import { requestI18n } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Only paths inside this app. */
function safePath(path: string | null | undefined): string {
  if (!path || !path.startsWith("/") || path.startsWith("//") || path.includes("\\")) {
    return "/notifications";
  }
  return path;
}

function Message({ text }: { text: string }) {
  return (
    <main className="mx-auto max-w-md p-8 text-center space-y-4">
      <p>{text}</p>
      <Link href="/home" className="underline">
        Go to the home page
      </Link>
    </main>
  );
}

/**
 * On a phone with no browser session: open the app (which is signed in
 * already) or sign in here. A tap, not an automatic redirect: in-app browsers
 * like Telegram's handle redirects to app links unreliably. Shows nothing
 * about the notice itself.
 */
function OpenInApp({ id }: { id: string }) {
  return (
    <main className="mx-auto flex max-w-sm flex-col gap-4 p-8 text-center">
      <p>Open this notice in the app, or sign in here.</p>
      <a
        href={appLink(id, publicBaseUrl())}
        className="rounded-md bg-primary px-4 py-3 font-medium text-primary-foreground"
      >
        Open in app
      </a>
      <Link href={`/go/${id}?web=1`} className="rounded-md border px-4 py-3">
        Continue in browser
      </Link>
      <p className="text-xs text-muted-foreground">
        If nothing happens, update the app, or continue in the browser.
      </p>
    </main>
  );
}

export default async function GoPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ web?: string }>;
}) {
  await requestI18n(); // the page's text waits for the request's language
  const { id } = await props.params;
  if (!UUID.test(id)) return <Message text="This link isn't valid." />;

  const session = await verifySession({ noRedirect: true });
  if (!session) {
    const { web } = await props.searchParams;
    if (web !== "1" && isPhone((await headers()).get("user-agent"))) {
      return <OpenInApp id={id} />;
    }
    redirect(`/auth/login?next=/go/${id}`);
  }

  const [delivery] = await db
    .select({
      userId: notificationDeliveries.userId,
      notificationId: notificationDeliveries.notificationId,
      targetPath: notificationDeliveries.targetPath,
    })
    .from(notificationDeliveries)
    .where(eq(notificationDeliveries.id, id))
    .limit(1);

  if (!delivery) {
    return <Message text="This link has expired. Notices stay linkable for 30 days." />;
  }
  if (delivery.userId !== session.userId) {
    return <Message text="This link was sent to a different account. Sign in as that person to open it." />;
  }

  if (delivery.notificationId) {
    // Also lowers the unread count. Already read, or since deleted: fine.
    await markNotificationAsRead(delivery.notificationId, session.userId).catch(() => {});
  }

  redirect(safePath(delivery.targetPath));
}

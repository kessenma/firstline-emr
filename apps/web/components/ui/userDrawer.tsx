// apps/web/components/ui/userDrawer.tsx
"use client";

import { accountTypeWord } from "@firstline/shared/patient";
import { Dispatch, SetStateAction, useEffect, useState } from "react";
import { signOut, useSession } from "next-auth/react";
import { clearCallDirectoryCache } from "@/stores/useCallDirectoryStore";
import {
  LogOut,
  Settings,
  ClipboardList,
  Grid3X3,
  Bell,
  MessageCircle,
  Home,
  RefreshCw,
  Lock,
  Unlock,
  CalendarClock,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button, IconButton } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { Card, CardContent } from "@/components/ui/card";
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from "@/components/ui/accordion";
import { Label } from "@radix-ui/react-label";
import { RoleChip } from "@/components/ui/RoleChip";
import { SURGERY_MODULE, useModule } from "@/components/modules/useModule";
import { getRoleCssVar } from "@firstline/shared/theme";
import { useGlobalContext } from "../globalContext/GlobalContext";
import { ConfirmModal } from "@/components/ui/modal";
import { useDemo } from "@/components/demo/useDemo";
import { LEAVE_DEMO_TEXT, leaveWebDemo } from "@/components/demo/leaveDemo";

interface UserDrawerProps {
  isOpen: boolean;
  setIsOpen: Dispatch<SetStateAction<boolean>>;
  user: {
    name?: string | null;
    email?: string | null;
    googleEmail?: string | null;
    accountType?: string | null;
    languages?: string[] | null;
    countries?: string[] | null;
    image?: string | null;
    firstName?: string;
    lastName?: string;
    isAdmin?: boolean;
  };
}

export function UserDrawer({ isOpen, setIsOpen, user }: UserDrawerProps) {
  const router = useRouter();
  const { isBottomMenuLocked, toggleBottomMenuLock } = useGlobalContext();
  const { update } = useSession();
  const [isRefreshing, setIsRefreshing] = useState(false);
  // On a demo server, sign-out is "Leave the demo": this browser's own copy is let go too.
  const demo = useDemo();
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // My cases and the Theatre list are the surgery module's (org-modules seam).
  const surgeryOn = useModule(SURGERY_MODULE);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  // The What's new row's dot, asked each time the menu opens (GET /api/whats-new), so it is gone
  // after the page was read. No answer: no dot.
  const [whatsNewDot, setWhatsNewDot] = useState(false);
  useEffect(() => {
    if (!isOpen) return;
    let live = true;
    fetch("/api/whats-new", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { dot?: unknown } | null) => {
        if (live) setWhatsNewDot(body?.dot === true);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [isOpen]);

  const handleLeaveDemo = async () => {
    setLeaving(true);
    setLeaveError(null);
    clearCallDirectoryCache();
    const result = await leaveWebDemo({ signOut });
    if (!result.ok) {
      setLeaveError(result.error);
      setLeaving(false);
    }
  };

  // Icon color using brand primary colors for better contrast
  const iconColorStyle = user.accountType
    ? { color: getRoleCssVar(user.accountType) }
    : undefined;

  const handleRefreshSession = async () => {
    setIsRefreshing(true);
    try {
      await update();
    } catch (error) {
      console.error("Error refreshing session:", error);
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleItemClick = (href: string) => {
    setIsOpen(false);
    router.push(href);
  };

  const menuItems = [
    { href: "/home", icon: Home, label: "Home" },
    { href: "/patient-dashboard", icon: Grid3X3, label: "Patient Dashboard" },
    ...(surgeryOn
      ? [
          { href: "/my-cases", icon: CalendarClock, label: "My cases" },
          { href: "/theatre-list", icon: CalendarClock, label: "Theatre list" },
        ]
      : []),
    { href: "/my-profile", icon: Settings, label: "My Profile" },
    ...(user.isAdmin
      ? [{ href: "/admin", icon: ClipboardList, label: "Admin Dashboard" }]
      : []),
    { href: "/notifications", icon: Bell, label: "Notifications" },
    { href: "/messages", icon: MessageCircle, label: "Messages" },
  ];

  const formatName = (firstName: string = "", lastName: string = "") => {
    const fullName = `${firstName} ${lastName}`.trim();
    if (fullName.length <= 20) return fullName;
    return (
      <>
        {firstName}
        {lastName && (
          <>
            <wbr />-<br />
            {lastName}
          </>
        )}
      </>
    );
  };

  return (
    <div>
      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetContent className="sm:max-w-md bg-card text-card-foreground border-border">
          <SheetTitle className="sr-only">User Menu</SheetTitle>
          <SheetDescription className="sr-only">
            Access your profile, settings, and other actions
          </SheetDescription>
          <ScrollArea className="h-full pr-4">
            <Card className="w-full max-w-3xl mx-auto text-foreground border border-border shadow-lg bg-accent/10">
              <CardContent className="p-4">
                <div className="flex items-center space-x-4 mb-4">
                  <Avatar
                    user={user}
                    className="w-12 h-12 ring-2 ring-accent"
                  />
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <RoleChip accountType={user.accountType} />
                      <IconButton
                        label="Refresh session data"
                        icon={<RefreshCw className={isRefreshing ? "animate-spin" : ""} />}
                        size="icon-sm"
                        onClick={handleRefreshSession}
                        disabled={isRefreshing}
                      />
                    </div>
                    <p className="text-xs text-foreground truncate">
                      {formatName(user.firstName, user.lastName)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {user.email}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {user.googleEmail}
                    </p>
                  </div>
                </div>
                <Accordion type="single" collapsible className="w-full pb-2">
                  <AccordionItem value="languages">
                    <AccordionTrigger className="text-foreground hover:text-foreground">
                      Languages
                    </AccordionTrigger>
                    <AccordionContent>
                      <div className="flex flex-wrap gap-2">
                        {user.languages && user.languages.length > 0 ? (
                          user.languages.map((language, index) => (
                            <span
                              key={index}
                              className="bg-muted text-muted-foreground border border-border px-2 py-1 rounded-full text-xs"
                            >
                              {language}
                            </span>
                          ))
                        ) : (
                          <p className="text-xs text-muted-foreground italic">
                            No languages set. Update your profile to add
                            languages.
                          </p>
                        )}
                      </div>
                    </AccordionContent>
                  </AccordionItem>
                  <AccordionItem value="countries">
                    <AccordionTrigger className="text-foreground hover:text-foreground">
                      Countries
                    </AccordionTrigger>
                    <AccordionContent>
                      <div className="flex flex-wrap gap-2">
                        {user.countries && user.countries.length > 0 ? (
                          user.countries.map((country, index) => (
                            <span
                              key={index}
                              className="bg-muted text-muted-foreground border border-border px-2 py-1 rounded-full text-xs"
                            >
                              {country}
                            </span>
                          ))
                        ) : (
                          <p className="text-xs text-muted-foreground italic">
                            No countries set. Update your profile to add
                            countries.
                          </p>
                        )}
                      </div>
                    </AccordionContent>
                  </AccordionItem>
                </Accordion>
              </CardContent>
            </Card>

            <nav className="space-y-2 mb-4 mt-4">
              {menuItems.map((item) => (
                <Button
                  key={item.href}
                  onClick={() => handleItemClick(item.href)}
                  className="w-full justify-start"
                  intent="outline"
                >
                  <item.icon
                    className="shrink-0"
                    style={iconColorStyle}
                  />
                  <span className="grow text-center">{item.label}</span>
                </Button>
              ))}
              {/* What's new (whats-new-in-the-apps.md W6): a dot while a line for this person is unread. */}
              <Button
                onClick={() => handleItemClick("/whats-new")}
                className="w-full justify-start"
                intent="outline"
                data-testid="whats-new-row"
              >
                <Sparkles className="shrink-0" style={iconColorStyle} />
                <span className="grow text-center">{"What's new"}</span>
                {whatsNewDot && (
                  <span className="flex shrink-0 items-center" data-testid="whats-new-dot">
                    <span aria-hidden className="size-2.5 rounded-full bg-primary" />
                    <span className="sr-only">New lines to read</span>
                  </span>
                )}
              </Button>
            </nav>

            <div className="mb-4 space-y-1">
              <Button
                onClick={toggleBottomMenuLock}
                className="w-full justify-start"
                intent="outline"
              >
                {isBottomMenuLocked ? (
                  <Lock className="shrink-0" style={iconColorStyle} />
                ) : (
                  <Unlock className="shrink-0" style={iconColorStyle} />
                )}
                <span className="grow text-center">
                  {isBottomMenuLocked ? "Unlock Menu" : "Lock Menu"}
                </span>
              </Button>
              <p className="text-caption text-muted-foreground text-center px-2">
                {isBottomMenuLocked
                  ? "Menu is locked and will always be visible"
                  : "Menu will hide when scrolling down"}
              </p>
            </div>

            {demo ? (
              <>
                <Button
                  intent="outline"
                  className="w-full justify-start"
                  disabled={leaving}
                  onClick={() => setConfirmLeave(true)}
                  data-testid="leave-demo"
                >
                  <LogOut />
                  {LEAVE_DEMO_TEXT.action}
                </Button>
                {leaveError && (
                  <p role="alert" className="mt-2 text-xs text-destructive">
                    {leaveError}
                  </p>
                )}
                <ConfirmModal
                  isOpen={confirmLeave}
                  onClose={() => setConfirmLeave(false)}
                  title={LEAVE_DEMO_TEXT.title}
                  message={LEAVE_DEMO_TEXT.message}
                  confirmText={LEAVE_DEMO_TEXT.action}
                  cancelText={LEAVE_DEMO_TEXT.cancel}
                  confirmIntent="destructive"
                  onConfirm={() => void handleLeaveDemo()}
                />
              </>
            ) : (
              <Button
                intent="outline"
                className="w-full justify-start"
                onClick={async () => {
                  // This browser's call directory cache is the signed-in person's: empty it first.
                  clearCallDirectoryCache();
                  await signOut({ callbackUrl: "/auth/login" });
                }}
              >
                <LogOut />
                Sign Out
              </Button>
            )}

            {/* Footer Link */}
            <div className="mt-12 text-center">
              <Link
                href="/new-patient"
                className="text-xs text-muted-foreground hover:text-primary transition-colors"
                onClick={() => handleItemClick("/new-patient")}
              >
                New Patient
              </Link>
            </div>
          </ScrollArea>
        </SheetContent>
      </Sheet>
    </div>
  );
}

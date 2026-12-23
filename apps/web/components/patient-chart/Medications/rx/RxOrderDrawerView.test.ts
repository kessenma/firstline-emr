// Render check for the prescription share drawer (no browser): readable values on the cards and
// the date of birth on the stored day. The drawer, scroll area and chart context are replaced
// with plain stand-ins so the markup renders on the server.
import { describe, expect, mock, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const patientInfo = {
  patientName: "Test Patient",
  // UTC midnight, as `new Date(apiValue)` gives: shown in New York this used to read 2/10/1974.
  dob: new Date("1974-02-11T00:00:00.000Z"),
  phone: { countryCode: "+962", phoneNumber: "790000000" },
  language: "Arabic",
  country: "Jordan",
  city: "Zarqa",
  telegramChatId: null,
};

const Pass = ({ children }: { children?: React.ReactNode }) =>
  React.createElement("div", null, children);

mock.module("@/components/ui/drawer", () => ({
  Drawer: Pass,
  DrawerContent: Pass,
  DrawerHeader: ({ children, className }: { children?: React.ReactNode; className?: string }) =>
    React.createElement("header", { className }, children),
}));
mock.module("@/components/ui/scroll-area", () => ({ ScrollArea: Pass }));
mock.module("@/components/patient-chart/PatientViewModelContext", () => ({
  usePatientDashboard: () => ({ patientInfo, refreshMedications: () => {} }),
}));
// The mock lasts for the whole run: keep every export the module has, so later files that
// import a view model using useToast still load.
const toastStandIn = { toast: null, setToast: () => {}, api: {} };
mock.module("@/components/hooks/useToast", () => ({
  ToastComponent: () => null,
  ToastContext: React.createContext(toastStandIn),
  useToast: () => toastStandIn,
  useToastState: () => toastStandIn,
}));
mock.module("@/components/ui/toast", () => ({ ToastProvider: Pass }));
mock.module("./CancelPrescriptionDialog", () => ({ default: () => null }));
mock.module("./RxOrderDrawerViewModel", () => ({
  useRxOrderDrawerViewModel: () => ({
    copyLink: () => {},
    sendToPatient: async () => {},
    patientRxUrl: "https://example.test/rx/1",
    delivery: { summary: "Not sent to the patient yet", warning: null },
    alreadySent: false,
    sendState: "idle",
    cancellation: null,
    cancelled: false,
    cancelState: "idle",
    cancelPrescription: async () => true,
  }),
}));

const rxOrder = {
  id: "rx-1",
  prescribingDr: "Test Doctor",
  drEmail: "doctor@example.test",
  doctorSpecialty: "General",
  prescribedDate: "2026-12-14T10:00:00.000Z",
  validTill: "2027-01-14T10:00:00.000Z",
  prescriptions: [
    { diagnosis: "Knee pain", medication: "Paracetamol", dosage: "1 g", frequency: "Every 6 hours" },
  ],
};

async function render(): Promise<string> {
  const { default: RxOrderDrawerView } = await import("./RxOrderDrawerView");
  return renderToStaticMarkup(
    React.createElement(RxOrderDrawerView, {
      isOpen: true,
      onClose: () => {},
      patientId: "p-1",
      rxOrder: rxOrder as never,
    }),
  );
}

describe("Rx share drawer", () => {
  test("every white card sets its own text colour (not the black frame's cream)", async () => {
    const html = await render();
    const cards = html.match(/class="bg-card[^"]*"/g) ?? [];
    expect(cards.length).toBeGreaterThanOrEqual(3);
    for (const c of cards) expect(c).toContain("text-card-foreground");
  });

  test("date of birth is the stored day", async () => {
    const html = await render();
    expect(html).toContain("2/11/1974");
  });

  // The chart once put the current moment here for a patient with no date of birth. No date
  // now reads as the web says it elsewhere (lib/patients/dobDisplay.ts): "N/A".
  test("a patient with no date of birth: the drawer says N/A, and no date", async () => {
    const stored = patientInfo.dob;
    (patientInfo as { dob: Date | null }).dob = null;
    try {
      const html = await render();
      const line = html.slice(html.indexOf("DoB:"), html.indexOf("Phone:")).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      expect(line).toBe("DoB: N/A");
    } finally {
      patientInfo.dob = stored;
    }
  });

  // The global `* { margin: 0 }` cancels space-x/space-y, which ran the labels together
  // ("Copy LinkSend on TelegramCancel Rx") and stacked the cards with no gap.
  test("action buttons and cards are spaced with gap, not space-x/y", async () => {
    const html = await render();
    expect(html).not.toMatch(/space-[xy]-\d/);
    const beforeFirstButton = html.slice(0, html.indexOf("<button"));
    expect(beforeFirstButton.slice(beforeFirstButton.lastIndexOf('<div class="'))).toContain("gap-");
  });
});

// The admin's edit of someone's profile (Existing Users → Edit, userProfileAdminViewModel.ts):
// Save sends the specialties the form shows (the list the admin added to or removed from), and a
// refused save shows the server's own reason (PATCH /api/user/{id} answers `{ error }`).
//
// The hook runs inside a static render with a real SessionProvider, and handleSubmit is then
// called with a recording fetch. No module mocks.

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SessionProvider } from "next-auth/react";
import { ToastContext, type ToastProps } from "@/components/hooks/useToast";
import { createApiWrapper } from "@/utils/apiWrapper";
import { useUserProfileAdminViewModel } from "./userProfileAdminViewModel";

const TARGET = "aaaaaaaa-0000-4000-8000-0000000000d1";
const session = {
  user: { id: "aaaaaaaa-0000-4000-8000-0000000000a1", isAdmin: true, token: "t" },
  expires: "2999-01-01T00:00:00.000Z",
};

type Vm = ReturnType<typeof useUserProfileAdminViewModel>;

function renderVm(toasts: ToastProps[]): Vm {
  let vm: Vm | null = null;
  function Probe() {
    vm = useUserProfileAdminViewModel(TARGET);
    return null;
  }
  const toast = {
    toast: null,
    setToast: (t: ToastProps | null) => {
      if (t) toasts.push(t);
    },
    api: createApiWrapper(() => {}),
  };
  renderToStaticMarkup(
    React.createElement(
      SessionProvider,
      { session: session as never },
      React.createElement(ToastContext.Provider, { value: toast }, React.createElement(Probe)),
    ),
  );
  if (!vm) throw new Error("the hook did not run");
  return vm;
}

const realFetch = globalThis.fetch;
const realLog = console.log;
let sent: { url: string; method?: string; body: any }[] = [];
let reply: { status: number; body: unknown } = { status: 200, body: {} };

beforeEach(() => {
  sent = [];
  console.log = () => {};
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    sent.push({ url: String(url), method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  console.log = realLog;
});

describe("admin edit of a user's profile", () => {
  test("Save sends the specialties the form holds", async () => {
    reply = { status: 200, body: { id: TARGET, doctorSpecialty: ["Spine", "Hand"] } };
    const toasts: ToastProps[] = [];
    const vm = renderVm(toasts);
    await vm.handleSubmit({ id: TARGET, doctorSpecialty: ["Spine", "Hand"], languages: [] } as never);
    const patch = sent.find((s) => s.method === "PATCH");
    expect(patch?.url).toBe(`/api/user/${TARGET}`);
    expect(patch?.body.doctorSpecialty).toEqual(["Spine", "Hand"]);
  });

  test("a refused save shows the server's reason", async () => {
    reply = { status: 400, body: { error: "A doctor keeps at least one specialty." } };
    const toasts: ToastProps[] = [];
    const vm = renderVm(toasts);
    await vm.handleSubmit({ id: TARGET, firstName: "Nora", doctorSpecialty: [], languages: [] } as never);
    expect(sent.some((s) => s.method === "PATCH")).toBe(true);
    expect(toasts.at(-1)).toMatchObject({ variant: "destructive", description: "A doctor keeps at least one specialty." });
  });
});

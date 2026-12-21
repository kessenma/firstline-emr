// apps/web/lib/testing/dalStandIn.ts
//
// A stand-in for "@/lib/dal" in route tests that hand the route a fixed session.
// bun's mock.module lasts for the whole test run, and other test files run the
// real session checks (lib/dal.test.ts, the sign-in and password routes), so
// once the owning file calls handOver() every call goes to the real module.
// It is loaded under another specifier ("?real"), which bun's module mock
// doesn't replace, and only when first called: by then the calling test file
// has mocked what the real module needs ("server-only", next/headers, ...).
//
// Used only by tests (not part of the app).

type Fn = (...args: unknown[]) => unknown;
type RealDal = Record<string, Fn>;

export function dalStandIn(currentSession: () => unknown) {
  let handedOver = false;
  let real: RealDal | null = null;
  const loadReal = async (): Promise<RealDal> => {
    const path = `${new URL("../dal.ts", import.meta.url).pathname}?real`;
    real ??= (await import(path)) as unknown as RealDal;
    return real;
  };
  const forward =
    (name: string, fake: Fn) =>
    async (...args: unknown[]) =>
      handedOver ? (await loadReal())[name](...args) : fake(...args);

  const module = {
    verifySessionFromRequest: forward("verifySessionFromRequest", async () => currentSession()),
    verifySession: forward("verifySession", async () => currentSession()),
    requireAdmin: forward("requireAdmin", async () => currentSession()),
    requireAccountType: forward("requireAccountType", async () => currentSession()),
    sessionEndReason: forward("sessionEndReason", async () => (currentSession() ? null : "expired")),
    hasAccountType: (...args: unknown[]) => {
      if (handedOver && real) return real.hasAccountType(...args);
      throw new Error("hasAccountType is not part of this stand-in");
    },
  };

  return {
    module,
    /** Call from afterAll: from then on the real module answers. */
    handOver() {
      handedOver = true;
    },
  };
}

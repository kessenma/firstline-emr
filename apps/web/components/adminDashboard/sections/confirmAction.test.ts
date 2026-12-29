// The confirm controls: asking runs nothing, Cancel runs nothing, the action button runs the
// action once (even when pressed twice before React draws again).
import { describe, expect, mock, test } from "bun:test";
import { confirmControls, type ConfirmRequest } from "./confirmAction";

function setup() {
  const holder: { current: ConfirmRequest | null } = { current: null };
  const shown: (ConfirmRequest | null)[] = [];
  const controls = confirmControls(holder, (r) => shown.push(r));
  return { holder, shown, controls };
}

const request = (run: () => void): ConfirmRequest => ({
  title: "Made-up title",
  description: "Made-up words.",
  actionLabel: "Go",
  run,
});

describe("confirmControls", () => {
  test("ask opens the dialog and runs nothing", () => {
    const { controls, shown, holder } = setup();
    const run = mock(() => {});
    const r = request(run);
    controls.ask(r);
    expect(run).not.toHaveBeenCalled();
    expect(shown).toEqual([r]);
    expect(holder.current).toBe(r);
  });

  test("cancel closes the dialog and runs nothing", () => {
    const { controls, shown, holder } = setup();
    const run = mock(() => {});
    controls.ask(request(run));
    controls.cancel();
    expect(run).not.toHaveBeenCalled();
    expect(shown.at(-1)).toBe(null);
    expect(holder.current).toBe(null);
    // A late press of the action button after Cancel does nothing either.
    controls.confirm();
    expect(run).not.toHaveBeenCalled();
  });

  test("confirm closes the dialog and runs the action once", () => {
    const { controls, shown } = setup();
    const run = mock(() => {});
    controls.ask(request(run));
    controls.confirm();
    controls.confirm();
    expect(run).toHaveBeenCalledTimes(1);
    expect(shown.at(-1)).toBe(null);
  });

  test("confirm with nothing asked does nothing", () => {
    const { controls, shown } = setup();
    controls.confirm();
    expect(shown).toEqual([null]);
  });

  test("a second ask replaces the first; only the second runs", () => {
    const { controls } = setup();
    const first = mock(() => {});
    const second = mock(() => {});
    controls.ask(request(first));
    controls.ask(request(second));
    controls.confirm();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});

import { describe, expect, test } from 'bun:test';
import { exportReadyToPrint, renderedExportOf } from './printGuard';

/** A stand-in for the print container with one export view inside. */
const container = (attrs: Record<string, string> | null) => ({
  querySelector: (selector: string) =>
    selector === '[data-export-request]' && attrs
      ? { getAttribute: (name: string) => attrs[name] ?? null }
      : null,
});

describe('PDF export print guard', () => {
  test('prints only the view rendered for the same request and mode', () => {
    const view = renderedExportOf(container({ 'data-export-request': '2', 'data-export-mode': 'anon' }));
    expect(view).toEqual({ requestId: '2', mode: 'anon' });
    expect(exportReadyToPrint({ id: 2, mode: 'anon' }, view)).toBe(true);
  });

  test('the previous full view on screen never prints for an anonymous request', () => {
    const previous = renderedExportOf(container({ 'data-export-request': '1', 'data-export-mode': 'full' }));
    expect(exportReadyToPrint({ id: 2, mode: 'anon' }, previous)).toBe(false);
    // Same request id with another mode (should never happen) is refused too.
    const mismatched = renderedExportOf(container({ 'data-export-request': '2', 'data-export-mode': 'full' }));
    expect(exportReadyToPrint({ id: 2, mode: 'anon' }, mismatched)).toBe(false);
  });

  test('nothing rendered yet, or no request: no print', () => {
    expect(renderedExportOf(container(null))).toBeNull();
    expect(renderedExportOf(null)).toBeNull();
    expect(exportReadyToPrint({ id: 1, mode: 'full' }, null)).toBe(false);
    expect(exportReadyToPrint(null, { requestId: '1', mode: 'full' })).toBe(false);
  });
});

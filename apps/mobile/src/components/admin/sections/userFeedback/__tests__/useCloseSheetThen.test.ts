// Close the review sheet, then open a viewer or go to Messages: the action runs once, from the
// sheet's onClose or after the fallback wait, and the sheet's onClose knows the close was ours
// (so it leaves the viewer alone).
import { act, renderHook } from '@testing-library/react-native';
import { useCloseSheetThen } from '../useCloseSheetThen';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('useCloseSheetThen', () => {
  it("runs the action when the sheet reports it closed, once, and tells onClose it was ours", () => {
    const closeSheet = jest.fn();
    const action = jest.fn();
    const { result } = renderHook(() => useCloseSheetThen(closeSheet));

    act(() => result.current.closeSheetThen(action));
    expect(closeSheet).toHaveBeenCalledTimes(1);
    expect(result.current.isClosingOnPurpose()).toBe(true);
    expect(action).not.toHaveBeenCalled();

    expect(result.current.handledSheetClosed()).toBe(true);
    expect(action).toHaveBeenCalledTimes(1);
    expect(result.current.isClosingOnPurpose()).toBe(false);

    act(() => jest.advanceTimersByTime(1000));
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('runs the action after the wait if the sheet never reports back', () => {
    const action = jest.fn();
    const { result } = renderHook(() => useCloseSheetThen(jest.fn(), 700));
    act(() => result.current.closeSheetThen(action));
    act(() => jest.advanceTimersByTime(699));
    expect(action).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(1));
    expect(action).toHaveBeenCalledTimes(1);
    // A late onClose still counts as ours and does not run it again.
    expect(result.current.handledSheetClosed()).toBe(true);
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('an ordinary close (swipe, X) is not ours', () => {
    const { result } = renderHook(() => useCloseSheetThen(jest.fn()));
    expect(result.current.handledSheetClosed()).toBe(false);
  });
});

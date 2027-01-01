// apps/mobile/src/utils/notifications/noticeEvents.ts
//
// Small signals for a tapped notification (services/noticeTaps.ts):
// - closeSheet: the Notifications tab closes its open notice sheet before the tap is opened;
// - read: a notice was marked read away from the list, so the list and badge refetch.
//
// Pure: no React Native imports.

type Listener = () => void;

const closeSheet = new Set<Listener>();
const read = new Set<Listener>();

function subscribe(set: Set<Listener>, listener: Listener): () => void {
  set.add(listener);
  return () => {
    set.delete(listener);
  };
}

function emit(set: Set<Listener>): void {
  set.forEach((listener) => {
    try {
      listener();
    } catch {
      // A listener's failure is its own.
    }
  });
}

export const noticeEvents = {
  onCloseSheet: (listener: Listener) => subscribe(closeSheet, listener),
  emitCloseSheet: () => emit(closeSheet),
  onRead: (listener: Listener) => subscribe(read, listener),
  emitRead: () => emit(read),
};

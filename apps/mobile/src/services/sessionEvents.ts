// apps/mobile/src/services/sessionEvents.ts
//
// Small app-wide signals between the auth context (inside the providers) and App.tsx
// (which owns the signed-in screens and React Query's cache, outside them).

type Listener = () => void;

const signedOut = new Set<Listener>();
const localDataCleared = new Set<Listener>();
const serverForgotten = new Set<Listener>();
const unauthorized = new Set<Listener>();

function subscribe(set: Set<Listener>, listener: Listener): () => void {
  set.add(listener);
  return () => {
    set.delete(listener);
  };
}

function emit(set: Set<Listener>) {
  set.forEach((listener) => {
    try {
      listener();
    } catch (error) {
      console.warn('[sessionEvents] listener failed:', error);
    }
  });
}

export const sessionEvents = {
  /** The person was signed out (from anywhere: Settings, a link, the profile screen). */
  onSignedOut: (listener: Listener) => subscribe(signedOut, listener),
  emitSignedOut: () => emit(signedOut),
  /** The local database was cleared for another organization or person: drop caches. */
  onLocalDataCleared: (listener: Listener) => subscribe(localDataCleared, listener),
  emitLocalDataCleared: () => emit(localDataCleared),
  /** The chosen server was forgotten (leaving the demo): ask for an address again. */
  onServerForgotten: (listener: Listener) => subscribe(serverForgotten, listener),
  emitServerForgotten: () => emit(serverForgotten),
  /**
   * A request was refused with 401. AuthContext asks the server about the signed-in user
   * and signs out (its one sign-out path) when the session really is over.
   */
  onUnauthorized: (listener: Listener) => subscribe(unauthorized, listener),
  emitUnauthorized: () => emit(unauthorized),
};

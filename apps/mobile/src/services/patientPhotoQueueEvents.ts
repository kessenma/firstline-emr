// apps/mobile/src/services/patientPhotoQueueEvents.ts
// Events of the offline patient photo queue (services/patientPhotoQueue.ts), in a file of its
// own so screens can listen without loading the file-system module.

export interface UploadedQueuedPhoto {
  patientId: string;
  id?: string;
  url: string;
}

type Listener<T> = (value: T) => void;
const queuedListeners = new Set<Listener<void>>();
const uploadedListeners = new Set<Listener<UploadedQueuedPhoto>>();

/** A photo was queued (start a drain) or a queued one reached the server (show it). */
export const photoQueueEvents = {
  onQueued(listener: Listener<void>): () => void {
    queuedListeners.add(listener);
    return () => {
      queuedListeners.delete(listener);
    };
  },
  onUploaded(listener: Listener<UploadedQueuedPhoto>): () => void {
    uploadedListeners.add(listener);
    return () => {
      uploadedListeners.delete(listener);
    };
  },
  queued(): void {
    queuedListeners.forEach(l => l());
  },
  uploaded(photo: UploadedQueuedPhoto): void {
    uploadedListeners.forEach(l => l(photo));
  },
};

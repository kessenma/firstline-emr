// apps/web/components/patient-chart/media-gallery/PatientImageGalleryViewModel.tsx
"use client";

import { useEffect, useMemo, useState } from "react";
import { usePatientDashboard } from "../PatientViewModelContext";
import { getMediaUrl, getMediaUrls, invalidateMediaUrl } from "@/lib/media";
import { inferMediaTypeFromUrl, inferMediaTypeFromMime } from "@firstline/shared/media";
import type { MediaType } from "@firstline/shared/media";
import { useDemo } from "@/components/demo/useDemo";
import { keepDemoMedia, removeDemoMedia, useDemoMedia } from "@/components/demo/demoMedia";
import { demoChartScope, type DemoMediaItem } from "@/lib/demo/tryMedia";
import { sendOrKeepChartPhoto } from "./chartPhotoCapture";

export interface PatientImageGalleryViewModelProps {
    patientId: string;
}

export interface UploadingPhoto {
    id: string;
    file: File;
    preview: string;
    progress: number;
    status: "pending" | "uploading" | "complete" | "error";
    error?: string;
}

function getMediaType(url: string): "image" | "pdf" {
    const type = inferMediaTypeFromUrl(url);
    return type === 'pdf' ? 'pdf' : 'image';
}

/** A photo resolved to a signed URL and ready to render. */
export interface GalleryPhoto {
    /** The `patient_media` row id — what DELETE addresses. Never a render index. */
    id: string;
    /** Storage key, kept so the URL cache can be invalidated after a delete. */
    filePath: string;
    url: string;
    mediaType: "image" | "pdf";
    source?: string | null;
    /** Shown in the viewer and used for a download. Saved photos have none. */
    fileName?: string;
    /** On a demo only: kept in this page, never uploaded (plan D10). */
    demoLocal?: boolean;
}

/** A photo a visitor tried on a demo, in the shape the gallery shows. */
export function demoGalleryPhoto(item: DemoMediaItem): GalleryPhoto {
    return {
        id: item.id,
        filePath: "",
        url: item.url,
        mediaType: "image",
        source: "demo",
        fileName: item.fileName,
        demoLocal: true,
    };
}

export const usePatientImageGalleryViewModel = ({ patientId }: PatientImageGalleryViewModelProps) => {
    const { photos, setPatientPhotos } = usePatientDashboard();
    const [directPhotos, setDirectPhotos] = useState<GalleryPhoto[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [uploadingPhotos, setUploadingPhotos] = useState<UploadingPhoto[]>([]);
    const [isUploading, setIsUploading] = useState(false);

    // On a demo, pictures stay in the page and nothing is uploaded (plan D10).
    // Anywhere else `isDemo` is false and the lines below change nothing.
    const isDemo = useDemo() !== null;
    const demoItems = useDemoMedia(isDemo ? demoChartScope(patientId) : null);
    const shownPhotos = useMemo(
        () => (demoItems.length === 0 ? directPhotos : [...directPhotos, ...demoItems.map(demoGalleryPhoto)]),
        [directPhotos, demoItems],
    );

    // Fetch signed URLs for existing photos
    useEffect(() => {
        if (!photos || photos.length === 0) return;

        const fetchSignedUrls = async () => {
            setIsLoading(true);
            try {
                const signedPhotos = await Promise.all(
                    photos.map(async (photo) => {
                        const signedUrl = await getMediaUrl(photo.url);
                        if (signedUrl) {
                            const mediaType = photo.contentType === "application/pdf" ? "pdf" as const : getMediaType(photo.url);
                            return {
                                id: photo.id,
                                filePath: photo.url,
                                url: signedUrl,
                                mediaType,
                                source: photo.source,
                            };
                        }
                        return null;
                    })
                );

                setDirectPhotos(signedPhotos.filter((p): p is NonNullable<typeof p> => p !== null));
            } catch (error) {
                console.error("Error fetching signed URLs:", error);
            } finally {
                setIsLoading(false);
            }
        };

        fetchSignedUrls();
    }, [photos, patientId]);

    // Handle file selection (manual & drag-drop)
    const handleFilesSelected = (files: File[]) => {
        const newUploadingPhotos = files.map((file) => ({
            id: `upload-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
            file,
            preview: URL.createObjectURL(file),
            progress: 0,
            status: "pending" as const,
        }));

        setUploadingPhotos((prev) => [...prev, ...newUploadingPhotos]);
    };

    // Upload a single photo
    const uploadSinglePhoto = async (photo: UploadingPhoto): Promise<boolean> => {
        // Update status to uploading
        setUploadingPhotos((prev) =>
            prev.map((p) => (p.id === photo.id ? { ...p, status: "uploading" } : p))
        );

        try {
            const outcome = await sendOrKeepChartPhoto({
                demo: isDemo,
                patientId,
                file: photo.file,
                keep: keepDemoMedia,
            });
            // Demo only: a document is refused in place, with the demo's usual words.
            if (outcome.kind === "refused") {
                setUploadingPhotos((prev) =>
                    prev.map((p) => (p.id === photo.id ? { ...p, status: "error", error: outcome.message } : p))
                );
                return false;
            }

            // "kept" (demo): the demo store already shows it and nothing was sent.
            const data = outcome.kind === "uploaded" ? outcome.result : null;

            // Add to patient photos
            if (data) {
                setPatientPhotos((prev) => [
                    ...prev,
                    {
                        id: data.mediaId,
                        url: data.filePath,
                        uploadedAt: new Date(),
                        contentType: data.contentType,
                        source: "upload",
                    },
                ]);
            }

            // Update status to complete
            setUploadingPhotos((prev) =>
                prev.map((p) => (p.id === photo.id ? { ...p, status: "complete", progress: 100 } : p))
            );

            // Add to direct photos for immediate display. Keyed on the database
            // id, not the transient upload id — this row has to stay deletable
            // after the uploading entry is cleaned up below.
            if (data) {
                setDirectPhotos((prev) => [
                    ...prev,
                    {
                        id: data.mediaId,
                        filePath: data.filePath,
                        url: data.signedUrl,
                        mediaType: getMediaType(data.filePath || photo.file.name),
                        source: "upload",
                    },
                ]);
            }

            // Remove from uploading photos after a delay
            setTimeout(() => {
                setUploadingPhotos((prev) => prev.filter((p) => p.id !== photo.id));
            }, 1000);

            return true;
        } catch (error) {
            console.error("Error uploading photo:", error);

            // Update status to error
            setUploadingPhotos((prev) =>
                prev.map((p) =>
                    p.id === photo.id
                        ? { ...p, status: "error", error: error instanceof Error ? error.message : "Upload failed" }
                        : p
                )
            );

            return false;
        }
    };

    // Upload all photos sequentially
    const uploadPhotos = async () => {
        if (uploadingPhotos.length === 0 || isUploading) return;

        setIsUploading(true);

        const pendingPhotos = uploadingPhotos.filter(p => p.status === "pending");

        for (const photo of pendingPhotos) {
            await uploadSinglePhoto(photo);

            // Simulate progress updates for better UX
            for (let progress = 0; progress <= 100; progress += 10) {
                setUploadingPhotos((prev) =>
                    prev.map((p) =>
                        p.id === photo.id && p.status === "uploading"
                            ? { ...p, progress }
                            : p
                    )
                );

                if (progress < 100) {
                    await new Promise(resolve => setTimeout(resolve, 100));
                }
            }
        }

        setIsUploading(false);
    };

    // Clear all pending uploads
    const clearPendingUploads = () => {
        // Only clear photos that aren't currently uploading
        setUploadingPhotos(prev => prev.filter(p => p.status === "uploading"));
    };

    // Drop one not-yet-uploaded file from the queue.
    const removePendingUpload = (uploadId: string) => {
        setUploadingPhotos((prev) => {
            const target = prev.find((p) => p.id === uploadId);
            if (target) URL.revokeObjectURL(target.preview);
            return prev.filter((p) => p.id !== uploadId);
        });
    };

    /**
     * Permanently delete a saved photo: the row, the object, and its thumbnail.
     *
     * `mediaId` is the `patient_media` id. The gallery used to key photos on
     * their render index, which is why deletion was not possible before.
     */
    const deletePhoto = async (mediaId: string): Promise<boolean> => {
        // A demo photo only exists in this page: forget it, ask the server nothing.
        if (demoItems.some((item) => item.id === mediaId)) {
            return removeDemoMedia(mediaId);
        }

        const target = directPhotos.find((photo) => photo.id === mediaId);

        try {
            const response = await fetch(
                `/api/patient/${patientId}/media/${mediaId}`,
                { method: "DELETE" },
            );
            if (!response.ok) throw new Error("Failed to delete photo");

            // Otherwise the 45-minute signed-URL cache keeps serving a key that
            // no longer exists.
            if (target) invalidateMediaUrl(target.filePath);

            setDirectPhotos((prev) => prev.filter((photo) => photo.id !== mediaId));
            setPatientPhotos((prev) => prev.filter((photo) => photo.id !== mediaId));
            return true;
        } catch (error) {
            console.error("Error deleting photo:", error);
            return false;
        }
    };

    // Retry failed uploads
    const retryFailedUpload = (photoId: string) => {
        setUploadingPhotos(prev =>
            prev.map(p => p.id === photoId ? { ...p, status: "pending", progress: 0, error: undefined } : p)
        );
    };

    // "Use a sample" (demo only): the made-up photo that ships with the app,
    // shown like a picked one. No camera, no picker, no upload.
    const addSamplePhoto = (file: File) => {
        if (!isDemo) return;
        keepDemoMedia({
            scope: demoChartScope(patientId),
            kind: "photo",
            blob: file,
            fileName: file.name,
        });
    };

    return {
        directPhotos: shownPhotos,
        isDemo,
        addSamplePhoto,
        setDirectPhotos,
        isLoading,
        uploadingPhotos,
        isUploading,
        handleFilesSelected,
        uploadPhotos,
        clearPendingUploads,
        removePendingUpload,
        deletePhoto,
        retryFailedUpload
    };
};

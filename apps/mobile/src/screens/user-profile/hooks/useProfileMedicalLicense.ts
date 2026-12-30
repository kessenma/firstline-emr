// apps/mobile/src/screens/user-profile/hooks/useProfileMedicalLicense.ts
// Hook for managing medical licenses in the profile screen: the signed-in person's own
// licences (read through the phone's one licence reader) and uploading a new one.

import { useState, useCallback } from 'react';
import { Alert, Platform } from 'react-native';
import { getApiUrl } from '../../../config';
import { TokenStorage } from '../../../services/TokenStorage';
import { assertUploadAllowed } from '../../../services/demoUploads';
import { errorForLog } from '../../../utils/logSafe';
import { fetchUserLicenses } from '../../../utils/admin/existingUserActions';
import type { AdminLicense } from '../../../utils/admin/medicalLicenseAnswer';

interface UseProfileMedicalLicenseReturn {
  /** The person's licences with signed addresses (30 minutes). */
  licenses: AdminLicense[];
  isLoading: boolean;
  isUploading: boolean;
  error: string | null;
  /** Loads the licences; answers them, or null when the server refused (see `error`). */
  fetchMedicalLicenses: (userId: string) => Promise<AdminLicense[] | null>;
  uploadMedicalLicense: (
    fileUri: string,
    fileName: string,
    fileType: string,
    specialty: string
  ) => Promise<boolean>;
  clearError: () => void;
}

export function useProfileMedicalLicense(): UseProfileMedicalLicenseReturn {
  const [licenses, setLicenses] = useState<AdminLicense[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchMedicalLicenses = useCallback(async (userId: string) => {
    try {
      setIsLoading(true);
      setError(null);
      // The phone's one licence reader (the admin screens use it too): the route answers
      // { licenses: [...] }, and no licence uploaded (404) reads as an empty list.
      const list = await fetchUserLicenses(userId);
      setLicenses(list);
      return list;
    } catch (err) {
      console.error('❌ Error fetching medical licenses:', errorForLog(err));
      setError(err instanceof Error ? err.message : 'Failed to load medical licenses');
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const uploadMedicalLicense = useCallback(
    async (
      fileUri: string,
      fileName: string,
      fileType: string,
      specialty: string
    ): Promise<boolean> => {
      try {
        setIsUploading(true);
        setError(null);
        // Demo server: the document isn't sent ("Not available in the demo").
        assertUploadAllowed();

        const token = TokenStorage.getAuthToken();
        if (!token) {
          throw new Error('No authentication token found');
        }

        const user = TokenStorage.getUser();
        if (!user?.id) {
          throw new Error('User not found');
        }

        // Create FormData for file upload
        const formData = new FormData();
        formData.append('file', {
          uri: Platform.OS === 'ios' ? fileUri.replace('file://', '') : fileUri,
          type: fileType || 'application/pdf',
          name: fileName || 'medical_license.pdf',
        } as any);
        formData.append('specialty', specialty);
        formData.append('userId', user.id);

        const url = getApiUrl('/upload-license');
        console.log('📤 Uploading medical license to:', url);

        const response = await fetch(url, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            // Don't set Content-Type - let fetch set it with boundary
          },
          body: formData,
        });

        if (!response.ok) {
          console.error('❌ Failed to upload license:', response.status);
          throw new Error('Failed to upload medical license');
        }

        console.log('✅ Medical license uploaded successfully');
        Alert.alert('Success', 'Medical license uploaded successfully!');

        // Refresh the list
        await fetchMedicalLicenses(user.id);
        return true;
      } catch (err) {
        console.error('❌ Error uploading medical license:', errorForLog(err));
        const errorMessage =
          err instanceof Error ? err.message : 'Failed to upload medical license';
        setError(errorMessage);
        Alert.alert('Error', errorMessage);
        return false;
      } finally {
        setIsUploading(false);
      }
    },
    [fetchMedicalLicenses]
  );

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    licenses,
    isLoading,
    isUploading,
    error,
    fetchMedicalLicenses,
    uploadMedicalLicense,
    clearError,
  };
}

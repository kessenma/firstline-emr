// apps/mobile/src/viewModels/admin/useUserCreationViewModel.ts
// ViewModel for creating new users in admin dashboard

import { useState, useCallback, useEffect } from 'react';
import { TokenStorage } from '../../services/TokenStorage';
import { getBaseUrl } from '../../config';
import { NO_CONNECTION_MESSAGE, readFailure } from '../../utils/apiFailure';
import {
  MAX_DOCTOR_SPECIALTIES,
  isClinician,
  isTriage,
  type StoredAccountType,
} from '@firstline/shared/user';
import { CountriesList } from '@firstline/shared/constants';
import { KNOWN_LANGUAGE_NAMES, type LanguageLevels } from '@firstline/shared/constants/knownLanguages';
import { errorForLog } from '../../utils/logSafe';

// What the form offers, from the same lists the web admin's form and the phone's sign-up use.
// Specialty names come from the organization's profile in the view (hooks/useSpecialtyChoices,
// org-modules D7); the route checks each against the server's catalogue
// (lib/specialties/assign.ts) and takes at most MAX_DOCTOR_SPECIALTIES.
// The listed languages (board voice-tinyasr Q10: the old eight plus German and Dari).
export const LANGUAGE_OPTIONS: readonly string[] = KNOWN_LANGUAGE_NAMES;
export const COUNTRY_OPTIONS: readonly string[] = CountriesList;

export type AccountType = StoredAccountType;
export type Gender = 'Male' | 'Female';

interface FormData {
  accountType: AccountType | null;
  email: string;
  firstName: string;
  lastName: string;
  gender: Gender | null;
  dob: string;
  doctorSpecialty: string[];
  languages: string[];
  /** A level for some languages (board voice-tinyasr Q12). */
  languageLevels: LanguageLevels | null;
  countries: string[];
}

interface UseUserCreationViewModelReturn {
  // Form data
  formData: FormData;
  updateField: <K extends keyof FormData>(field: K, value: FormData[K]) => void;

  // Choices
  languageOptions: readonly string[];
  countryOptions: readonly string[];
  /** Adds or removes a specialty; a third one is not added. */
  toggleSpecialty: (name: string) => void;
  canAddSpecialty: boolean;
  
  // Validation
  isEmailValid: boolean;
  emailExists: boolean;
  isValidatingEmail: boolean;
  validateEmail: (email: string) => Promise<void>;
  
  // Form completion
  isBasicInfoComplete: boolean;
  isAccountSpecificComplete: boolean;
  isFormComplete: boolean;
  
  // Actions
  createUser: () => Promise<CreateUserResult>;
  resetForm: () => void;
  
  // Loading and error states
  isCreating: boolean;
  error: string | null;
  clearError: () => void;
}

export type CreateUserResult =
  | { ok: true; emailSent: boolean }
  | { ok: false; message: string };

const initialFormData: FormData = {
  accountType: null,
  email: '',
  firstName: '',
  lastName: '',
  gender: null,
  dob: '',
  doctorSpecialty: [],
  languages: [],
  languageLevels: null,
  countries: [],
};

export function useUserCreationViewModel(): UseUserCreationViewModelReturn {
  const [formData, setFormData] = useState<FormData>(initialFormData);
  const [isEmailValid, setIsEmailValid] = useState(false);
  const [emailExists, setEmailExists] = useState(false);
  const [isValidatingEmail, setIsValidatingEmail] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Get API base URL and token
  const getAuthHeaders = useCallback(() => {
    const token = TokenStorage.getAuthToken();

    if (!token) {
      throw new Error('No authentication token found');
    }

    return {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    };
  }, []);

  // Update form field
  const updateField = useCallback(<K extends keyof FormData>(
    field: K,
    value: FormData[K]
  ) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    setError(null);
  }, []);

  const toggleSpecialty = useCallback((name: string) => {
    setFormData(prev => {
      const current = prev.doctorSpecialty;
      if (current.includes(name)) {
        return { ...prev, doctorSpecialty: current.filter(s => s !== name) };
      }
      if (current.length >= MAX_DOCTOR_SPECIALTIES) return prev;
      return { ...prev, doctorSpecialty: [...current, name] };
    });
    setError(null);
  }, []);

  const canAddSpecialty = formData.doctorSpecialty.length < MAX_DOCTOR_SPECIALTIES;

  // Validate email
  const validateEmail = useCallback(async (email: string) => {
    if (!email || !email.includes('@')) {
      setIsEmailValid(false);
      setEmailExists(false);
      return;
    }

    try {
      setIsValidatingEmail(true);
      setError(null);

      const headers = getAuthHeaders();
      const baseUrl = getBaseUrl();

      const response = await fetch(
        `${baseUrl}/api/auth/signup/email-check?email=${encodeURIComponent(email)}`,
        {
          method: 'GET',
          headers,
        }
      );

      if (response.status === 200) {
        // Email is available
        setIsEmailValid(true);
        setEmailExists(false);
      } else if (response.status === 409) {
        // Email already exists
        setIsEmailValid(true);
        setEmailExists(true);
        setError('Email already exists. Please use a different email.');
      } else {
        setIsEmailValid(false);
        setError('Email validation failed');
      }
    } catch (err) {
      setIsEmailValid(false);
      setError('Failed to validate email');
      console.error('Error validating email:', errorForLog(err));
    } finally {
      setIsValidatingEmail(false);
    }
  }, [getAuthHeaders]);

  // Check if basic info is complete
  const isBasicInfoComplete = useCallback(() => {
    return !!(
      formData.accountType &&
      formData.firstName.trim() &&
      formData.lastName.trim() &&
      formData.email.trim() &&
      formData.gender &&
      isEmailValid &&
      !emailExists
    );
  }, [formData, isEmailValid, emailExists])();

  // Check if account-specific info is complete
  const isAccountSpecificComplete = useCallback(() => {
    if (!formData.accountType) return false;

    // The route's rules: a Clinician needs one or two specialties, a Triage account needs a
    // language. Countries are optional for both.
    if (isClinician(formData.accountType)) {
      return (
        formData.doctorSpecialty.length > 0 &&
        formData.doctorSpecialty.length <= MAX_DOCTOR_SPECIALTIES
      );
    }

    if (isTriage(formData.accountType)) {
      return formData.languages.length > 0;
    }

    return true;
  }, [formData])();

  // Check if entire form is complete
  const isFormComplete = isBasicInfoComplete && isAccountSpecificComplete;

  // Send the account-setup email (POST /api/admin-signup/send-follow-up). False when it
  // didn't go out; the account exists either way.
  const sendConfirmationEmail = useCallback(async (userId: string): Promise<boolean> => {
    try {
      const response = await fetch(`${getBaseUrl()}/api/admin-signup/send-follow-up`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ userId }),
      });
      if (!response.ok) {
        console.error('Failed to send confirmation email:', response.status);
        return false;
      }
      return true;
    } catch (err) {
      console.error('Error sending confirmation email:', errorForLog(err));
      return false;
    }
  }, [getAuthHeaders]);

  // Create user: POST /api/admin/POST/create-user (the route the web admin uses), then the
  // setup email. The result says what happened, so the screen never reports more than that.
  const createUser = useCallback(async (): Promise<CreateUserResult> => {
    if (!isFormComplete) {
      const message = 'Please complete all required fields';
      setError(message);
      return { ok: false, message };
    }

    try {
      setIsCreating(true);
      setError(null);

      const requestData = {
        accountType: formData.accountType,
        email: formData.email.trim(),
        firstName: formData.firstName.trim(),
        lastName: formData.lastName.trim(),
        gender: formData.gender,
        ...(formData.dob && { dob: formData.dob }),
        ...(isClinician(formData.accountType) && {
          doctorSpecialty: formData.doctorSpecialty,
        }),
        ...(formData.languages.length > 0 && { languages: formData.languages }),
        ...(formData.languageLevels && { languageLevels: formData.languageLevels }),
        ...(formData.countries.length > 0 && { countries: formData.countries }),
      };

      const response = await fetch(`${getBaseUrl()}/api/admin/POST/create-user`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(requestData),
      });

      if (!response.ok) {
        const message = await readFailure(response, 'Failed to create user');
        setError(message);
        return { ok: false, message };
      }

      const data = await response.json().catch(() => null);
      if (!data?.success || !data.userId) {
        const message = 'The server did not confirm the new account.';
        setError(message);
        return { ok: false, message };
      }

      const emailSent = await sendConfirmationEmail(data.userId);
      return { ok: true, emailSent };
    } catch (err) {
      const message =
        err instanceof Error && err.message !== 'Network request failed'
          ? err.message
          : NO_CONNECTION_MESSAGE;
      setError(message);
      console.error('Error creating user:', errorForLog(err));
      return { ok: false, message };
    } finally {
      setIsCreating(false);
    }
  }, [formData, isFormComplete, getAuthHeaders, sendConfirmationEmail]);

  // Reset form
  const resetForm = useCallback(() => {
    setFormData(initialFormData);
    setIsEmailValid(false);
    setEmailExists(false);
    setError(null);
  }, []);

  // Clear error
  const clearError = useCallback(() => {
    setError(null);
  }, []);

  // Validate email when it changes
  useEffect(() => {
    if (formData.email && formData.email.includes('@')) {
      const timeoutId = setTimeout(() => {
        validateEmail(formData.email);
      }, 500); // Debounce

      return () => clearTimeout(timeoutId);
    } else {
      setIsEmailValid(false);
      setEmailExists(false);
    }
  }, [formData.email, validateEmail]);

  return {
    formData,
    updateField,
    languageOptions: LANGUAGE_OPTIONS,
    countryOptions: COUNTRY_OPTIONS,
    toggleSpecialty,
    canAddSpecialty,
    isEmailValid,
    emailExists,
    isValidatingEmail,
    validateEmail,
    isBasicInfoComplete,
    isAccountSpecificComplete,
    isFormComplete,
    createUser,
    resetForm,
    isCreating,
    error,
    clearError,
  };
}

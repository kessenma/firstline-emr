// apps/web/components/adminDashboard/sections/user-creation/AdminUserCreationContext.tsx
import React, { createContext, useState, useContext, useCallback, useMemo, useEffect } from 'react';
import { type StoredAccountType, CLINICIAN, TRIAGE } from '@firstline/shared/user';

interface FormData {
    accountType?: StoredAccountType;
    email?: string;
    firstName?: string;
    lastName?: string;
    dob?: string;
    doctorSpecialty?: string[];
    languages?: string[];
    /** A level for some languages (board voice-tinyasr Q12). */
    languageLevels?: Partial<Record<string, 'native' | 'fluent' | 'basic'>> | null;
    gender?: 'Male' | 'Female';
    countries?: string[];
}

interface AdminUserCreationContextValue {
    // Form data and management
    formData: FormData;
    setFormData: React.Dispatch<React.SetStateAction<FormData>>;
    
    // Form completion tracking
    isFormComplete: boolean;
    
    // Account type
    accountType: StoredAccountType | null;
    setAccountType: React.Dispatch<React.SetStateAction<StoredAccountType | null>>;
    
    // Email validation
    validEmail: boolean;
    setValidEmail: React.Dispatch<React.SetStateAction<boolean>>;
    emailExists: boolean;
    setEmailExists: React.Dispatch<React.SetStateAction<boolean>>;
    
    // Form completion states
    basicInfoCompleted: boolean;
    setBasicInfoCompleted: React.Dispatch<React.SetStateAction<boolean>>;
    doctorFormCompleted: boolean;
    setDoctorFormCompleted: React.Dispatch<React.SetStateAction<boolean>>;
    triageFormCompleted: boolean;
    setTriageFormCompleted: React.Dispatch<React.SetStateAction<boolean>>;
    
    // User creation state
    isCreatingUser: boolean;
    setIsCreatingUser: React.Dispatch<React.SetStateAction<boolean>>;
    creationSuccess: boolean;
    setCreationSuccess: React.Dispatch<React.SetStateAction<boolean>>;
    
    // Reset function
    resetForm: () => void;
}

const AdminUserCreationContext = createContext<AdminUserCreationContextValue | null>(null);

export const useAdminUserCreationContext = () => {
    const context = useContext(AdminUserCreationContext);
    if (!context) {
        throw new Error('useAdminUserCreationContext must be used within an AdminUserCreationProvider');
    }
    return context;
};

export const AdminUserCreationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [formData, setFormData] = useState<FormData>({});
    const [accountType, setAccountType] = useState<StoredAccountType | null>(null);
    
    // Email validation states
    const [validEmail, setValidEmail] = useState(false);
    const [emailExists, setEmailExists] = useState(false);
    
    // Form completion states
    const [basicInfoCompleted, setBasicInfoCompleted] = useState(false);
    const [doctorFormCompleted, setDoctorFormCompleted] = useState(false);
    const [triageFormCompleted, setTriageFormCompleted] = useState(false);
    
    // User creation states
    const [isCreatingUser, setIsCreatingUser] = useState(false);
    const [creationSuccess, setCreationSuccess] = useState(false);
    
    // Calculate if form is complete based on account type
    const isFormComplete = useMemo(() => {
        if (!basicInfoCompleted || !validEmail || emailExists) {
            return false;
        }
        
        switch (accountType) {
            case CLINICIAN:
                return doctorFormCompleted;
            case TRIAGE:
                return triageFormCompleted;
            default:
                return false;
        }
    }, [basicInfoCompleted, validEmail, emailExists, accountType, doctorFormCompleted, triageFormCompleted]);
    
    // Reset form function
    const resetForm = useCallback(() => {
        setFormData({});
        setAccountType(null);
        setValidEmail(false);
        setEmailExists(false);
        setBasicInfoCompleted(false);
        setDoctorFormCompleted(false);
        setTriageFormCompleted(false);
        setIsCreatingUser(false);
        setCreationSuccess(false);
    }, []);
    
    // Update account type in form data when it changes
    useEffect(() => {
        if (accountType) {
            setFormData(prev => ({ ...prev, accountType }));
        }
    }, [accountType]);
    
    return (
        <AdminUserCreationContext.Provider
            value={{
                formData,
                setFormData,
                isFormComplete,
                accountType,
                setAccountType,
                validEmail,
                setValidEmail,
                emailExists,
                setEmailExists,
                basicInfoCompleted,
                setBasicInfoCompleted,
                doctorFormCompleted,
                setDoctorFormCompleted,
                triageFormCompleted,
                setTriageFormCompleted,
                isCreatingUser,
                setIsCreatingUser,
                creationSuccess,
                setCreationSuccess,
                resetForm,
            }}
        >
            {children}
        </AdminUserCreationContext.Provider>
    );
};

export { AdminUserCreationContext };
// utils/patientUtils.ts
import { ageFromDob } from '@firstline/shared/patient-utils';
export const formatLocation = (city: string, country: string): string => {
    if (!city && !country) return '';
    if (!city) return country;
    if (!country) return city;
    return `${city}, ${country}`;
};

export const getInitials = (firstName?: string, lastName?: string): string => {
    if (!firstName && !lastName) return '';
    if (!firstName) return lastName?.[0] || '';
    if (!lastName) return firstName[0];
    return `${firstName[0]}${lastName[0]}`;
};

export const dobToAge = (dob: string): string => {
    // Calendar-date maths: new Date(dob) in local time is the day before west of UTC.
    const age = ageFromDob(dob);
    return age === null ? '' : age.toString();
};


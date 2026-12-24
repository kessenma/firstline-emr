import { z } from "zod/v3";

export const forgotPasswordSchema = z.object({
    email: z.string().min(1, "Email is required").email("Invalid email address"),
    tempCode: z.string().min(6, "Verification code must be 6 characters long"),
    newPassword: z.string().min(8, "Password must be at least 8 characters and contain at least one number"),
    confirmNewPassword: z.string().min(1, "Confirm Password is required"),
}).refine((data) => data.newPassword === data.confirmNewPassword, {
    message: "Passwords do not match",
    path: ["confirmNewPassword"],
});

export interface ForgotPasswordFormValues {
    email: string;
    tempCode: string;
    newPassword: string;
    confirmNewPassword: string;
}
